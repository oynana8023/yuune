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
  playerAppendQueueItem,
  playerClearQueue,
  playerGetState,
  playerInsertNext,
  playerPause,
  playerPlayQueue,
  playerRemoveAt,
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
import { friendlyPlayError } from './playError';
import {
  MAX_LOCAL_AUTO_SKIP,
  isStalePlaybackError,
  localFormatLabel,
  parseLocalFormatTag,
  pickNextLocalCandidate,
} from './localPlayback';
import { useLibrary } from '../library/LibraryProvider';
import { pendingErrorCode } from '../import/pendingMatch';
import { playTrackInOriginApp } from '../import/originLauncher';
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
import { needsTrackResolution, nextRepeatMode } from './queue';

const MAX_PERSISTED_QUEUE = 200;
/**
 * 只预解析「当前曲目 + 往后 N 首」的窗口，其余曲目在切到时再解析。
 * 之前一次播放会把整个歌单（实测 122 首）全部解析，瞬间发出上百个 playurl 请求，
 * B站随即返回 HTTP 412 风控，之后搜索和解析全部失败——这是「所有歌都播不了」的根因。
 */
const PREPARE_WINDOW = 3;
/** 点歌出声后再开始后台预解析，避免和首响抢同一串行请求队列。 */
const PREFETCH_INITIAL_DELAY_MS = 750;
/** 每预解析并追加一首后的间隔，保证用户随时点歌/搜索都能快速插队。 */
const PREFETCH_PACE_MS = 500;
/** 单轮播放里最多自动跳过多少首无源曲目（同时不超过歌单长度，避免整张歌单卡死） */
const MAX_PENDING_AUTO_SKIP = 60;
/** 音源风控 / 限流类错误：命中后停止继续预解析与换源，避免继续撞墙放大风控。 */
const PLAY_RISK_ERROR_RE =
  /风控|冷却|\(41[0-9]\)|\(429\)|CIRCUIT|Rate.?Limit|暂时繁忙|受限/i;
