import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  pickSourceCandidates,
  searchEverything,
  type PluginSearchGroup,
  type PluginSearchProvider,
} from '../search/searchAll';
import { loadJSON, saveJSON, STORAGE_KEYS } from '../storage';
import { useSettings } from '../settings/SettingsProvider';
import type { Track } from '../types';
import {
  applyPendingResolution,
  matchPendingTrack,
  pendingResolveError,
} from '../import/pendingMatch';
import { pickPluginFile } from '../../native/bridge';
import { buildSearchKeywords, pickBestLocalMatch } from '../library/enrichment';
import {
  fetchMusicFreeLyrics,
  loadMusicFreePlugin,
  looksLikeMusicFreeSource,
  resolveMusicFreeTrack,
  searchMusicFreePlugin,
} from './musicFreeRuntime';
import { fetchPluginSource } from './pluginSource';
import {
  describeTrack,
  logError,
  logInfo,
  summarizeUrl,
} from '../diagnostics/logger';
import { BUILTIN_YUUNE_SOURCES } from './builtinSources';
import {
  fetchYuuneCollection,
  fetchYuuneLyrics,
  loadYuuneSource,
  looksLikeYuuneSource,
  resolveYuuneTrack,
  searchYuunePlugin,
} from './yuuneRuntime';
import {
  fetchLyricsWithPlugin,
  parsePluginManifestText,
  pluginSupports,
  resolveWithPlugin,
  searchWithPlugin,
  type InstalledPlugin,
  type MusicFreePluginMeta,
  type PluginCapability,
  type PluginEngine,
  type PluginManifest,
} from './pluginRuntime';
import { isRecord } from '../validation';

interface PluginsData {
  installed: InstalledPlugin[];
}

const VALID_CAPABILITIES: readonly PluginCapability[] = [
  'search',
  'resolve',
  'lyrics',
  'collection',
];

interface PluginSearchOptions {
  /**
   * true：只搜手动兜底音源（网易云公开音源）；
   * false / 缺省：只搜自动音源，手动兜底音源不参与，
   * 避免自动匹配、换源搜索、搜索页每首都打到网易云触发风控。
   */
  manualOnly?: boolean;
}

/**
 * 已安装插件记录的运行时校验：缺少 manifest.capabilities 数组、引擎源码缺失等
 * 半残数据直接丢弃，避免搜索页读 manifest.capabilities.includes 时崩溃。
 */
