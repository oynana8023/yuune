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
import { usePlugins } from '../plugins/PluginProvider';
import {
  runBatchMatch,
  type BatchMatchProgress,
  type BatchMatchResult,
} from '../import/batchMatch';
import { pendingErrorCode } from '../import/pendingMatch';
import {
  applyEnrichment,
  buildEnrichmentPatch,
  createAttemptPatch,
  normalizeLocalMetadata,
  sanitizeEnrichmentCache,
  shouldAttemptEnrichment,
  type LocalEnrichment,
} from './enrichment';
import {
  checkAudioPermission,
  requestAudioPermission,
  requestNotificationPermission,
  scanAudio,
  startMatchKeepAlive,
  updateMatchKeepAlive,
  stopMatchKeepAlive,
  type NativeAudioFile,
} from '../../native/bridge';
import { clearStoredData, loadJSON, saveJSON, STORAGE_KEYS } from '../storage';
import { MAX_HISTORY, buildRecap, type RecapSummary } from '../stats/recap';
import {
  sanitizePlayEvents,
  sanitizePlaylists,
  sanitizeTrackList,
} from '../validation';
import type { PlayEvent, Playlist, Track } from '../types';

interface LibraryData {
  favorites: Track[];
  playlists: Playlist[];
}

/** 正在后台执行的歌单一键匹配任务（离开页面 / 熄屏后仍继续） */
export interface LiveMatchJob {
  playlistId: string;
  playlistName: string;
  progress: BatchMatchProgress;
}

export interface MatchResultSummary {
  playlistId: string;
  playlistName: string;
  result: BatchMatchResult;
  finishedAt: number;
}

interface StatsData {
  history: PlayEvent[];
  recentTracks: Track[];
}

const MAX_RECENT_TRACKS = 50;
const MAX_BACKGROUND_LYRICS = 12;
const ENRICH_CONCURRENCY = 2;

function toTrack(file: NativeAudioFile): Track {
  return normalizeLocalMetadata({
    id: `local:${file.id}`,
    source: 'local',
    title: file.title || '未知歌曲',
    artist: file.artist || '未知歌手',
    album: file.album || '未知专辑',
    duration: file.duration > 0 ? file.duration : 0,
    uri: file.uri,
    artworkUri: file.albumArtUri,
    fileName: file.fileName,
    dateAdded: file.dateAdded,
    trackNumber: file.trackNumber,
  });
}

interface LibraryContextValue {
  ready: boolean;
  tracks: Track[];
  scanning: boolean;
  permissionGranted: boolean | null;
  favorites: Track[];
  playlists: Playlist[];
  history: PlayEvent[];
  recentTracks: Track[];
  recap: RecapSummary;
  enriching: boolean;
  enrichedCount: number;
  refreshLibrary: (askPermission?: boolean) => Promise<boolean>;
  searchLocal: (keyword: string) => Track[];
  isFavorite: (trackId: string) => boolean;
  toggleFavorite: (track: Track) => void;
  createPlaylist: (name: string) => Playlist | null;
  /** 一次性创建含整批曲目的歌单，避免导入大歌单时逐首 setState */
  createPlaylistWithTracks: (
    name: string,
    tracks: Track[],
    artworkUri?: string,
  ) => Playlist | null;
  renamePlaylist: (playlistId: string, name: string) => void;
  deletePlaylist: (playlistId: string) => void;
  addToPlaylist: (playlistId: string, track: Track) => void;
  removeFromPlaylist: (playlistId: string, trackId: string) => void;
  /** 播放时匹配的音源回填到歌单里的待匹配曲目，下次播放无需重搜 */
  resolvePendingTrack: (pendingId: string, resolved: Track) => void;
  /** 待匹配曲目自动匹配失败后打上标记，列表里显示「未找到音源」而不是「待匹配」 */
  markPendingFailed: (pendingId: string) => void;
  /** 后台匹配任务：离开歌单页 / 切到别的 App / 熄屏都不会中断 */
  matchJob: LiveMatchJob | null;
  /** 最近一次匹配结果，供歌单页展示汇总弹层 */
  matchResult: MatchResultSummary | null;
  /** 启动歌单一键匹配（全局任务，只允许同时跑一个） */
  startBatchMatch: (playlistId: string) => Promise<void>;
  /** 取消正在进行的后台匹配（当前曲目处理完后停止） */
  cancelBatchMatch: () => void;
  /** 关闭匹配结果汇总 */
  clearMatchResult: () => void;
  /** 一键清除歌单里所有未匹配曲目，返回清除数量 */
  removeUnmatchedTracks: (playlistId: string) => number;
  recordPlay: (track: Track) => number;
  recordListenTime: (playedAt: number, deltaMs: number) => void;
  resetUserData: () => Promise<void>;
}