/** 本地音频容器不被 ExoPlayer 识别（APE / WMA / 加密封装 / 损坏文件等）。 */
const LOCAL_UNSUPPORTED_RE =
  /ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED|UnrecognizedInputFormatException/i;

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/** 随机播放时挑下一首，尽量避开当前曲目。 */
function pickShuffleIndex(length: number, current: number): number {
  if (length <= 1) {
    return current;
  }
  let candidate = current;
  for (let attempt = 0; attempt < 8 && candidate === current; attempt++) {
    candidate = Math.floor(Math.random() * length);
  }
  return candidate === current ? (current + 1) % length : candidate;
}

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
  const {
    recordPlay,
    recordListenTime,
    resolvePendingTrack,
    markPendingFailed,
  } = useLibrary();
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
  /** 原生队列第 0 项对应的 App 全量队列下标；原生只持有从该下标起的一段连续已解析窗口。 */
  const nativeBaseRef = useRef(-1);
  const nativeCountRef = useRef(0);
  const extendingRef = useRef(false);
  const extendTokenRef = useRef(0);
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
  /**
   * 本轮播放里已经确认无法播放的本地曲目 id。
   * 自动跳过时排除它们，避免在几个坏文件之间无限循环；用户重新点歌时清空。
   */
  const failedLocalRef = useRef<Set<string>>(new Set());
  /** 连续因「未找到可播放音源」自动跳过的待匹配曲目计数，成功播放后清零 */
  const pendingSkipRef = useRef(0);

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
        if (startTrack.source === 'pending') {
          resolvePendingTrack(startTrack.id, startResolved);
        }
      } else {
        startResolved = startTrack;
      }
      const prepared = tracks.slice();
      prepared[safeStart] = startResolved;
      return { tracks: prepared, startIndex: safeStart };
    },
    [resolveTrack, resolvePendingTrack],
  );

  /**
   * 原生队列只保存「从起始曲目开始的一段连续已解析窗口」：
   * 未解析曲目没有可播 url，若整条队列交给原生，空 url 会被原生跳过，
   * 导致原生下标与 App 全量队列下标错位——点第 60 首却显示/控制成前面的歌。
   * 这里按顺序逐个解析并追加到原生队列末尾，保持 原生下标 = nativeBase + k 严格对齐；
   * 每次只往后补最多 PREPARE_WINDOW 首，避免并发过多触发 B站 412 风控。
   */
  const extendNativeQueue = useCallback(
    async (requestId: number, desiredAhead: number) => {
      if (extendingRef.current || shuffleRef.current) {
        return;
      }
      extendingRef.current = true;
      const token = extendTokenRef.current + 1;
      extendTokenRef.current = token;
      try {
        // 先让当前曲目真正出声，再慢慢往后预解析，避免点歌瞬间同时发出多组请求
        await sleep(PREFETCH_INITIAL_DELAY_MS);
        let first = true;
        while (playRequestRef.current === requestId && !shuffleRef.current) {
          if (!first) {
            await sleep(PREFETCH_PACE_MS);
            if (playRequestRef.current !== requestId) {
              break;
            }
          }
          first = false;
          const base = nativeBaseRef.current;
          if (base < 0 || !nativeLoadedRef.current) {
            break;
          }
          const currentQueue = queueRef.current;
          const targetEnd = Math.min(
            currentQueue.length - 1,
            indexRef.current + desiredAhead,
          );
          const nextIndex = base + nativeCountRef.current;
          if (nextIndex > targetEnd) {
            break;
          }
          const track = currentQueue[nextIndex];
          if (!track) {
            break;
          }
          let playable = track;
          if (needsTrackResolution(track)) {
            try {
              playable = await resolveTrack(track);
              if (!playable.uri) {
                break;
              }
            } catch (error) {
              const message =
                error instanceof Error ? error.message : String(error);
              if (PLAY_RISK_ERROR_RE.test(message)) {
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
              break;
            }
          }
          if (
            playRequestRef.current !== requestId ||
            nativeBaseRef.current !== base ||
            base + nativeCountRef.current !== nextIndex ||
            !nativeLoadedRef.current
          ) {
            break;
          }
          if (playable !== track) {
            if (track.source === 'pending') {
              resolvePendingTrack(track.id, playable);
            }
            const latest =
              queueRef.current[nextIndex]?.id === track.id
                ? queueRef.current.map((item, i) =>
                    i === nextIndex ? playable : item,
                  )
                : queueRef.current;
            applyQueue(latest, indexRef.current);
          }
          await playerAppendQueueItem(playable);
          nativeCountRef.current += 1;
          logInfo(
            'Play/prefetch',
            `后台预解析并追加成功 index=${nextIndex} | ${describeTrack(playable)}`,
          );
        }
      } finally {
        // 新一轮点歌会递增 token；旧任务收尾时不解除新任务的锁
        if (extendTokenRef.current === token) {
          extendingRef.current = false;
        }
      }
    },
    [applyQueue, resolveTrack, resolvePendingTrack],
  );

  /** 把原生队列下标映射回 App 全量队列下标（优先按 mediaId 校准，避免任何边界错位）。 */
  const syncNativeIndex = useCallback(
    (nativeIndex: number, mediaId?: string | null) => {
      if (!nativeLoadedRef.current || nativeBaseRef.current < 0) {
        return;
      }
      if (typeof nativeIndex !== 'number' || nativeIndex < 0) {
        return;
      }
      const base = nativeBaseRef.current;
      const currentQueue = queueRef.current;
      const windowEnd = Math.min(
        currentQueue.length,
        base + nativeCountRef.current,
      );
      let appIndex = base + nativeIndex;
      if (
        mediaId &&
        (appIndex < base ||
          appIndex >= windowEnd ||
          currentQueue[appIndex]?.id !== mediaId)
      ) {
        // 只在「当前原生连续窗口」里按 mediaId 校准；找不到说明是上一轮队列的迟到事件，直接丢弃
        let found = -1;
        for (let i = base; i < windowEnd; i++) {
          if (currentQueue[i]?.id === mediaId) {
            found = i;
            break;
          }
        }
        if (found < 0) {
          return;
        }
        appIndex = found;
      }
      if (appIndex < base || appIndex >= windowEnd) {
        return;
      }
      if (appIndex !== indexRef.current) {
        indexRef.current = appIndex;
        setCurrentIndex(appIndex);
        const track = currentQueue[appIndex];
        if (track && track.duration > 0) {
          setDuration(track.duration);
        }
        logInfo(
          'Play/native',
          `原生切歌 → App index=${appIndex} | ${describeTrack(track)}`,
        );
      }
      const remaining = base + nativeCountRef.current - 1 - appIndex;
      if (remaining <= 2) {
        void extendNativeQueue(playRequestRef.current, PREPARE_WINDOW);
      }
    },
    [extendNativeQueue],
  );

  const playTracks = useCallback(
    async (
      tracks: Track[],
      startIndex = 0,
      startPositionMs = 0,
      options?: { keepFailed?: boolean; autoSkip?: boolean },
    ) => {
      if (tracks.length === 0) {
        return;
      }
      // 令牌自增：只有最后一次 playTracks 调用有权落地播放状态
      const requestId = playRequestRef.current + 1;
      playRequestRef.current = requestId;
      // 用户重新点歌 / 自动续播时清空「已失败本地曲目」记录；
      // 自动跳过的内部调用会带上 keepFailed，保留记录以避免循环跳过。
      if (!options?.keepFailed) {
        failedLocalRef.current = new Set();
      }
      const autoSkip = Boolean(options?.autoSkip);
      let safeStart = Math.min(Math.max(startIndex, 0), tracks.length - 1);
      // 自动跳过：已经确认无源的曲目直接略过，不重复搜索；全跳完就停下提示
      if (autoSkip) {
        while (
          safeStart < tracks.length &&
          tracks[safeStart].source === 'pending' &&
          tracks[safeStart].matchFailedAt
        ) {
          safeStart += 1;
        }
        if (safeStart >= tracks.length) {
          applyStatus('paused');
          showNotice('后面几首均未找到可播放音源，点单曲可用原平台播放');
          return;
        }
      }
      const startTrackForLog = tracks[safeStart];
      // 用户主动点击「已确认无源」的曲目：不再重复搜索，直接唤起导入来源的官方 App 播放。
      // 自动跳过流程不会走这里（autoSkip=true），避免播整张歌单时跳去外部 App。
      if (
        !autoSkip &&
        startTrackForLog.source === 'pending' &&
        startTrackForLog.matchFailedAt
      ) {
        const origin = await playTrackInOriginApp(startTrackForLog);
        if (origin) {
          applyQueue(tracks, safeStart);
          applyPosition(0);
          setDuration(startTrackForLog.duration || 0);
          applyStatus('paused');
          showNotice(origin.notice);
          return;
        }
      }
      // 立即把界面切到用户点的这首歌（解析需要 1~2 秒，旧实现会在这段时间继续显示上一首，
      // 快速进播放页时看到的就是「最开始点的歌」）；旧音频同时暂停，避免声画不同步。
      nativeLoadedRef.current = false;
      nativeBaseRef.current = -1;
      nativeCountRef.current = 0;
      extendTokenRef.current += 1;
      extendingRef.current = false;
      applyQueue(tracks, safeStart);
      applyPosition(0);
      setDuration(startTrackForLog.duration || 0);
      applyStatus('loading');
      // 先停掉旧音频，避免解析期间继续出声与新歌叠加（原生队列即将被整体替换）
      try {
        await playerPause();
      } catch {
        // 暂停失败不阻塞后续解析
      }
      if (playRequestRef.current !== requestId) {
        return;
      }
      logInfo(
        'Play/request',
        `#${requestId} 播放请求 index=${safeStart}/${tracks.length} | ${describeTrack(startTrackForLog)}`,
      );
      try {
        const prepared = await prepareQueue(tracks, safeStart);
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
        nativeBaseRef.current = prepared.startIndex;
        nativeCountRef.current = 1;
        // 原生队列只提交「起始曲目」这一项已解析项，后续由 extendNativeQueue 顺序追加，
        // 保证原生下标与 App 全量队列下标始终一一对应（原生 index 0 == App startIndex）。
        await playerPlayQueue([startTrack], 0, true, startPosition);
        pendingSkipRef.current = 0;
        logInfo(
          'Play/request',
          `#${requestId} 已提交原生播放窗口 base=${prepared.startIndex} position=${startPosition} | ${describeTrack(startTrack)}`,
        );
        // 原生已开始播当前曲目，后台再顺序预解析后面几首并追加（不阻塞首响）
        void extendNativeQueue(requestId, PREPARE_WINDOW);
        // 原生侧只做单曲循环；列表循环/顺序由 JS 在全量队列上处理，避免只在局部窗口里循环
        await playerSetRepeatMode(repeatRef.current === 'one' ? 'one' : 'off');
        // 原生 shuffle 只作用于局部窗口，随机播放改由 JS 在全量队列里挑下一首
        await playerSetShuffle(false);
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
        // 待匹配曲目在所有音源里都找不到时自动跳到下一首，避免整张歌单卡在一首没源的歌上；
        // 连续多首都失败就停下并说明，避免一口气发出大量搜索请求。
        if (
          startTrackForLog?.source === 'pending' &&
          pendingErrorCode(error) === 'PENDING_NOT_FOUND'
        ) {
          // 给这首打上「未找到音源」标记，列表里能区分没找过的和确认无源的
          markPendingFailed(startTrackForLog.id);
          const markedTracks = tracks.map((item, i) =>
            i === safeStart ? { ...item, matchFailedAt: Date.now() } : item,
          );
          const nextIndex = safeStart + 1;
          const attempt = pendingSkipRef.current + 1;
          const maxSkip = Math.min(tracks.length, MAX_PENDING_AUTO_SKIP);
          if (nextIndex < tracks.length && attempt <= maxSkip) {
            pendingSkipRef.current = attempt;
            logWarn(
              'Play/recover',
              `待匹配曲目未找到音源，自动跳下一首 index=${safeStart} -> ${nextIndex} | ${describeTrack(startTrackForLog)}`,
            );
            if (attempt === 1) {
              showNotice('未找到可播放音源，已自动跳过，点单曲可用原平台播放');
            }
            // keepFailed + autoSkip：后续已标记失败的曲目直接略过，不重复搜索、不跳去外部 App
            void playTracks(markedTracks, nextIndex, 0, {
              keepFailed: true,
              autoSkip: true,
            });
            return;
          }
          pendingSkipRef.current = 0;
          if (attempt > maxSkip) {
            showNotice(
              `连续 ${maxSkip} 首未找到可播放音源，已停止自动跳过；点单曲可用原平台播放`,
            );
          } else {
            showNotice('这首歌未找到可播放音源，点单曲可用原平台播放');
          }
        }
        nativeLoadedRef.current = false;
        nativeBaseRef.current = -1;
        nativeCountRef.current = 0;
        applyStatus('error');
        showNotice(message);
      }
    },
    [
      applyPosition,
      applyQueue,
      applyStatus,
      extendNativeQueue,
      markPendingFailed,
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
    // 正在解析起始曲目时不重复发起请求
    if (currentStatus === 'loading') {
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
    const idx = indexRef.current;
    let target = -1;
    if (shuffleRef.current) {
      target = pickShuffleIndex(length, idx);
    } else if (idx + 1 < length) {
      target = idx + 1;
    } else if (repeatRef.current === 'all') {
      target = 0;
    }
    if (target < 0) {
      return;
    }
    if (!isNativeAvailable) {
      applyQueue(queueRef.current, target);
      applyPosition(0);
      return;
    }
    const base = nativeBaseRef.current;
    // 只有目标就在原生连续窗口里的「下一首」才走原生切歌；跨窗口/循环回绕需要重建窗口
    const inNativeWindow =
      nativeLoadedRef.current &&
      base >= 0 &&
      target === idx + 1 &&
      target >= base &&
      target < base + nativeCountRef.current;
    if (inNativeWindow) {
      await playerSkipNext();
      return;
    }
    await playTracks(queueRef.current, target);
  }, [applyPosition, applyQueue, playTracks]);

  const previous = useCallback(async () => {
    const length = queueRef.current.length;
    if (length === 0) {
      return;
    }
    const idx = indexRef.current;
    const target = Math.max(0, idx - 1);
    if (!isNativeAvailable) {
      applyQueue(queueRef.current, target);
      applyPosition(0);
      return;
    }
    if (!nativeLoadedRef.current) {
      await playTracks(queueRef.current, target);
      return;
    }
    if (positionRef.current > 3000) {
      applyPosition(0);
      await playerSeek(0);
      return;
    }
    const base = nativeBaseRef.current;
    const inNativeWindow =
      base >= 0 &&
      target === idx - 1 &&
      target >= base &&
      target < base + nativeCountRef.current;
    if (inNativeWindow) {
      await playerSkipPrevious();
      return;
    }
    await playTracks(queueRef.current, target);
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
    // 原生只处理单曲循环；列表循环由 JS 在整条 App 队列末尾回绕
    void playerSetRepeatMode(nextMode === 'one' ? 'one' : 'off');
  }, []);

  const toggleShuffle = useCallback(() => {
    const nextValue = !shuffleRef.current;
    shuffleRef.current = nextValue;
    setShuffle(nextValue);
    // 原生 shuffle 只作用于局部窗口，随机顺序统一由 JS 在全量队列里决定
    void playerSetShuffle(false);
    if (
      isNativeAvailable &&
      nativeLoadedRef.current &&
      statusRef.current !== 'error' &&
      statusRef.current !== 'loading'
    ) {
      // 重建窗口：开启随机时原生窗口只保留当前曲目，播完后由 JS 随机挑下一首
      void playTracks(queueRef.current, indexRef.current, positionRef.current);
    }
  }, [playTracks]);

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
      const base = nativeBaseRef.current;
      // 只有当前曲目位于原生连续窗口内、且未随机播放时，才能安全地同步插入原生队列
      if (
        nativeLoadedRef.current &&
        !shuffleRef.current &&
        base >= 0 &&
        idx >= base &&
        idx < base + nativeCountRef.current
      ) {
        await playerInsertNext(playable);
        nativeCountRef.current += 1;
      }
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
      if (index === currentIdx) {
        // 删除正在播放的曲目：直接重建窗口播放下一首（或清空）
        if (nextQueue.length === 0) {
          if (nativeLoadedRef.current) {
            await playerClearQueue();
          }
          nativeLoadedRef.current = false;
          nativeBaseRef.current = -1;
          nativeCountRef.current = 0;
          applyQueue([], -1);
          applyStatus('idle');
          applyPosition(0);
          setDuration(0);
          await playerPause();
          return;
        }
        const nextIndex = Math.min(currentIdx, nextQueue.length - 1);
        await playTracks(nextQueue, nextIndex);
        return;
      }
      const nextIndex = index < currentIdx ? currentIdx - 1 : currentIdx;
      const base = nativeBaseRef.current;
      if (
        nativeLoadedRef.current &&
        base >= 0 &&
        index >= base &&
        index < base + nativeCountRef.current
      ) {
        await playerRemoveAt(index - base);
        nativeCountRef.current = Math.max(0, nativeCountRef.current - 1);
      } else if (index < base) {
        // 删除窗口起点之前的曲目：窗口内曲目在 App 队列里整体前移一位，基准同步前移
        nativeBaseRef.current = base - 1;
      }
      applyQueue(nextQueue, nextIndex);
      setDuration(nextQueue[nextIndex]?.duration || 0);
    },
    [applyPosition, applyQueue, applyStatus, playTracks],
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
      const base = nativeBaseRef.current;
      if (base >= 0 && index >= base && index < base + nativeCountRef.current) {
        applyPosition(0);
        applyStatus('playing');
        await playerSeekToIndex(index - base);
        return;
      }
      applyPosition(0);
      await playTracks(currentQueue, index);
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
    nativeBaseRef.current = -1;
    nativeCountRef.current = 0;
    extendTokenRef.current += 1;
    extendingRef.current = false;
    lastRecordedRef.current = null;
    void playerSetSleepTimer(0);
    setSleepTimer(null);
    setSleepRemainingMs(0);
    applyQueue([], -1);
    applyStatus('idle');
    applyPosition(0);
    setDuration(0);
  }, [applyPosition, applyQueue, applyStatus]);

  const handlePlaybackEnded = useCallback(() => {
    const currentQueue = queueRef.current;
    const idx = indexRef.current;
    if (currentQueue.length === 0 || idx < 0) {
      return;
    }
    // 单曲循环由原生 repeatMode=ONE 完成，不会走到 ended
    if (repeatRef.current === 'one') {
      return;
    }
    let target = -1;
    if (shuffleRef.current) {
      target = pickShuffleIndex(currentQueue.length, idx);
    } else if (idx + 1 < currentQueue.length) {
      target = idx + 1;
    } else if (repeatRef.current === 'all') {
      target = 0;
    }
    if (target < 0) {
      logInfo(
        'Play/ended',
        `队列播放结束 index=${idx}/${currentQueue.length} | ${describeTrack(currentQueue[idx])}`,
      );
      return;
    }
    logInfo(
      'Play/ended',
      `原生窗口播完，自动继续 index=${target} | ${describeTrack(currentQueue[target])}`,
    );
    void playTracks(currentQueue, target);
  }, [playTracks]);

  // 同步原生播放状态
  useEffect(() => {
    const subscription = subscribePlaybackState(event => {
      // 每次点歌会先重置窗口基准；重建期间旧原生服务发出的过期事件直接忽略
      if (!nativeLoadedRef.current || nativeBaseRef.current < 0) {
        return;
      }
      if (typeof event.index === 'number') {
        syncNativeIndex(event.index, event.mediaId);
      }
      const prevStatus = statusRef.current;
      if (event.status === 'error' && statusRef.current !== 'error') {
        const failedTrack = queueRef.current[indexRef.current];
        const nativeReason = (event.error || '').trim();
        // 切歌瞬间旧曲目的错误可能晚到；只处理确实属于当前曲目的错误，
        // 否则会把刚点、其实能播的歌误判为失败并跳过（v0.49 实测）。
        if (isStalePlaybackError(event, failedTrack?.id)) {
          logWarn(
            'Play/native-error',
            `忽略过期错误事件 error=${event.errorMediaId ?? event.mediaId ?? '-'} current=${failedTrack?.id ?? '-'}`,
          );
          return;
        }
        logError(
          'Play/native-error',
          `原生播放器报错 reason=${nativeReason || '未知'} index=${event.index} | ${describeTrack(failedTrack)}`,
        );
        const failureNotice = nativeReason
          ? `播放失败：${friendlyPlayError(nativeReason)}`
          : '播放失败，请检查网络或音源';
        // 本地文件没有「重解析 / 换源」概念，重试无意义：记录失败曲目后跳到
        // 队列里下一首「没失败过」的歌；整轮候选都失败就停下并说明原因，
        // 绝不能在一堆坏文件之间无限循环、反复弹提示。
        if (failedTrack?.source === 'local') {
          const unsupported = LOCAL_UNSUPPORTED_RE.test(nativeReason);
          const formatLabel = localFormatLabel(parseLocalFormatTag(nativeReason));
          const currentQueue = queueRef.current;
          const idx = indexRef.current;
          const failedIds = failedLocalRef.current;
          const alreadyFailed = failedIds.has(failedTrack.id);
          failedIds.add(failedTrack.id);
          const reachedCap = failedIds.size >= MAX_LOCAL_AUTO_SKIP;
          const target = reachedCap
            ? -1
            : pickNextLocalCandidate(
                currentQueue,
                idx,
                failedIds,
                shuffleRef.current,
                repeatRef.current,
              );
          if (target >= 0) {
            logWarn(
              'Play/recover',
              `本地音频无法播放(${unsupported ? formatLabel ?? '格式不支持' : '解码/读取失败'})，自动跳过 index=${idx} -> ${target} | ${describeTrack(failedTrack)}`,
            );
            // 只在首个坏文件时提示，连续跳过时不刷屏，最终停下时统一总结
            if (!alreadyFailed && failedIds.size === 1) {
              showNotice(
                formatLabel
                  ? `该本地文件为 ${formatLabel} 格式，暂不支持，已跳到下一首`
                  : unsupported
                    ? '本地音频格式不支持，已跳到下一首'
                    : '本地音频无法播放，已跳到下一首',
              );
            }
            void playTracks(currentQueue, target, 0, { keepFailed: true });
            return;
          }
          const reasonText =
            formatLabel ??
            (unsupported ? '格式不支持' : '无法解码或文件已损坏');
          if (reachedCap) {
            logWarn(
              'Play/recover',
              `连续 ${failedIds.size} 个本地音频无法播放，停止自动跳过 | ${describeTrack(failedTrack)}`,
            );
            showNotice(
              `连续 ${failedIds.size} 个本地文件无法播放（${reasonText}），已停止跳过`,
            );
          } else {
            logWarn(
              'Play/recover',
              `本地队列已无可尝试曲目，共 ${failedIds.size} 个无法播放 | ${describeTrack(failedTrack)}`,
            );
            showNotice(
              `队列里 ${failedIds.size} 个本地文件无法播放（${reasonText}）`,
            );
          }
          applyStatus('error');
          return;
        }
        const lastRetry = errorRetryRef.current;
        const inCooldown =
          lastRetry &&
          lastRetry.trackId === failedTrack?.id &&
          Date.now() - lastRetry.at < 15000;
        // 音源限额/风控时直接提示，不做「重解析 + 换源搜索」，否则会叠加请求进一步触发风控
        const riskBlocked = PLAY_RISK_ERROR_RE.test(nativeReason);
        if (
          failedTrack &&
          failedTrack.source === 'plugin' &&
          failedTrack.pluginId &&
          !inCooldown &&
          !riskBlocked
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
                  const reason =
                    error instanceof Error ? error.message : String(error);
                  logWarn(
                    'Play/recover',
                    `候选音源解析失败 | ${describeTrack(candidate)} | ${reason}`,
                  );
                  if (PLAY_RISK_ERROR_RE.test(reason)) {
                    showNotice('音源暂时繁忙，请稍后重试');
                    return;
                  }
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
          showNotice(
            riskBlocked
              ? '音源暂时繁忙，已自动限速，请稍后重试'
              : failureNotice,
          );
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
      if (event.status === 'ended' && prevStatus !== 'ended') {
        handlePlaybackEnded();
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
    syncNativeIndex,
    handlePlaybackEnded,
    playTracks,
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
      if (typeof state.index === 'number') {
        syncNativeIndex(state.index, state.mediaId);
      }
      if (typeof state.position === 'number') {
        applyPosition(state.position);
      }
      if (typeof state.duration === 'number' && state.duration > 0) {
        setDuration(state.duration);
      }
      if (state.status && state.status !== statusRef.current) {
        const prevStatus = statusRef.current;
        applyStatus(state.status);
        if (state.status === 'ended' && prevStatus !== 'ended') {
          handlePlaybackEnded();
        }
      }
      if (Date.now() - lastPositionSaveRef.current >= 5000) {
        persistSession();
      }
    }, 500);
    return () => clearInterval(timer);
  }, [
    status,
    applyPosition,
    applyStatus,
    persistSession,
    syncNativeIndex,
    handlePlaybackEnded,
  ]);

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