function sanitizeInstalledPlugin(value: unknown): InstalledPlugin | null {
  if (!isRecord(value) || !isRecord(value.manifest)) {
    return null;
  }
  const manifest = value.manifest;
  const id = typeof manifest.id === 'string' ? manifest.id.trim() : '';
  if (!id) {
    return null;
  }
  const rawCapabilities = Array.isArray(manifest.capabilities)
    ? manifest.capabilities
    : [];
  const capabilities = rawCapabilities.filter(
    (item): item is PluginCapability =>
      typeof item === 'string' &&
      (VALID_CAPABILITIES as readonly string[]).includes(item),
  );
  if (capabilities.length === 0) {
    return null;
  }
  const engine: PluginEngine =
    value.engine === 'yuune' || value.engine === 'musicfree'
      ? value.engine
      : 'declarative';
  const yuuneSource =
    typeof value.yuuneSource === 'string' && value.yuuneSource
      ? value.yuuneSource
      : undefined;
  const musicFreeSource =
    typeof value.musicFreeSource === 'string' && value.musicFreeSource
      ? value.musicFreeSource
      : undefined;
  let musicFreeMeta: MusicFreePluginMeta | undefined;
  const rawMeta = value.musicFreeMeta;
  if (
    isRecord(rawMeta) &&
    typeof rawMeta.platform === 'string' &&
    Array.isArray(rawMeta.methods)
  ) {
    const methods: string[] = rawMeta.methods.filter(
      (item): item is string => typeof item === 'string',
    );
    if (methods.length > 0) {
      musicFreeMeta = {
        platform: rawMeta.platform,
        version: typeof rawMeta.version === 'string' ? rawMeta.version : '0.0.1',
        author: typeof rawMeta.author === 'string' ? rawMeta.author : undefined,
        description:
          typeof rawMeta.description === 'string'
            ? rawMeta.description
            : undefined,
        srcUrl: typeof rawMeta.srcUrl === 'string' ? rawMeta.srcUrl : undefined,
        primaryKey: Array.isArray(rawMeta.primaryKey)
          ? rawMeta.primaryKey.filter(
              (item): item is string => typeof item === 'string',
            )
          : [],
        supportedSearchType: Array.isArray(rawMeta.supportedSearchType)
          ? rawMeta.supportedSearchType.filter(
              (item): item is string => typeof item === 'string',
            )
          : [],
        methods,
      };
    }
  }
  if (engine === 'yuune' && !yuuneSource) {
    return null;
  }
  if (engine === 'musicfree' && (!musicFreeSource || !musicFreeMeta)) {
    return null;
  }
  return {
    manifest: {
      id,
      name:
        typeof manifest.name === 'string' && manifest.name.trim()
          ? manifest.name.trim()
          : id,
      version:
        typeof manifest.version === 'string' && manifest.version.trim()
          ? manifest.version.trim()
          : '1.0.0',
      author:
        typeof manifest.author === 'string' && manifest.author.trim()
          ? manifest.author.trim()
          : undefined,
      description:
        typeof manifest.description === 'string' && manifest.description.trim()
          ? manifest.description.trim()
          : undefined,
      capabilities,
    },
    enabled: typeof value.enabled === 'boolean' ? value.enabled : true,
    installedAt:
      typeof value.installedAt === 'number' &&
      Number.isFinite(value.installedAt) &&
      value.installedAt > 0
        ? value.installedAt
        : Date.now(),
    source: typeof value.source === 'string' ? value.source : undefined,
    engine,
    builtin: value.builtin === true,
    manualOnly: value.manualOnly === true,
    yuuneSource,
    musicFreeSource,
    musicFreeMeta,
  };
}

function looksLikeDeclarativeManifest(text: string): boolean {
  try {
    const parsed = JSON.parse(text) as unknown;
    return (
      Boolean(parsed) &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      Array.isArray((parsed as { capabilities?: unknown }).capabilities)
    );
  } catch {
    return false;
  }
}

/** 首次启动或音源升级时，自动同步 App 内置的第一方音源 */
async function syncBuiltinPlugins(
  current: InstalledPlugin[],
): Promise<InstalledPlugin[]> {
  let next = current;
  for (const builtin of BUILTIN_YUUNE_SOURCES) {
    const existing = next.find(
      item => item.manifest.id === builtin.id || item.source === builtin.label,
    );
    if (
      existing &&
      existing.engine === 'yuune' &&
      existing.builtin &&
      existing.manifest.version === builtin.version &&
      existing.yuuneSource === builtin.source &&
      // manualOnly 策略变化（如网易云音源改为手动触发）也要重新同步内置记录
      existing.manualOnly === builtin.manualOnly
    ) {
      continue;
    }
    try {
      const { manifest } = await loadYuuneSource(builtin.source);
      const installed: InstalledPlugin = {
        manifest,
        enabled: existing?.enabled ?? true,
        installedAt: existing?.installedAt ?? Date.now(),
        source: builtin.label,
        engine: 'yuune',
        builtin: true,
        manualOnly: builtin.manualOnly,
        yuuneSource: builtin.source,
      };
      next = existing
        ? next.map(item => (item === existing ? installed : item))
        : [installed, ...next];
    } catch (error) {
      // 沙箱暂时不可用（如测试环境）时不阻塞 App 启动，下次启动会重试
      logError('Plugin/builtin', `内置音源 ${builtin.id}@${builtin.version} 同步失败`, error);
    }
  }
  return next;
}