const LibraryContext = createContext<LibraryContextValue | null>(null);

export function LibraryProvider({ children }: { children: React.ReactNode }) {
  const {
    ready: pluginsReady,
    plugins,
    findBestMatch,
    fetchLyrics,
    matchPendingTrackOnly,
  } = usePlugins();
  const [ready, setReady] = useState(false);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [scanning, setScanning] = useState(false);
  const [permissionGranted, setPermissionGranted] = useState<boolean | null>(
    null,
  );
  const [favorites, setFavorites] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [history, setHistory] = useState<PlayEvent[]>([]);
  const [recentTracks, setRecentTracks] = useState<Track[]>([]);
  const [enriching, setEnriching] = useState(false);
  const [enrichedCount, setEnrichedCount] = useState(0);
  const [scanVersion, setScanVersion] = useState(0);
  const [matchJob, setMatchJob] = useState<LiveMatchJob | null>(null);
  const [matchResult, setMatchResult] = useState<MatchResultSummary | null>(
    null,
  );
  const enrichmentRef = useRef<Record<string, LocalEnrichment>>({});
  const tracksRef = useRef<Track[]>([]);
  const enrichTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const enrichRunRef = useRef(0);
  const permissionRef = useRef<boolean | null>(null);
  const playlistsRef = useRef<Playlist[]>([]);
  const matchPendingRef = useRef(matchPendingTrackOnly);
  const matchJobRef = useRef<LiveMatchJob | null>(null);
  const matchAbortRef = useRef(false);
  const matchRunIdRef = useRef(0);
  const libraryPersistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const favoritesRef = useRef<Track[]>([]);
  playlistsRef.current = playlists;
  matchPendingRef.current = matchPendingTrackOnly;
  favoritesRef.current = favorites;

  useEffect(() => {
    let alive = true;
    (async () => {
      const [library, stats, cachedEnrichment] = await Promise.all([
        loadJSON<Partial<LibraryData>>(STORAGE_KEYS.library, {}),
        loadJSON<Partial<StatsData>>(STORAGE_KEYS.stats, {}),
        loadJSON<unknown>(STORAGE_KEYS.metadata, {}),
      ]);
      if (!alive) {
        return;
      }
      const cache = sanitizeEnrichmentCache(cachedEnrichment);
      enrichmentRef.current = cache;
      const enrichTrack = (track: Track) =>
        applyEnrichment(track, cache[track.id]);
      const libraryRecord = (library ?? {}) as Partial<LibraryData>;
      const statsRecord = (stats ?? {}) as Partial<StatsData>;
      setFavorites(
        sanitizeTrackList(libraryRecord.favorites).map(enrichTrack),
      );
      // 歌单里的坏曲目必须剔除：保留坏条目会让列表 key / 时长读取在渲染时崩溃
      setPlaylists(
        sanitizePlaylists(libraryRecord.playlists).map(playlist => ({
          ...playlist,
          tracks: playlist.tracks.map(enrichTrack),
        })),
      );
      setHistory(sanitizePlayEvents(statsRecord.history));
      setRecentTracks(
        sanitizeTrackList(statsRecord.recentTracks).map(enrichTrack),
      );
      setReady(true);
    })();
    return () => {
      alive = false;
    };
  }, []);

  // 歌单 / 收藏可能有几百首，批量匹配时每首更新都同步写一遍大 JSON 会明显拖慢匹配：
  // 这里做 400ms 防抖，并在卸载前落盘一次，避免最后一次修改丢失
  useEffect(() => {
    if (!ready) {
      return;
    }
    if (libraryPersistTimerRef.current) {
      return;
    }
    libraryPersistTimerRef.current = setTimeout(() => {
      libraryPersistTimerRef.current = null;
      saveJSON(STORAGE_KEYS.library, {
        favorites: favoritesRef.current,
        playlists: playlistsRef.current,
      });
    }, 400);
  }, [ready, favorites, playlists]);

  useEffect(() => {
    return () => {
      if (libraryPersistTimerRef.current) {
        clearTimeout(libraryPersistTimerRef.current);
        libraryPersistTimerRef.current = null;
        saveJSON(STORAGE_KEYS.library, {
          favorites: favoritesRef.current,
          playlists: playlistsRef.current,
        });
      }
    };
  }, []);

  useEffect(() => {
    if (!ready) {
      return;
    }
    saveJSON(STORAGE_KEYS.stats, { history, recentTracks });
  }, [ready, history, recentTracks]);

  const refreshLibrary = useCallback(
    async (askPermission = false): Promise<boolean> => {
      setScanning(true);
      try {
        let granted = await checkAudioPermission();
        if (!granted && askPermission) {
          granted = await requestAudioPermission();
        }
        permissionRef.current = granted;
        setPermissionGranted(granted);
        if (!granted) {
          return false;
        }
        if (askPermission) {
          void requestNotificationPermission();
        }
        const files = await scanAudio();
        const mapped = files
          .map(toTrack)
          .map(track => applyEnrichment(track, enrichmentRef.current[track.id]))
          .sort((a, b) => (b.dateAdded ?? 0) - (a.dateAdded ?? 0));
        if (mapped.length > 0) {
          const ids = new Set(mapped.map(track => track.id));
          const pruned: Record<string, LocalEnrichment> = {};
          for (const [key, value] of Object.entries(enrichmentRef.current)) {
            if (ids.has(key)) {
              pruned[key] = value;
            }
          }
          enrichmentRef.current = pruned;
        }
        tracksRef.current = mapped;
        setTracks(mapped);
        setScanVersion(version => version + 1);
        return true;
      } finally {
        setScanning(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (ready) {
      void refreshLibrary(false);
    }
  }, [ready, refreshLibrary]);

  // 从系统设置返回时若刚授予音频权限，自动重新扫描
  useEffect(() => {
    if (!ready) {
      return;
    }
    let lastState = AppState.currentState;
    const subscription = AppState.addEventListener('change', nextState => {
      const returning = lastState !== 'active' && nextState === 'active';
      lastState = nextState;
      if (returning && permissionRef.current !== true) {
        void refreshLibrary(false);
      }
    });
    return () => subscription.remove();
  }, [ready, refreshLibrary]);

  const schedulePersistEnrichment = useCallback(() => {
    if (enrichTimerRef.current) {
      return;
    }
    enrichTimerRef.current = setTimeout(() => {
      enrichTimerRef.current = null;
      void saveJSON(STORAGE_KEYS.metadata, enrichmentRef.current);
    }, 800);
  }, []);

  useEffect(() => {
    return () => {
      if (enrichTimerRef.current) {
        clearTimeout(enrichTimerRef.current);
        enrichTimerRef.current = null;
      }
    };
  }, []);

  const applyTrackUpdate = useCallback((updated: Track) => {
    const has = (list: Track[]) => list.some(track => track.id === updated.id);
    const merge = (track: Track) =>
      track.id === updated.id
        ? {
            ...track,
            ...updated,
            artworkUri: updated.artworkUri || track.artworkUri,
            originCoverUri: updated.originCoverUri || track.originCoverUri,
          }
        : track;
    const mergeList = (list: Track[]) => (has(list) ? list.map(merge) : list);
    tracksRef.current = mergeList(tracksRef.current);
    setTracks(prev => mergeList(prev));
    setFavorites(prev => mergeList(prev));
    setRecentTracks(prev => mergeList(prev));
    // 只重建包含该曲目的歌单，其它歌单保持引用不变：
    // 减少后台逐首匹配时的对象复制，也让封面缓存与其它歌单卡片免于重渲染
    setPlaylists(prev =>
      prev.map(playlist =>
        has(playlist.tracks)
          ? { ...playlist, tracks: playlist.tracks.map(merge) }
          : playlist,
      ),
    );
  }, []);

  const searchSignature = useMemo(
    () =>
      plugins
        .filter(
          item => item.enabled && item.manifest.capabilities.includes('search'),
        )
        .map(item => item.manifest.id)
        .sort()
        .join(','),
    [plugins],
  );

  useEffect(() => {
    if (!ready || !pluginsReady || !searchSignature) {
      setEnriching(false);
      return;
    }
    const candidates = tracksRef.current.filter(track =>
      shouldAttemptEnrichment(
        track,
        enrichmentRef.current[track.id],
        searchSignature,
      ),
    );
    if (candidates.length === 0) {
      setEnriching(false);
      return;
    }
    const runId = enrichRunRef.current + 1;
    enrichRunRef.current = runId;
    let cancelled = false;
    let aborted = false;
    let nextIndex = 0;
    let lyricBudget = MAX_BACKGROUND_LYRICS;
    let enriched = 0;
    setEnriching(true);
    setEnrichedCount(0);

    const worker = async () => {
      while (!cancelled && !aborted && enrichRunRef.current === runId) {
        const track = candidates[nextIndex];
        nextIndex += 1;
        if (!track) {
          return;
        }
        try {
          const candidate = await findBestMatch(track);
          if (cancelled || enrichRunRef.current !== runId) {
            return;
          }
          if (candidate === undefined) {
            // 所有音源都请求失败，停止本轮且不标记已尝试，避免网络恢复前误判为无匹配
            aborted = true;
            return;
          }
          if (aborted) {
            return;
          }
          let patch: LocalEnrichment;
          let updated = track;
          let changed = false;
          if (candidate) {
            patch = buildEnrichmentPatch(track, candidate, searchSignature);
            updated = applyEnrichment(track, patch);
            changed =
              updated.title !== track.title ||
              updated.artist !== track.artist ||
              updated.album !== track.album ||
              updated.artworkUri !== track.artworkUri;
            if (changed) {
              enriched += 1;
              setEnrichedCount(enriched);
            }
            if (lyricBudget > 0) {
              lyricBudget -= 1;
              void fetchLyrics(updated).catch(() => undefined);
            }
          } else {
            patch = createAttemptPatch(
              searchSignature,
              enrichmentRef.current[track.id],
            );
          }
          enrichmentRef.current = {
            ...enrichmentRef.current,
            [track.id]: patch,
          };
          if (changed) {
            applyTrackUpdate(updated);
          }
          schedulePersistEnrichment();
        } catch {
          aborted = true;
          return;
        }
      }
    };

    void Promise.all(
      Array.from(
        { length: Math.min(ENRICH_CONCURRENCY, candidates.length) },
        () => worker(),
      ),
    ).then(() => {
      if (!cancelled && enrichRunRef.current === runId) {
        setEnriching(false);
        schedulePersistEnrichment();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    ready,
    pluginsReady,
    searchSignature,
    scanVersion,
    findBestMatch,
    fetchLyrics,
    applyTrackUpdate,
    schedulePersistEnrichment,
  ]);

  const searchLocal = useCallback(
    (keyword: string): Track[] => {
      const query = keyword.trim().toLowerCase();
      if (!query) {
        return [];
      }
      return tracks.filter(
        track =>
          track.title.toLowerCase().includes(query) ||
          track.artist.toLowerCase().includes(query) ||
          track.album.toLowerCase().includes(query),
      );
    },
    [tracks],
  );

  const isFavorite = useCallback(
    (trackId: string) => favorites.some(track => track.id === trackId),
    [favorites],
  );

  const toggleFavorite = useCallback((track: Track) => {
    setFavorites(prev =>
      prev.some(item => item.id === track.id)
        ? prev.filter(item => item.id !== track.id)
        : [track, ...prev],
    );
  }, []);

  const createPlaylistWithTracks = useCallback(
    (
      name: string,
      initialTracks: Track[],
      artworkUri?: string,
    ): Playlist | null => {
      const trimmed = name.trim();
      if (!trimmed) {
        return null;
      }
      const now = Date.now();
      const playlist: Playlist = {
        id: `playlist-${now}-${Math.floor(Math.random() * 1000)}`,
        name: trimmed,
        ...(artworkUri ? { artworkUri } : {}),
        tracks: initialTracks,
        createdAt: now,
        updatedAt: now,
      };
      setPlaylists(prev => [...prev, playlist]);
      return playlist;
    },
    [],
  );

  const createPlaylist = useCallback(
    (name: string): Playlist | null => createPlaylistWithTracks(name, []),
    [createPlaylistWithTracks],
  );

  const resolvePendingTrack = useCallback(
    (pendingId: string, resolved: Track) => {
      setPlaylists(prev =>
        prev.map(item =>
          item.tracks.some(track => track.id === pendingId)
            ? {
                ...item,
                tracks: item.tracks.map(track =>
                  track.id === pendingId
                    ? {
                        ...track,
                        ...resolved,
                        artworkUri: resolved.artworkUri || track.artworkUri,
                        originCoverUri:
                          resolved.originCoverUri || track.originCoverUri,
                      }
                    : track,
                ),
                updatedAt: Date.now(),
              }
            : item,
        ),
      );
      // 收藏夹里的同一首待匹配曲目一并回填，避免每次播放都重新匹配
      setFavorites(prev =>
        prev.some(track => track.id === pendingId)
          ? prev.map(track => (track.id === pendingId ? resolved : track))
          : prev,
      );
    },
    [],
  );

  const markPendingFailed = useCallback((pendingId: string) => {
    const mark = (track: Track): Track =>
      track.id === pendingId && track.source === 'pending'
        ? { ...track, matchFailedAt: Date.now() }
        : track;
    setPlaylists(prev =>
      prev.map(item =>
        item.tracks.some(track => track.id === pendingId)
          ? {
              ...item,
              tracks: item.tracks.map(mark),
              updatedAt: Date.now(),
            }
          : item,
      ),
    );
    setFavorites(prev =>
      prev.some(track => track.id === pendingId) ? prev.map(mark) : prev,
    );
  }, []);

  const startBatchMatch = useCallback(
    async (playlistId: string) => {
      if (matchJobRef.current) {
        return;
      }
      const playlist = playlistsRef.current.find(item => item.id === playlistId);
      if (!playlist) {
        return;
      }
      const pending = playlist.tracks.filter(track => track.source === 'pending');
      if (pending.length === 0) {
        return;
      }
      const runId = matchRunIdRef.current + 1;
      matchRunIdRef.current = runId;
      matchAbortRef.current = false;
      const initial: BatchMatchProgress = {
        done: 0,
        total: pending.length,
        matched: 0,
        failed: 0,
        currentTitle: '',
      };
      const job: LiveMatchJob = {
        playlistId,
        playlistName: playlist.name,
        progress: initial,
      };
      matchJobRef.current = job;
      setMatchJob(job);
      setMatchResult(null);
      // 后台长任务用前台服务保活：没有通知权限也能继续跑，授权了则能看到进度
      void requestNotificationPermission();
      if (typeof startMatchKeepAlive === 'function') {
        void startMatchKeepAlive(
          '予音 · 正在匹配歌曲',
          `正在后台匹配「${playlist.name}」0/${pending.length}`,
        );
      }
      const result = await runBatchMatch(
        pending,
        async track => {
          try {
            const resolved = await matchPendingRef.current(track);
            resolvePendingTrack(track.id, resolved);
            return resolved;
          } catch (error) {
            // 音源整体请求失败时不误判为「这首歌没源」，立即停止本轮
            if (pendingErrorCode(error) === 'PENDING_SEARCH_FAILED') {
              return undefined;
            }
            markPendingFailed(track.id);
            return null;
          }
        },
        {
          onProgress: next => {
            if (matchRunIdRef.current !== runId) {
              return;
            }
            const updated: LiveMatchJob = { ...job, progress: next };
            matchJobRef.current = updated;
            setMatchJob(updated);
            if (typeof updateMatchKeepAlive === 'function') {
              void updateMatchKeepAlive(
                `「${playlist.name}」${next.done}/${next.total} · 成功 ${next.matched} · 无源 ${next.failed}`,
              );
            }
          },
          shouldAbort: () =>
            matchAbortRef.current || matchRunIdRef.current !== runId,
        },
      );
      if (matchRunIdRef.current !== runId) {
        return;
      }
      matchJobRef.current = null;
      setMatchJob(null);
      if (playlistsRef.current.some(item => item.id === playlistId)) {
        setMatchResult({
          playlistId,
          playlistName: playlist.name,
          result,
          finishedAt: Date.now(),
        });
      }
      if (typeof stopMatchKeepAlive === 'function') {
        void stopMatchKeepAlive();
      }
    },
    [markPendingFailed, resolvePendingTrack],
  );

  const cancelBatchMatch = useCallback(() => {
    matchAbortRef.current = true;
  }, []);

  const clearMatchResult = useCallback(() => {
    setMatchResult(null);
  }, []);

  const removeUnmatchedTracks = useCallback((playlistId: string): number => {
    const playlist = playlistsRef.current.find(item => item.id === playlistId);
    if (!playlist) {
      return 0;
    }
    const removed = playlist.tracks.filter(
      track => track.source === 'pending',
    ).length;
    if (removed === 0) {
      return 0;
    }
    setPlaylists(prev =>
      prev.map(item =>
        item.id === playlistId
          ? {
              ...item,
              tracks: item.tracks.filter(
                track => track.source !== 'pending',
              ),
              updatedAt: Date.now(),
            }
          : item,
      ),
    );
    return removed;
  }, []);

  const renamePlaylist = useCallback((playlistId: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) {
      return;
    }
    setPlaylists(prev =>
      prev.map(item =>
        item.id === playlistId
          ? { ...item, name: trimmed, updatedAt: Date.now() }
          : item,
      ),
    );
  }, []);

  const deletePlaylist = useCallback((playlistId: string) => {
    if (matchJobRef.current?.playlistId === playlistId) {
      matchAbortRef.current = true;
      matchRunIdRef.current += 1;
      matchJobRef.current = null;
      setMatchJob(null);
      if (typeof stopMatchKeepAlive === 'function') {
        void stopMatchKeepAlive();
      }
    }
    setPlaylists(prev => prev.filter(item => item.id !== playlistId));
  }, []);

  const addToPlaylist = useCallback((playlistId: string, track: Track) => {
    setPlaylists(prev =>
      prev.map(item => {
        if (item.id !== playlistId) {
          return item;
        }
        if (item.tracks.some(existing => existing.id === track.id)) {
          return item;
        }
        return {
          ...item,
          tracks: [...item.tracks, track],
          updatedAt: Date.now(),
        };
      }),
    );
  }, []);

  const removeFromPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      setPlaylists(prev =>
        prev.map(item =>
          item.id === playlistId
            ? {
                ...item,
                tracks: item.tracks.filter(track => track.id !== trackId),
                updatedAt: Date.now(),
              }
            : item,
        ),
      );
    },
    [],
  );

  const recordPlay = useCallback((track: Track): number => {
    const playedAt = Date.now();
    const event: PlayEvent = {
      trackId: track.id,
      title: track.title,
      artist: track.artist,
      album: track.album,
      playedAt,
      durationMs: track.duration > 0 ? track.duration : 0,
      listenedMs: 0,
    };
    setHistory(prev => [event, ...prev].slice(0, MAX_HISTORY));
    setRecentTracks(prev =>
      [track, ...prev.filter(item => item.id !== track.id)].slice(
        0,
        MAX_RECENT_TRACKS,
      ),
    );
    return playedAt;
  }, []);

  const recordListenTime = useCallback((playedAt: number, deltaMs: number) => {
    if (!Number.isFinite(deltaMs) || deltaMs <= 0) {
      return;
    }
    const rounded = Math.round(deltaMs);
    setHistory(prev =>
      prev.map(event =>
        event.playedAt === playedAt
          ? { ...event, listenedMs: (event.listenedMs ?? 0) + rounded }
          : event,
      ),
    );
  }, []);

  const resetUserData = useCallback(async () => {
    await clearStoredData();
    matchRunIdRef.current += 1;
    matchAbortRef.current = true;
    matchJobRef.current = null;
    setMatchJob(null);
    setMatchResult(null);
    if (typeof stopMatchKeepAlive === 'function') {
      void stopMatchKeepAlive();
    }
    enrichRunRef.current += 1;
    setScanVersion(version => version + 1);
    enrichmentRef.current = {};
    if (enrichTimerRef.current) {
      clearTimeout(enrichTimerRef.current);
      enrichTimerRef.current = null;
    }
    setEnriching(false);
    setEnrichedCount(0);
    setFavorites([]);
    setPlaylists([]);
    setHistory([]);
    setRecentTracks([]);
  }, []);

  const recap = useMemo(() => buildRecap(history), [history]);

  const value = useMemo<LibraryContextValue>(
    () => ({
      ready,
      tracks,
      scanning,
      permissionGranted,
      favorites,
      playlists,
      history,
      recentTracks,
      recap,
      enriching,
      enrichedCount,
      refreshLibrary,
      searchLocal,
      isFavorite,
      toggleFavorite,
      createPlaylist,
      createPlaylistWithTracks,
      renamePlaylist,
      deletePlaylist,
      addToPlaylist,
      removeFromPlaylist,
      resolvePendingTrack,
      markPendingFailed,
      matchJob,
      matchResult,
      startBatchMatch,
      cancelBatchMatch,
      clearMatchResult,
      removeUnmatchedTracks,
      recordPlay,
      recordListenTime,
      resetUserData,
    }),
    [
      ready,
      tracks,
      scanning,
      permissionGranted,
      favorites,
      playlists,
      history,
      recentTracks,
      recap,
      enriching,
      enrichedCount,
      refreshLibrary,
      searchLocal,
      isFavorite,
      toggleFavorite,
      createPlaylist,
      createPlaylistWithTracks,
      renamePlaylist,
      deletePlaylist,
      addToPlaylist,
      removeFromPlaylist,
      resolvePendingTrack,
      markPendingFailed,
      matchJob,
      matchResult,
      startBatchMatch,
      cancelBatchMatch,
      clearMatchResult,
      removeUnmatchedTracks,
      recordPlay,
      recordListenTime,
      resetUserData,
    ],
  );

  return (
    <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>
  );
}

export function useLibrary(): LibraryContextValue {
  const context = useContext(LibraryContext);
  if (!context) {
    throw new Error('useLibrary 必须在 LibraryProvider 内使用');
  }
  return context;
}
