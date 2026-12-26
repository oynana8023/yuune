import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import {
  isNativeAvailable,
  playerClearQueue,
  playerGetState,
  playerInsertNext,
  playerPause,
  playerPlayQueue,
  playerRemoveAt,
  playerReplaceQueueItem,
  playerResume,
  playerSeek,
  playerSeekToIndex,
  playerSetRepeatMode,
  playerSetShuffle,
  playerSetSleepTimer,
  playerSetVolume,
  playerSkipNext,
  playerSkipPrevious,
  requestNotificationPermission,
  subscribePlaybackState,
  subscribeUiEvent,
} from '../../native/bridge';
import { useLibrary } from '../library/LibraryProvider';
import { usePlugins } from '../plugins/PluginProvider';
import { useSettings } from '../settings/SettingsProvider';
import {
  describeTrack,
  logError,
  logInfo,
  logWarn,
} from '../diagnostics/logger';
import { loadJSON, saveJSON, STORAGE_KEYS } from '../storage';
import type { PlaybackStatus, RepeatMode, Track } from '../types';
import {
  mapWithConcurrency,
  needsTrackResolution,
  nextRepeatMode,
  resolveNextIndex,
} from './queue';

const MAX_PERSISTED_QUEUE = 200;
const PREPARE_CONCURRENCY = 2;
/**
 * 只预解析「当前曲目 + 往后 N 首」的窗口，其余曲目在切到时再解析。
 * 之前一次播放会把整个歌单（实测 122 首）全部解析，瞬间发出上百个 playurl 请求，
 * B站随即返回 HTTP 412 风控，之后搜索和解析全部失败——这是「所有歌都播不了」的根因。
 */
const PREPARE_WINDOW = 4;
/** 音源风控 / 限流类错误：命中后停止继续预解析，避免继续撞墙。 */
const PLAY_RISK_ERROR_RE = /风控|冷却|\(41[0-9]\)|\(429\)|CIRCUIT|Rate.?Limit/i;

export interface SleepTimerState {
  minutes: number;
  endsAt: number;
}

interface PlayerContextValue {
  queue: Track[];
  currentIndex: number;
  currentTrack: Track | null;
  status: PlaybackStatus;
  repeat: RepeatMode;
  shuffle: boolean;
  notice: string | null;
  sleepTimer: SleepTimerState | null;
  sleepRemainingMs: number;
  playTracks: (tracks: Track[], startIndex?: number) => Promise<void>;
  playTrack: (track: Track, contextTracks?: Track[]) => Promise<void>;
  togglePlay: () => Promise<void>;
  next: () => Promise<void>;
  previous: () => Promise<void>;
  seek: (positionMs: number) => Promise<void>;
  cycleRepeat: () => void;
  toggleShuffle: () => void;
  playNext: (track: Track) => Promise<void>;
  removeFromQueue: (index: number) => Promise<void>;
  jumpTo: (index: number) => Promise<void>;
  replaceCurrentTrack: (track: Track) => Promise<void>;
  startSleepTimer: (minutes: number) => void;
  cancelSleepTimer: () => void;
  dismissNotice: () => void;
  showNotice: (message: string) => void;
  resetPlayer: () => Promise<void>;
}

interface PlayerProgressValue {
  position: number;
  duration: number;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);
const PlayerProgressContext = createContext<PlayerProgressValue | null>(null);