interface PluginContextValue {
  ready: boolean;
  plugins: InstalledPlugin[];
  installFromText: (text: string, source?: string) => Promise<InstalledPlugin>;
  installFromUrl: (url: string, source?: string) => Promise<InstalledPlugin>;
  installFromFile: () => Promise<InstalledPlugin | null>;
  removePlugin: (id: string) => void;
  setPluginEnabled: (id: string, enabled: boolean) => void;
  searchPlugins: (
    keyword: string,
    page?: number,
    opts?: PluginSearchOptions,
  ) => Promise<PluginSearchGroup[]>;
  /** 合集二级页：拉取合集内的全部曲目（目前由 YSP 音源提供） */
  fetchCollection: (track: Track) => Promise<Track[]>;
  resolveTrack: (track: Track) => Promise<Track>;
  /** 仅完成「匹配到曲目信息」而不解析播放直链，供后台批量匹配快速回填 */
  matchPendingTrackOnly: (track: Track) => Promise<Track>;
  fetchLyrics: (track: Track) => Promise<string>;
  searchLyrics: (track: Track) => Promise<string>;
  findBestMatch: (track: Track) => Promise<Track | null | undefined>;
  cacheRevision: number;
  findSourceCandidates: (
    track: Track,
    keyword?: string,
    page?: number,
  ) => Promise<Track[]>;
  /**
   * 手动兜底搜索：只调用手动音源（如网易云公开音源），
   * 由用户在换源/重新匹配面板显式点击触发，绝不自动调用。
   */
  findManualFallbackCandidates: (
    track: Track,
    keyword?: string,
    page?: number,
  ) => Promise<Track[]>;
  /** 第一个已启用的手动兜底音源名称（用于面板按钮文案），无则 null */
  manualFallbackName: string | null;
  resetPlugins: () => void;
}

const PluginContext = createContext<PluginContextValue | null>(null);