interface SessionData {
  queue?: Track[];
  index?: number;
  position?: number;
}

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const { settings, loaded: settingsLoaded } = useSettings();
  const { recordPlay, recordListenTime } = useLibrary();
  const { resolveTrack, findSourceCandidates } = usePlugins();

  const [sessionReady, setSessionReady] = useState(false);
  const [queue, setQueue] = useState<Track[]>([]);
  const [currentIndex, setCurrentIndex] = useState(-1);
  const [status, setStatus] = useState<PlaybackStatus>('idle');
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [repeat, setRepeat] = useState<RepeatMode>(
    settings.playback.defaultRepeat,
  );
  const [shuffle, setShuffle] = useState<boolean>(
    settings.playback.defaultShuffle,
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [sleepTimer, setSleepTimer] = useState<SleepTimerState | null>(null);
  const [sleepRemainingMs, setSleepRemainingMs] = useState(0);

  const queueRef = useRef<Track[]>([]);
  const indexRef = useRef(-1);
  const statusRef = useRef<PlaybackStatus>('idle');
  const positionRef = useRef(0);
  const repeatRef = useRef<RepeatMode>(settings.playback.defaultRepeat);
  const shuffleRef = useRef<boolean>(settings.playback.defaultShuffle);
  const nativeLoadedRef = useRef(false);
  const defaultsAppliedRef = useRef(false);
  const lastRecordedRef = useRef<string | null>(null);
  const listenEventRef = useRef<{ trackId: string; playedAt: number } | null>(
    null,
  );
  const listenTickRef = useRef<number | null>(null);
  const lastPositionSaveRef = useRef(0);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notificationAskedRef = useRef(false);
  // 播放请求令牌：每次 playTracks 递增，异步解析完成后校验，丢弃过期请求，
  // 防止快速切歌时旧请求后完成覆盖新请求（"点了B却播A"的根因）
  const playRequestRef = useRef(0);
  const errorRetryRef = useRef<{
    trackId: string;
    at: number;
    triedIds: string[];
  } | null>(null);

  const applyStatus = useCallback((next: PlaybackStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const applyPosition = useCallback((next: number) => {
    positionRef.current = next;
    setPosition(next);
  }, []);

  const applyQueue = useCallback((next: Track[], nextIndex: number) => {
    queueRef.current = next;
    indexRef.current = nextIndex;
    setQueue(next);
    setCurrentIndex(nextIndex);
  }, []);

  const dismissNotice = useCallback(() => {
    if (noticeTimerRef.current) {
      clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
    setNotice(null);
  }, []);

  const showNotice = useCallback((message: string) => {
    if (noticeTimerRef.current) {
      clearTimeout(noticeTimerRef.current);
    }
    setNotice(message);
    noticeTimerRef.current = setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, 2800);
  }, []);

  const persistSession = useCallback(() => {
    lastPositionSaveRef.current = Date.now();
    void saveJSON(STORAGE_KEYS.player, {
      queue: queueRef.current.slice(0, MAX_PERSISTED_QUEUE),
      index: indexRef.current,
      position: Math.max(0, Math.round(positionRef.current)),
    });
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) {
        clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  // 应用播放默认设置（仅在设置首次加载后生效一次）
  useEffect(() => {
    if (!settingsLoaded || defaultsAppliedRef.current) {
      return;
    }
    defaultsAppliedRef.current = true;
    repeatRef.current = settings.playback.defaultRepeat;
    shuffleRef.current = settings.playback.defaultShuffle;
    setRepeat(settings.playback.defaultRepeat);
    setShuffle(settings.playback.defaultShuffle);
  }, [
    settingsLoaded,
    settings.playback.defaultRepeat,
    settings.playback.defaultShuffle,
  ]);

  // 恢复上次未播完的队列（暂停状态，不自动出声）
  useEffect(() => {
    let alive = true;
    loadJSON<SessionData>(STORAGE_KEYS.player, {}).then(session => {
      if (!alive) {
        return;
      }
      const storedQueue = Array.isArray(session.queue)
        ? session.queue.slice(0, MAX_PERSISTED_QUEUE)
        : [];
      if (storedQueue.length > 0) {
        const rawIndex = typeof session.index === 'number' ? session.index : 0;
        const idx = Math.min(Math.max(rawIndex, 0), storedQueue.length - 1);
        const storedDuration = storedQueue[idx].duration || 0;
        const rawPosition =
          typeof session.position === 'number' &&
          Number.isFinite(session.position)
            ? session.position
            : 0;
        const restoredPosition =
          storedDuration > 0
            ? Math.min(
                Math.max(rawPosition, 0),
                Math.max(storedDuration - 1000, 0),
              )
            : Math.max(rawPosition, 0);
        applyQueue(storedQueue, idx);
        applyPosition(restoredPosition);
        setDuration(storedDuration);
        applyStatus('paused');
      }
      setSessionReady(true);
    });
    return () => {
      alive = false;
    };
  }, [applyPosition, applyQueue, applyStatus]);

  useEffect(() => {
    if (!sessionReady) {
      return;
    }
    persistSession();
  }, [sessionReady, queue, currentIndex, persistSession]);

  useEffect(() => {
    if (!sessionReady) {
      return;
    }
    persistSession();
  }, [sessionReady, status, persistSession]);

  // 退到后台时立即落盘一次进度，降低进程被回收时的丢失概率
  useEffect(() => {
    if (!sessionReady) {
      return;
    }
    const subscription = AppState.addEventListener('change', nextState => {
      if (nextState !== 'active') {
        persistSession();
      }
    });
    return () => subscription.remove();
  }, [sessionReady, persistSession]);

  const currentTrack = useMemo(
    () =>
      currentIndex >= 0 && currentIndex < queue.length
        ? queue[currentIndex]
        : null,
    [queue, currentIndex],
  );

  // 点歌只先解析「起始曲目」，解析完成立刻交给原生开始播放，不再等后面 4 首预解析；
  // 后续窗口曲目在播放开始后由 prefetchQueueWindow 后台解析并回填，点歌出声最多只需 1 次解析。
  const prepareQueue = useCallback(
    async (tracks: Track[], startIndex: number) => {
      const safeStart = Math.min(Math.max(startIndex, 0), tracks.length - 1);
      const startTrack = tracks[safeStart];
      let startResolved: Track;
      if (needsTrackResolution(startTrack)) {
        try {
          const resolved = await resolveTrack(startTrack);
          if (!resolved.uri) {
            throw new Error('未解析到可播放地址');
          }
          startResolved = resolved;
        } catch (error) {
          logError(
            'Play/prepare',
            `起始曲目解析失败 | ${describeTrack(startTrack)}`,
            error,
          );
          throw error;
        }
      } else {
        startResolved = startTrack;
      }
      const prepared = tracks.slice();
      prepared[safeStart] = startResolved;
      return { tracks: prepared, startIndex: safeStart };
    },
    [resolveTrack],
  );

  /**
   * 后台预解析播放窗口：当前曲目开始播放后，再慢慢解析后面最多 4 首并回填到 App 队列与原生队列。
   * - 不阻塞点歌首响（用户体感：点下去 1～2 秒内出声）；
   * - 仍然保持每次只预解析少量，避免整队列并发触发 B站 412 风控；
   * - 遇到风控/限流立即停止后续预解析。
   */
  const prefetchQueueWindow = useCallback(
    async (baseTracks: Track[], startIndex: number, requestId: number) => {
      const windowEnd = Math.min(baseTracks.length - 1, startIndex + PREPARE_WINDOW);
      const order: number[] = [];
      for (let index = startIndex + 1; index <= windowEnd; index++) {
        order.push(index);
      }
      if (order.length === 0) {
        return;
      }
      let riskAborted = false;
      await mapWithConcurrency(order, PREPARE_CONCURRENCY, async index => {
        if (riskAborted || playRequestRef.current !== requestId) {
          return;
        }
        const track = baseTracks[index];
        if (!needsTrackResolution(track)) {
          return;
        }
        try {
          const resolved = await resolveTrack(track);
          if (!resolved.uri) {
            return;
          }
          if (playRequestRef.current !== requestId) {
            return;
          }
          const currentQueue = queueRef.current;
          if (currentQueue[index]?.id !== track.id) {
            return;
          }
          const nextQueue = currentQueue.map((item, i) =>
            i === index ? resolved : item,
          );
          applyQueue(nextQueue, indexRef.current);
          await playerReplaceQueueItem(index, resolved);
          logInfo(
            'Play/prefetch',
            `后台预解析成功 index=${index} | ${describeTrack(resolved)}`,
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          if (PLAY_RISK_ERROR_RE.test(message)) {
            riskAborted = true;
            logWarn(
              'Play/prefetch',
              `预解析触发风控，停止后续预解析 | ${describeTrack(track)} | ${message}`,
            );
          } else {
            logWarn(
              'Play/prefetch',
              `预解析失败，播到时再重试 | ${describeTrack(track)} | ${message}`,
            );
          }
        }
      });
    },
    [applyQueue, resolveTrack],
  );

  const playTracks = useCallback(
    async (tracks: Track[], startIndex = 0, startPositionMs = 0) => {
      if (tracks.length === 0) {
        return;
      }
      // 令牌自增：只有最后一次 playTracks 调用有权落地播放状态
      const requestId = playRequestRef.current + 1;
      playRequestRef.current = requestId;
      const startTrackForLog = tracks[Math.min(Math.max(startIndex, 0), tracks.length - 1)];
      logInfo(
        'Play/request',
        `#${requestId} 播放请求 index=${startIndex}/${tracks.length} | ${describeTrack(startTrackForLog)}`,
      );
      try {
        const prepared = await prepareQueue(tracks, startIndex);
        // 解析是异步的，期间用户可能又点了别的歌；过期请求直接丢弃
        if (playRequestRef.current !== requestId) {
          return;
        }
        const startTrack = prepared.tracks[prepared.startIndex];
        const maxStart =
          startTrack.duration > 0
            ? Math.max(startTrack.duration - 1000, 0)
            : Number.MAX_SAFE_INTEGER;
        const startPosition = Math.max(
          0,
          Math.min(Math.round(startPositionMs), maxStart),
        );
        applyQueue(prepared.tracks, prepared.startIndex);
        applyPosition(startPosition);
        setDuration(startTrack.duration || 0);
        applyStatus('loading');
        nativeLoadedRef.current = true;
        await playerPlayQueue(
          prepared.tracks,
          prepared.startIndex,
          true,
          startPosition,
        );
        logInfo(
          'Play/request',
          `#${requestId} 已提交原生播放队列 start=${prepared.startIndex}/${prepared.tracks.length} position=${startPosition} | ${describeTrack(startTrack)}`,
        );
        // 原生已开始播当前曲目，后台再预解析后面几首（不阻塞首响）
        void prefetchQueueWindow(prepared.tracks, prepared.startIndex, requestId);
        await playerSetRepeatMode(repeatRef.current);
        await playerSetShuffle(shuffleRef.current);
        await playerSetVolume(1);
        if (!notificationAskedRef.current) {
          notificationAskedRef.current = true;
          void requestNotificationPermission();
        }
      } catch (error) {
        // 过期请求被新请求取代，其错误无意义，不要覆盖新播放状态
        if (playRequestRef.current !== requestId) {
          logWarn(
            'Play/request',
            `#${requestId} 过期请求失败已忽略 | ${describeTrack(startTrackForLog)} | ${error instanceof Error ? error.message : String(error)}`,
          );
          return;
        }
        const message =
          error instanceof Error && error.message
            ? error.message
            : '播放失败，请稍后重试';
        logError(
          'Play/request',
          `#${requestId} 播放请求失败 | ${describeTrack(startTrackForLog)}`,
          error,
        );
        applyStatus('error');
        showNotice(message);
      }
    },
    [
      applyPosition,
      applyQueue,
      applyStatus,
      prefetchQueueWindow,
      prepareQueue,
      showNotice,
    ],
  );

  const playTrack = useCallback(
    async (track: Track, contextTracks?: Track[]) => {
      if (contextTracks && contextTracks.length > 0) {
        const idx = contextTracks.findIndex(item => item.id === track.id);
        await playTracks(contextTracks, idx >= 0 ? idx : 0);
        return;
      }
      await playTracks([track], 0);
    },
    [playTracks],
  );

  const togglePlay = useCallback(async () => {
    const currentQueue = queueRef.current;
    const idx = indexRef.current;
    if (currentQueue.length === 0 || idx < 0 || idx >= currentQueue.length) {
      return;
    }
    const currentStatus = statusRef.current;
    if (currentStatus === 'playing' || currentStatus === 'buffering') {
      applyStatus('paused');
      await playerPause();
      return;
    }
    if (!nativeLoadedRef.current) {
      await playTracks(currentQueue, idx, positionRef.current);
      return;
    }
    if (currentStatus === 'ended') {
      applyPosition(0);
      await playerSeek(0);
    }
    applyStatus('playing');
    await playerResume();
  }, [applyPosition, applyStatus, playTracks]);

  const next = useCallback(async () => {
    const length = queueRef.current.length;
    if (length === 0) {
      return;
    }
    if (!isNativeAvailable) {
      const target = resolveNextIndex(
        indexRef.current,
        length,
        repeatRef.current,
      );
      if (target >= 0) {
        applyQueue(queueRef.current, target);
        applyPosition(0);
      }
      return;
    }
    if (!nativeLoadedRef.current) {
      const target = resolveNextIndex(
        indexRef.current,
        length,
        repeatRef.current,
      );
      if (target >= 0) {
        await playTracks(queueRef.current, target);
      }
      return;
    }
    await playerSkipNext();
  }, [applyPosition, applyQueue, playTracks]);

  const previous = useCallback(async () => {
    if (queueRef.current.length === 0) {
      return;
    }
    if (!isNativeAvailable) {
      const target = Math.max(0, indexRef.current - 1);
      applyQueue(queueRef.current, target);
      applyPosition(0);
      return;
    }
    if (!nativeLoadedRef.current) {
      const target = Math.max(0, indexRef.current - 1);
      await playTracks(queueRef.current, target);
      return;
    }
    if (positionRef.current > 3000) {
      applyPosition(0);
      await playerSeek(0);
      return;
    }
    await playerSkipPrevious();
  }, [applyPosition, applyQueue, playTracks]);

  const seek = useCallback(
    async (positionMs: number) => {
      const target = Math.max(0, Math.round(positionMs));
      applyPosition(target);
      persistSession();
      await playerSeek(target);
    },
    [applyPosition, persistSession],
  );

  const cycleRepeat = useCallback(() => {
    const nextMode = nextRepeatMode(repeatRef.current);
    repeatRef.current = nextMode;
    setRepeat(nextMode);
    void playerSetRepeatMode(nextMode);
  }, []);

  const toggleShuffle = useCallback(() => {
    const nextValue = !shuffleRef.current;
    shuffleRef.current = nextValue;
    setShuffle(nextValue);
    void playerSetShuffle(nextValue);
  }, []);

  const playNext = useCallback(
    async (track: Track) => {
      let playable = track;
      if (needsTrackResolution(track)) {
        try {
          playable = await resolveTrack(track);
        } catch (error) {
          showNotice(
            error instanceof Error ? error.message : '无法解析播放地址',
          );
          return;
        }
      }
      const currentQueue = queueRef.current;
      const idx = indexRef.current;
      if (currentQueue.length === 0 || idx < 0) {
        await playTracks([playable], 0);
        return;
      }
      const insertAt = Math.min(idx + 1, currentQueue.length);
      const nextQueue = [
        ...currentQueue.slice(0, insertAt),
        playable,
        ...currentQueue.slice(insertAt),
      ];
      applyQueue(nextQueue, idx);
      await playerInsertNext(playable);
      showNotice('已加入下一首');
    },
    [applyQueue, playTracks, resolveTrack, showNotice],
  );

  const removeFromQueue = useCallback(
    async (index: number) => {
      const currentQueue = queueRef.current;
      if (index < 0 || index >= currentQueue.length) {
        return;
      }
      const currentIdx = indexRef.current;
      const nextQueue = currentQueue.filter((_, i) => i !== index);
      await playerRemoveAt(index);
      if (nextQueue.length === 0) {
        applyQueue([], -1);
        applyStatus('idle');
        applyPosition(0);
        setDuration(0);
        nativeLoadedRef.current = false;
        await playerPause();
        return;
      }
      let nextIndex = currentIdx;
      if (index < currentIdx) {
        nextIndex = currentIdx - 1;
      } else if (index === currentIdx) {
        nextIndex = Math.min(currentIdx, nextQueue.length - 1);
      }
      applyQueue(nextQueue, nextIndex);
      setDuration(nextQueue[nextIndex]?.duration || 0);
    },
    [applyPosition, applyQueue, applyStatus],
  );

  const jumpTo = useCallback(
    async (index: number) => {
      const currentQueue = queueRef.current;
      if (index < 0 || index >= currentQueue.length) {
        return;
      }
      if (!nativeLoadedRef.current) {
        await playTracks(currentQueue, index);
        return;
      }
      applyPosition(0);
      applyStatus('playing');
      await playerSeekToIndex(index);
    },
    [applyPosition, applyStatus, playTracks],
  );

  const replaceCurrentTrack = useCallback(
    async (track: Track) => {
      const currentQueue = queueRef.current;
      const idx = indexRef.current;
      if (currentQueue.length === 0 || idx < 0 || idx >= currentQueue.length) {
        await playTracks([track], 0);
        return;
      }
      const nextQueue = currentQueue.map((item, i) =>
        i === idx ? track : item,
      );
      await playTracks(nextQueue, idx, positionRef.current);
    },
    [playTracks],
  );

  const startSleepTimer = useCallback(
    (minutes: number) => {
      if (minutes <= 0) {
        setSleepTimer(null);
        void playerSetSleepTimer(0);
        void playerSetVolume(1);
        return;
      }
      const endsAt = Date.now() + minutes * 60000;
      setSleepRemainingMs(minutes * 60000);
      setSleepTimer({ minutes, endsAt });
      // 真正的计时交给原生播放服务：App 进后台 JS 会被挂起，
      // 只有原生层才能保证到点就停，而不是回到前台才停。
      void playerSetSleepTimer(minutes);
      showNotice(`已开启 ${minutes} 分钟睡眠定时`);
    },
    [showNotice],
  );

  const cancelSleepTimer = useCallback(() => {
    setSleepTimer(null);
    setSleepRemainingMs(0);
    void playerSetSleepTimer(0);
    void playerSetVolume(1);
  }, []);

  const resetPlayer = useCallback(async () => {
    await playerClearQueue();
    nativeLoadedRef.current = false;
    lastRecordedRef.current = null;
    void playerSetSleepTimer(0);
    setSleepTimer(null);
    setSleepRemainingMs(0);
    applyQueue([], -1);
    applyStatus('idle');
    applyPosition(0);
    setDuration(0);
  }, [applyPosition, applyQueue, applyStatus]);

  // 同步原生播放状态
  useEffect(() => {
    const subscription = subscribePlaybackState(event => {
      if (event.status === 'error' && statusRef.current !== 'error') {
        const failedTrack = queueRef.current[indexRef.current];
        const nativeReason = (event.error || '').trim();
        logError(
          'Play/native-error',
          `原生播放器报错 reason=${nativeReason || '未知'} index=${event.index} | ${describeTrack(failedTrack)}`,
        );
        const failureNotice = nativeReason
          ? `播放失败：${nativeReason.slice(0, 40)}`
          : '播放失败，请检查网络或音源';
        const lastRetry = errorRetryRef.current;
        const inCooldown =
          lastRetry &&
          lastRetry.trackId === failedTrack?.id &&
          Date.now() - lastRetry.at < 15000;
        if (
          failedTrack &&
          failedTrack.source === 'plugin' &&
          failedTrack.pluginId &&
          !inCooldown
        ) {
          // 自动换源：先重解析原曲（临时地址过期场景），失败再依次尝试同歌其他音源。
          // 用 series 记录本轮已尝试的曲目 id，避免多个音源循环重试。
          errorRetryRef.current = {
            trackId: failedTrack.id,
            at: Date.now(),
            triedIds: [failedTrack.id],
          };
          void (async () => {
            const stillCurrent = () =>
              queueRef.current[indexRef.current]?.id === failedTrack.id;
            // 第一步：地址可能过期，重解析原曲目
            try {
              const refreshed = await resolveTrack({
                ...failedTrack,
                resolved: true,
              });
              if (refreshed.uri && stillCurrent()) {
                logInfo(
                  'Play/recover',
                  `原曲重解析成功，替换播放 | ${describeTrack(refreshed)}`,
                );
                await replaceCurrentTrack(refreshed);
                return;
              }
              logWarn(
                'Play/recover',
                `原曲重解析未得到可用地址 | ${describeTrack(failedTrack)}`,
              );
            } catch (error) {
              logWarn(
                'Play/recover',
                `原曲重解析失败 | ${describeTrack(failedTrack)} | ${
                  error instanceof Error ? error.message : String(error)
                }`,
              );
            }
            if (!stillCurrent()) {
              return;
            }
            // 第二步：找同歌的其他音源候选，逐个解析，第一个能播的替换上去
            try {
              const candidates = await findSourceCandidates(failedTrack);
              logInfo(
                'Play/recover',
                `候选音源 ${candidates.length} 个 | ${describeTrack(failedTrack)}`,
              );
              for (const candidate of candidates) {
                if (!stillCurrent()) {
                  return;
                }
                try {
                  const resolved = await resolveTrack(candidate);
                  if (resolved.uri && stillCurrent()) {
                    await replaceCurrentTrack(resolved);
                    logInfo(
                      'Play/recover',
                      `已切换候选音源 | ${describeTrack(resolved)}`,
                    );
                    showNotice('已自动切换到其他音源');
                    return;
                  }
                } catch (error) {
                  logWarn(
                    'Play/recover',
                    `候选音源解析失败 | ${describeTrack(candidate)} | ${
                      error instanceof Error ? error.message : String(error)
                    }`,
                  );
                }
              }
              logError(
                'Play/recover',
                `所有候选音源均失败，最终原因=${nativeReason || '未知'} | ${describeTrack(failedTrack)}`,
              );
            } catch (error) {
              logError(
                'Play/recover',
                `候选音源搜索失败 | ${describeTrack(failedTrack)}`,
                error,
              );
            }
            if (stillCurrent()) {
              showNotice(failureNotice);
            }
          })();
        } else {
          if (failedTrack && inCooldown) {
            logWarn(
              'Play/recover',
              `重试冷却中，直接提示失败 | ${describeTrack(failedTrack)}`,
            );
          }
          logError(
            'Play/failed',
            `播放失败 reason=${nativeReason || '未知'} | ${describeTrack(failedTrack)}`,
          );
          showNotice(failureNotice);
        }
      }
      if (event.status) {
        applyStatus(event.status);
      }
      if (typeof event.position === 'number') {
        applyPosition(event.position);
      }
      if (typeof event.duration === 'number' && event.duration > 0) {
        setDuration(event.duration);
      }
      if (
        typeof event.index === 'number' &&
        event.index >= 0 &&
        event.index < queueRef.current.length &&
        event.index !== indexRef.current
      ) {
        indexRef.current = event.index;
        setCurrentIndex(event.index);
        const track = queueRef.current[event.index];
        if (track && track.duration > 0) {
          setDuration(track.duration);
        }
      }
    });
    return () => subscription.remove();
  }, [
    applyPosition,
    applyStatus,
    showNotice,
    resolveTrack,
    findSourceCandidates,
    replaceCurrentTrack,
  ]);

  // 播放中轮询进度
  useEffect(() => {
    if (!isNativeAvailable) {
      return;
    }
    if (status !== 'playing' && status !== 'buffering') {
      return;
    }
    const timer = setInterval(async () => {
      const state = await playerGetState();
      if (typeof state.position === 'number') {
        applyPosition(state.position);
      }
      if (typeof state.duration === 'number' && state.duration > 0) {
        setDuration(state.duration);
      }
      if (state.status && state.status !== statusRef.current) {
        applyStatus(state.status);
      }
      if (Date.now() - lastPositionSaveRef.current >= 5000) {
        persistSession();
      }
    }, 500);
    return () => clearInterval(timer);
  }, [status, applyPosition, applyStatus, persistSession]);

  // 卡顿看门狗：长时间停在 loading/buffering 时，把原生实时状态写进运行日志。
  // 之前"进度 0:00、按钮显示暂停、但没有声音也不报错"的情况完全无迹可查，
  // 这里 12 秒没进入播放就记一条 Play/stall（含 status/position/buffering/error）。
  useEffect(() => {
    if (!isNativeAvailable) {
      return;
    }
    if (status !== 'loading' && status !== 'buffering') {
      return;
    }
    const trackSnapshot = queueRef.current[indexRef.current];
    const timer = setTimeout(() => {
      void (async () => {
        // 直接探测当前播放地址，区分「地址被 CDN/风控拒绝」和「播放器卡死」
        let probeNote = '';
        const probeUrl = trackSnapshot?.uri ?? '';
        if (/^https?:\/\//i.test(probeUrl)) {
          try {
            const res = await fetch(probeUrl, {
              method: 'GET',
              headers: { ...(trackSnapshot?.headers ?? {}), Range: 'bytes=0-1023' },
            });
            probeNote = ` probeHttp=${res.status} ${res.headers?.get?.('content-type') ?? ''}`;
            try {
              await res.text();
            } catch {
              // 仅探测状态码
            }
          } catch (probeError) {
            probeNote = ` probeError=${
              probeError instanceof Error ? probeError.message : String(probeError)
            }`;
          }
        }
        try {
          const state = await playerGetState();
          logError(
            'Play/stall',
            `播放卡在 ${status} 超过 12s：nativeStatus=${state.status} position=${Math.round(
              state.position,
            )} duration=${Math.round(state.duration)} buffering=${state.buffering} error=${
              state.error ?? '无'
            }${probeNote} | ${describeTrack(trackSnapshot)}`,
          );
        } catch (error) {
          logError(
            'Play/stall',
            `播放卡在 ${status} 超过 12s，读取原生状态失败 | ${describeTrack(trackSnapshot)}`,
            error,
          );
        }
      })();
    }, 12000);
    return () => clearTimeout(timer);
  }, [status]);

  const flushListenTick = useCallback(() => {
    const event = listenEventRef.current;
    const tick = listenTickRef.current;
    if (!event || tick == null) {
      return;
    }
    const now = Date.now();
    const delta = now - tick;
    listenTickRef.current = now;
    if (delta > 0) {
      recordListenTime(event.playedAt, delta);
    }
  }, [recordListenTime]);

  // 记录播放历史，并按真实播放时间累计收听时长（每 10 秒落一次，暂停 / 切歌时结算）
  useEffect(() => {
    if (!currentTrack || status !== 'playing') {
      if (listenTickRef.current != null) {
        flushListenTick();
      }
      listenTickRef.current = null;
      return;
    }
    if (lastRecordedRef.current !== currentTrack.id) {
      if (listenTickRef.current != null) {
        flushListenTick();
      }
      listenTickRef.current = null;
      const playedAt = recordPlay(currentTrack);
      listenEventRef.current = { trackId: currentTrack.id, playedAt };
      lastRecordedRef.current = currentTrack.id;
    } else if (
      !listenEventRef.current ||
      listenEventRef.current.trackId !== currentTrack.id
    ) {
      const playedAt = recordPlay(currentTrack);
      listenEventRef.current = { trackId: currentTrack.id, playedAt };
    }
    if (listenTickRef.current == null) {
      listenTickRef.current = Date.now();
    }
    const timer = setInterval(flushListenTick, 10000);
    return () => {
      clearInterval(timer);
      flushListenTick();
      listenTickRef.current = null;
    };
  }, [currentTrack, status, recordPlay, flushListenTick]);

  // 睡眠定时：界面倒计时。
  // 计时与到点停播都在原生 PlaybackService 里（Handler + AlarmManager），
  // 这里只负责把剩余时间画出来，并兜底清理已过期的状态。
  useEffect(() => {
    if (!sleepTimer) {
      setSleepRemainingMs(0);
      return;
    }
    const tick = () => {
      const remaining = sleepTimer.endsAt - Date.now();
      if (remaining <= 0) {
        setSleepRemainingMs(0);
        setSleepTimer(null);
        return;
      }
      setSleepRemainingMs(remaining);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [sleepTimer]);

  // 原生定时到点后会发 sleepTimerEnded：把界面状态收干净
  useEffect(() => {
    const sub = subscribeUiEvent(event => {
      if (event !== 'sleepTimerEnded') {
        return;
      }
      setSleepTimer(null);
      setSleepRemainingMs(0);
      showNotice('睡眠定时已结束');
      if (
        statusRef.current === 'playing' ||
        statusRef.current === 'buffering'
      ) {
        applyStatus('paused');
      }
    });
    return () => sub.remove();
  }, [applyStatus, showNotice]);

  const progress = useMemo<PlayerProgressValue>(
    () => ({ position, duration }),
    [position, duration],
  );

  const value = useMemo<PlayerContextValue>(
    () => ({
      queue,
      currentIndex,
      currentTrack,
      status,
      repeat,
      shuffle,
      notice,
      sleepTimer,
      sleepRemainingMs,
      playTracks,
      playTrack,
      togglePlay,
      next,
      previous,
      seek,
      cycleRepeat,
      toggleShuffle,
      playNext,
      removeFromQueue,
      jumpTo,
      replaceCurrentTrack,
      startSleepTimer,
      cancelSleepTimer,
      dismissNotice,
      showNotice,
      resetPlayer,
    }),
    [
      queue,
      currentIndex,
      currentTrack,
      status,
      repeat,
      shuffle,
      notice,
      sleepTimer,
      sleepRemainingMs,
      playTracks,
      playTrack,
      togglePlay,
      next,
      previous,
      seek,
      cycleRepeat,
      toggleShuffle,
      playNext,
      removeFromQueue,
      jumpTo,
      replaceCurrentTrack,
      startSleepTimer,
      cancelSleepTimer,
      dismissNotice,
      showNotice,
      resetPlayer,
    ],
  );

  return (
    <PlayerContext.Provider value={value}>
      <PlayerProgressContext.Provider value={progress}>
        {children}
      </PlayerProgressContext.Provider>
    </PlayerContext.Provider>
  );
}

export function usePlayer(): PlayerContextValue {
  const context = useContext(PlayerContext);
  if (!context) {
    throw new Error('usePlayer 必须在 PlayerProvider 内使用');
  }
  return context;
}

/** 单独订阅播放进度，避免 500ms 进度刷新触发整个页面树重渲染。 */
export function usePlayerProgress(): PlayerProgressValue {
  const context = useContext(PlayerProgressContext);
  if (!context) {
    throw new Error('usePlayerProgress 必须在 PlayerProvider 内使用');
  }
  return context;
}