export function PluginProvider({ children }: { children: React.ReactNode }) {
  const {
    settings,
    loaded: settingsLoaded,
  } = useSettings();
  const builtinEnabled = settings.testing.builtinSourcesEnabled;
  const [ready, setReady] = useState(false);
  const [plugins, setPlugins] = useState<InstalledPlugin[]>([]);
  const pluginsRef = useRef<InstalledPlugin[]>([]);
  const lyricsCacheRef = useRef<Map<string, string>>(new Map());
  const localMatchCacheRef = useRef<Map<string, Track | null>>(new Map());
  const [cacheRevision, setCacheRevision] = useState(0);

  const commitPlugins = useCallback((next: InstalledPlugin[]) => {
    pluginsRef.current = next;
    setPlugins(next);
  }, []);

  const clearPluginCaches = useCallback(() => {
    lyricsCacheRef.current.clear();
    localMatchCacheRef.current.clear();
    setCacheRevision(revision => revision + 1);
  }, []);

  useEffect(() => {
    if (!settingsLoaded) {
      return;
    }
    let alive = true;
    (async () => {
      const stored = await loadJSON<Partial<PluginsData>>(
        STORAGE_KEYS.plugins,
        {},
      );
      if (!alive) {
        return;
      }
      const installed = Array.isArray(stored.installed)
        ? stored.installed
            .map(sanitizeInstalledPlugin)
            .filter((item): item is InstalledPlugin => item !== null)
        : [];
      // 新用户默认空壳：只有确认免责声明并开启「测试音源」后才同步内置音源；
      // 关闭开关时移除内置音源，但保留用户自行导入的插件。
      const synced = builtinEnabled
        ? await syncBuiltinPlugins(installed)
        : installed.filter(item => !item.builtin);
      if (!alive) {
        return;
      }
      clearPluginCaches();
      pluginsRef.current = synced;
      setPlugins(synced);
      setReady(true);
    })();
    return () => {
      alive = false;
    };
  }, [settingsLoaded, builtinEnabled, clearPluginCaches]);

  useEffect(() => {
    if (!ready) {
      return;
    }
    saveJSON(STORAGE_KEYS.plugins, { installed: plugins });
  }, [ready, plugins]);

  const installFromText = useCallback(
    async (text: string, source?: string): Promise<InstalledPlugin> => {
      const trimmed = text.trim();
      if (!trimmed) {
        throw new Error('插件内容为空');
      }
      let manifest: PluginManifest;
      let engine: PluginEngine = 'declarative';
      let yuuneSource: string | undefined;
      let musicFreeSource: string | undefined;
      let musicFreeMeta: MusicFreePluginMeta | undefined;

      if (looksLikeDeclarativeManifest(trimmed)) {
        manifest = parsePluginManifestText(trimmed);
      } else if (looksLikeYuuneSource(trimmed)) {
        const loaded = await loadYuuneSource(trimmed);
        manifest = loaded.manifest;
        engine = 'yuune';
        yuuneSource = trimmed;
      } else if (looksLikeMusicFreeSource(trimmed)) {
        const loaded = await loadMusicFreePlugin(trimmed);
        manifest = loaded.manifest;
        engine = 'musicfree';
        musicFreeSource = trimmed;
        musicFreeMeta = loaded.meta;
      } else {
        manifest = parsePluginManifestText(trimmed);
      }

      const current = pluginsRef.current;
      const existing = current.find(item => item.manifest.id === manifest.id);
      let installed: InstalledPlugin;
      let next: InstalledPlugin[];
      if (existing) {
        installed = {
          ...existing,
          manifest,
          source: source ?? existing.source,
          engine,
          builtin: false,
          yuuneSource,
          musicFreeSource,
          musicFreeMeta,
        };
        next = current.map(item =>
          item.manifest.id === manifest.id ? installed : item,
        );
      } else {
        installed = {
          manifest,
          enabled: true,
          installedAt: Date.now(),
          source,
          engine,
          builtin: false,
          yuuneSource,
          musicFreeSource,
          musicFreeMeta,
        };
        next = [...current, installed];
      }
      clearPluginCaches();
      commitPlugins(next);
      return installed;
    },
    [commitPlugins, clearPluginCaches],
  );

  const installFromUrl = useCallback(
    async (url: string, source?: string): Promise<InstalledPlugin> => {
      const fetched = await fetchPluginSource(url);
      return installFromText(fetched.text, source ?? fetched.source);
    },
    [installFromText],
  );

  const installFromFile =
    useCallback(async (): Promise<InstalledPlugin | null> => {
      const file = await pickPluginFile();
      if (!file) {
        return null;
      }
      if (!file.content.trim()) {
        throw new Error('所选文件内容为空');
      }
      if (file.content.length > 1024 * 1024) {
        throw new Error('插件文件过大（最多 1 MB）');
      }
      return installFromText(
        file.content,
        `本地文件 · ${file.name || 'plugin.json'}`,
      );
    }, [installFromText]);

  const removePlugin = useCallback(
    (id: string) => {
      clearPluginCaches();
      commitPlugins(pluginsRef.current.filter(item => item.manifest.id !== id));
    },
    [commitPlugins, clearPluginCaches],
  );

  const setPluginEnabled = useCallback(
    (id: string, enabled: boolean) => {
      clearPluginCaches();
      commitPlugins(
        pluginsRef.current.map(item =>
          item.manifest.id === id ? { ...item, enabled } : item,
        ),
      );
    },
    [commitPlugins, clearPluginCaches],
  );

  const searchPlugins = useCallback(
    async (
      keyword: string,
      page = 1,
      opts?: PluginSearchOptions,
    ): Promise<PluginSearchGroup[]> => {
      const safePage = Math.max(1, Math.round(page));
      const manualOnlyMode = opts?.manualOnly === true;
      const providers: PluginSearchProvider[] = pluginsRef.current
        .filter(item => {
          if (!item.enabled || !pluginSupports(item.manifest, 'search')) {
            return false;
          }
          // 手动兜底音源默认完全排除出自动流程，只响应显式手动请求
          return manualOnlyMode
            ? item.manualOnly === true
            : item.manualOnly !== true;
        })
        .map(item => ({
          pluginId: item.manifest.id,
          pluginName: item.manifest.name,
          search: (query: string, targetPage?: number) => {
            const resolvedPage = targetPage ?? safePage;
            if (item.engine === 'yuune') {
              return searchYuunePlugin(item, query, resolvedPage);
            }
            if (item.engine === 'musicfree') {
              return searchMusicFreePlugin(item, query, resolvedPage);
            }
            // 声明式插件接口没有分页参数，只在第一页返回结果
            if (resolvedPage > 1) {
              return Promise.resolve([]);
            }
            return searchWithPlugin(item.manifest, query);
          },
        }));
      const result = await searchEverything(keyword, null, providers, safePage);
      return result.pluginGroups;
    },
    [],
  );

  const fetchCollection = useCallback(async (track: Track) => {
    const plugin = pluginsRef.current.find(
      item => item.manifest.id === track.pluginId && item.enabled,
    );
    if (!plugin) {
      throw new Error('找不到该合集对应的音源');
    }
    if (plugin.engine === 'yuune') {
      return fetchYuuneCollection(plugin, track);
    }
    throw new Error('当前音源不支持合集浏览');
  }, []);

  /** 解析已选定的音源曲目（B站等 UGC 音源的搜索结果只有曲目信息，需要再解析一次播放地址）。 */
  const resolvePluginTrack = useCallback(async (track: Track): Promise<Track> => {
    if (track.source !== 'plugin') {
      return track;
    }
    if (
      !track.resolved &&
      (/^https?:\/\//i.test(track.uri) || track.uri.startsWith('content://'))
    ) {
      return track;
    }
    const startedAt = Date.now();
    const installed = pluginsRef.current.find(
      item => item.manifest.id === track.pluginId,
    );
    if (!installed) {
      logError('Plugin/resolve', `找不到音源插件 | ${describeTrack(track)}`);
      throw new Error('找不到对应的音源插件');
    }
    if (!installed.enabled) {
      logError('Plugin/resolve', `音源插件已停用 plugin=${installed.manifest.id} | ${describeTrack(track)}`);
      throw new Error('音源插件已停用');
    }
    const engine = installed.engine ?? 'declarative';
    const originalUri = track.originalUri ?? track.uri;
    const baseTrack: Track = track.resolved
      ? { ...track, uri: originalUri }
      : track;
    try {
      let resolved: Track;
      if (engine === 'yuune') {
        resolved = await resolveYuuneTrack(installed, baseTrack);
      } else if (engine === 'musicfree') {
        resolved = await resolveMusicFreeTrack(installed, baseTrack);
      } else {
        resolved = await resolveWithPlugin(installed.manifest, baseTrack);
      }
      if (!resolved.uri) {
        throw new Error('未解析到可播放地址');
      }
      logInfo(
        'Plugin/resolve',
        `完成 engine=${engine} plugin=${installed.manifest.id} 耗时=${Date.now() - startedAt}ms uri=${summarizeUrl(resolved.uri)} headers=${
          resolved.headers ? Object.keys(resolved.headers).join(',') : 'none'
        } | ${describeTrack(track)}`,
      );
      return {
        ...resolved,
        resolved: true,
        resolvedAt: Date.now(),
        originalUri,
      };
    } catch (error) {
      logError(
        'Plugin/resolve',
        `失败 engine=${engine} plugin=${installed.manifest.id} 耗时=${Date.now() - startedAt}ms | ${describeTrack(track)}`,
        error,
      );
      throw error;
    }
  }, []);

  /** 为待匹配曲目找到音源里的曲目信息（不做 playurl 直链解析）。 */
  const findPendingMatch = useCallback(
    async (track: Track): Promise<Track> => {
      // 没有启用任何可搜索的音源时直接说清楚，不要伪装成「这首歌找不到」
      if (
        !pluginsRef.current.some(
          item => item.enabled && pluginSupports(item.manifest, 'search'),
        )
      ) {
        throw pendingResolveError(
          'PENDING_NO_SOURCE',
          '没有可用的音源，可在「关于 APP」开启测试音源或导入插件',
        );
      }
      // 记录本轮搜索是否全部失败：全部失败说明是网络/音源故障，不是这首歌没源
      let failedSearches = 0;
      let okSearches = 0;
      const matched = await matchPendingTrack(
        {
          title: track.title,
          artist: track.artist,
          durationMs: track.duration > 0 ? track.duration : undefined,
        },
        async (keyword, page) => {
          const groups = await searchPlugins(keyword, page);
          if (groups.length > 0 && groups.every(group => group.error)) {
            failedSearches += 1;
          } else {
            okSearches += 1;
          }
          return groups;
        },
      );
      if (!matched) {
        if (failedSearches > 0 && okSearches === 0) {
          throw pendingResolveError(
            'PENDING_SEARCH_FAILED',
            '音源搜索失败，请检查网络后重试',
          );
        }
        throw pendingResolveError('PENDING_NOT_FOUND', '未找到可播放音源');
      }
      return matched;
    },
    [searchPlugins],
  );

  /**
   * 批量匹配只回填搜索命中的曲目信息，不在匹配阶段批量解析播放直链：
   * 几百首歌逐条再请求一次 playurl 既慢又容易触发风控，直链留到真正播放时按需解析。
   */
  const matchPendingTrackOnly = useCallback(
    async (track: Track): Promise<Track> => {
      if (track.source !== 'pending') {
        return track;
      }
      const matched = await findPendingMatch(track);
      const merged = applyPendingResolution(track, matched);
      logInfo(
        'Plugin/match',
        `后台匹配成功（延迟解析直链） | ${describeTrack(track)} -> ${describeTrack(merged)}`,
      );
      return merged;
    },
    [findPendingMatch],
  );

  const resolveTrack = useCallback(async (track: Track): Promise<Track> => {
    if (track.source === 'pending') {
      const matched = await findPendingMatch(track);
      // 搜索结果里的曲目还没有可播放地址（B站要再走一次 playurl 解析），
      // 继续走插件解析拿到直链；只匹配到曲目信息不解析的话会永远报「未找到可播放音源」
      const resolved = await resolvePluginTrack(matched);
      // 搜索命中的封面可能比 playurl 解析结果更完整，先并起来再交给回填
      const enriched = resolved.artworkUri
        ? resolved
        : { ...resolved, artworkUri: matched.artworkUri };
      logInfo(
        'Plugin/resolve',
        `播放时按需匹配成功 | ${describeTrack(track)} -> ${describeTrack(resolved)}`,
      );
      // 沿用待匹配曲目的 id，并保留导入时的歌名/歌手；歌单、收藏、播放队列用同一 id 对齐
      return applyPendingResolution(track, enriched);
    }
    const resolved = await resolvePluginTrack(track);
    // 播放解析不得抹掉曲目已有的原始封面（导入平台 / 本地标签）
    return {
      ...resolved,
      artworkUri: resolved.artworkUri || track.artworkUri,
      originCoverUri: resolved.originCoverUri || track.originCoverUri,
    };
  }, [findPendingMatch, resolvePluginTrack]);

  const findBestMatch = useCallback(
    async (track: Track): Promise<Track | null | undefined> => {
      if (track.source !== 'local') {
        return null;
      }
      const cache = localMatchCacheRef.current;
      if (cache.has(track.id)) {
        return cache.get(track.id) ?? null;
      }
      const keywords = buildSearchKeywords(track);
      if (keywords.length === 0) {
        cache.set(track.id, null);
        return null;
      }
      let sawSuccessfulSearch = false;
      for (const keyword of keywords) {
        const groups = await searchPlugins(keyword);
        if (groups.length === 0) {
          cache.set(track.id, null);
          return null;
        }
        if (groups.some(group => !group.error)) {
          sawSuccessfulSearch = true;
        }
        const candidateTracks = groups
          .filter(group => !group.error)
          .flatMap(group => group.tracks);
        const match = pickBestLocalMatch(track, candidateTracks);
        if (match) {
          cache.set(track.id, match);
          return match;
        }
      }
      if (sawSuccessfulSearch) {
        cache.set(track.id, null);
        return null;
      }
      // 所有音源都请求失败时返回 undefined，不写入缓存，留给下次重试
      return undefined;
    },
    [searchPlugins],
  );

  /** 按插件顺序逐个搜索匹配并取词，一个音源失败或取不到就继续下一个。 */
  const fetchLyricsCore = useCallback(
    async (track: Track, ignoreCache: boolean): Promise<string> => {
      const cache = lyricsCacheRef.current;
      if (!ignoreCache) {
        const cached = cache.get(track.id);
        if (cached !== undefined) {
          return cached;
        }
      } else {
        cache.delete(track.id);
        localMatchCacheRef.current.delete(track.id);
      }

      const keywords = buildSearchKeywords(track);
      const lyricPlugins = pluginsRef.current
        .filter(
          item =>
            item.enabled &&
            pluginSupports(item.manifest, 'lyrics') &&
            // 手动兜底音源不参与自动取词，只服务它自己音源出的歌（用户手动选过的）
            (item.manualOnly !== true ||
              (track.source === 'plugin' &&
                track.pluginId === item.manifest.id)),
        )
        .sort((a, b) => {
          const aScore =
            track.source === 'plugin' && a.manifest.id === track.pluginId
              ? 0
              : 1;
          const bScore =
            track.source === 'plugin' && b.manifest.id === track.pluginId
              ? 0
              : 1;
          return aScore - bScore;
        });

      const requestLyrics = async (
        plugin: InstalledPlugin,
        target: Track,
      ): Promise<string> => {
        try {
          const lrc =
            plugin.engine === 'yuune'
              ? await fetchYuuneLyrics(plugin, target)
              : plugin.engine === 'musicfree'
                ? await fetchMusicFreeLyrics(plugin, target)
                : await fetchLyricsWithPlugin(plugin.manifest, target);
          return lrc.trim();
        } catch {
          return '';
        }
      };

      for (const plugin of lyricPlugins) {
        const isOwnPlugin =
          track.source === 'plugin' && track.pluginId === plugin.manifest.id;

        if (isOwnPlugin) {
          const direct = await requestLyrics(plugin, track);
          if (direct) {
            cache.set(track.id, direct);
            return direct;
          }
        }

        if (keywords.length > 0 && pluginSupports(plugin.manifest, 'search')) {
          for (const keyword of keywords) {
            try {
              const found =
                plugin.engine === 'yuune'
                  ? await searchYuunePlugin(plugin, keyword)
                  : plugin.engine === 'musicfree'
                    ? await searchMusicFreePlugin(plugin, keyword)
                    : await searchWithPlugin(plugin.manifest, keyword);
              if (found.length === 0) {
                continue;
              }
              const match = pickBestLocalMatch(track, found);
              if (!match) {
                continue;
              }
              const target: Track = {
                ...match,
                pluginId: match.pluginId ?? plugin.manifest.id,
              };
              const lrc = await requestLyrics(plugin, target);
              if (lrc) {
                cache.set(track.id, lrc);
                if (track.source === 'local') {
                  localMatchCacheRef.current.set(track.id, target);
                }
                return lrc;
              }
            } catch {
              // 当前关键词或音源失败，继续尝试下一个
            }
          }
        }

        if (!isOwnPlugin && !pluginSupports(plugin.manifest, 'search')) {
          const direct = await requestLyrics(plugin, track);
          if (direct) {
            cache.set(track.id, direct);
            return direct;
          }
        }
      }

      cache.set(track.id, '');
      return '';
    },
    [],
  );

  const fetchLyrics = useCallback(
    (track: Track): Promise<string> => fetchLyricsCore(track, false),
    [fetchLyricsCore],
  );

  const searchLyrics = useCallback(
    (track: Track): Promise<string> => fetchLyricsCore(track, true),
    [fetchLyricsCore],
  );

  const findSourceCandidates = useCallback(
    async (track: Track, keyword?: string, page = 1): Promise<Track[]> => {
      // 手动重新匹配时允许用户改关键词：导入歌名带版本词 / 音译名时默认词常搜不到
      const query = (
        keyword ?? `${track.title} ${
          track.artist === '未知歌手' ? '' : track.artist
        }`.trim()
      ).trim();
      if (!query) {
        return [];
      }
      const groups = await searchPlugins(query, Math.max(1, Math.round(page)));
      return pickSourceCandidates(groups, track).filter(
        item => item.id !== track.id,
      );
    },
    [searchPlugins],
  );

  /**
   * 手动兜底：只搜索手动音源（网易云公开音源），由用户显式点击触发。
   * 每次触发至多一轮搜索请求，不做任何自动重试 / 连续调用，降低风控风险。
   */
  const findManualFallbackCandidates = useCallback(
    async (
      track: Track,
      keyword?: string,
      page = 1,
    ): Promise<Track[]> => {
      const query = (
        keyword ?? `${track.title} ${
          track.artist === '未知歌手' ? '' : track.artist
        }`.trim()
      ).trim();
      if (!query) {
        return [];
      }
      const groups = await searchPlugins(
        query,
        Math.max(1, Math.round(page)),
        { manualOnly: true },
      );
      return pickSourceCandidates(groups, track).filter(
        item => item.id !== track.id,
      );
    },
    [searchPlugins],
  );

  const manualFallbackName = useMemo(() => {
    const found = plugins.find(
      item => item.enabled && item.manualOnly === true,
    );
    return found ? found.manifest.name : null;
  }, [plugins]);

  const resetPlugins = useCallback(() => {
    clearPluginCaches();
    commitPlugins([]);
  }, [commitPlugins, clearPluginCaches]);

  const value = useMemo<PluginContextValue>(
    () => ({
      ready,
      plugins,
      installFromText,
      installFromUrl,
      installFromFile,
      removePlugin,
      setPluginEnabled,
      searchPlugins,
      fetchCollection,
      resolveTrack,
      matchPendingTrackOnly,
      fetchLyrics,
      searchLyrics,
      findBestMatch,
      cacheRevision,
      findSourceCandidates,
      findManualFallbackCandidates,
      manualFallbackName,
      resetPlugins,
    }),
    [
      ready,
      plugins,
      installFromText,
      installFromUrl,
      installFromFile,
      removePlugin,
      setPluginEnabled,
      searchPlugins,
      fetchCollection,
      resolveTrack,
      matchPendingTrackOnly,
      fetchLyrics,
      searchLyrics,
      findBestMatch,
      cacheRevision,
      findSourceCandidates,
      findManualFallbackCandidates,
      manualFallbackName,
      resetPlugins,
    ],
  );

  return (
    <PluginContext.Provider value={value}>{children}</PluginContext.Provider>
  );
}

export function usePlugins(): PluginContextValue {
  const context = useContext(PluginContext);
  if (!context) {
    throw new Error('usePlugins 必须在 PluginProvider 内使用');
  }
  return context;
}
