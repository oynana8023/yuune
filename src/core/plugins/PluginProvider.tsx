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
import type { Track } from '../types';
import { pickPluginFile } from '../../native/bridge';
import {
  fetchMusicFreeLyrics,
  loadMusicFreePlugin,
  looksLikeMusicFreeSource,
  resolveMusicFreeTrack,
  searchMusicFreePlugin,
} from './musicFreeRuntime';
import { fetchPluginSource } from './pluginSource';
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

interface PluginsData {
  installed: InstalledPlugin[];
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

interface PluginContextValue {
  ready: boolean;
  plugins: InstalledPlugin[];
  installFromText: (text: string, source?: string) => Promise<InstalledPlugin>;
  installFromUrl: (url: string) => Promise<InstalledPlugin>;
  installFromFile: () => Promise<InstalledPlugin | null>;
  removePlugin: (id: string) => void;
  setPluginEnabled: (id: string, enabled: boolean) => void;
  searchPlugins: (keyword: string) => Promise<PluginSearchGroup[]>;
  resolveTrack: (track: Track) => Promise<Track>;
  fetchLyrics: (track: Track) => Promise<string>;
  findSourceCandidates: (track: Track) => Promise<Track[]>;
  getCapabilityPlugins: (capability: PluginCapability) => InstalledPlugin[];
  resetPlugins: () => void;
}

const PluginContext = createContext<PluginContextValue | null>(null);

export function PluginProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [plugins, setPlugins] = useState<InstalledPlugin[]>([]);
  const pluginsRef = useRef<InstalledPlugin[]>([]);
  const lyricsCacheRef = useRef<Map<string, string>>(new Map());

  const commitPlugins = useCallback((next: InstalledPlugin[]) => {
    pluginsRef.current = next;
    setPlugins(next);
  }, []);

  useEffect(() => {
    let alive = true;
    loadJSON<Partial<PluginsData>>(STORAGE_KEYS.plugins, {}).then(stored => {
      if (!alive) {
        return;
      }
      const installed = Array.isArray(stored.installed)
        ? stored.installed.filter(
            item =>
              Boolean(item) &&
              Boolean(item.manifest) &&
              typeof item.manifest.id === 'string' &&
              typeof item.enabled === 'boolean',
          )
        : [];
      pluginsRef.current = installed;
      setPlugins(installed);
      setReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);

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
      let musicFreeSource: string | undefined;
      let musicFreeMeta: MusicFreePluginMeta | undefined;

      if (looksLikeDeclarativeManifest(trimmed)) {
        manifest = parsePluginManifestText(trimmed);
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
          musicFreeSource,
          musicFreeMeta,
        };
        next = [...current, installed];
      }
      lyricsCacheRef.current.clear();
      commitPlugins(next);
      return installed;
    },
    [commitPlugins],
  );

  const installFromUrl = useCallback(
    async (url: string): Promise<InstalledPlugin> => {
      const { text, source } = await fetchPluginSource(url);
      return installFromText(text, source);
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
      lyricsCacheRef.current.clear();
      commitPlugins(pluginsRef.current.filter(item => item.manifest.id !== id));
    },
    [commitPlugins],
  );

  const setPluginEnabled = useCallback(
    (id: string, enabled: boolean) => {
      commitPlugins(
        pluginsRef.current.map(item =>
          item.manifest.id === id ? { ...item, enabled } : item,
        ),
      );
    },
    [commitPlugins],
  );

  const searchPlugins = useCallback(
    async (keyword: string): Promise<PluginSearchGroup[]> => {
      const providers: PluginSearchProvider[] = pluginsRef.current
        .filter(item => item.enabled && pluginSupports(item.manifest, 'search'))
        .map(item => ({
          pluginId: item.manifest.id,
          pluginName: item.manifest.name,
          search: (query: string) =>
            item.engine === 'musicfree'
              ? searchMusicFreePlugin(item, query)
              : searchWithPlugin(item.manifest, query),
        }));
      const result = await searchEverything(keyword, null, providers);
      return result.pluginGroups;
    },
    [],
  );

  const resolveTrack = useCallback(async (track: Track): Promise<Track> => {
    if (track.source !== 'plugin') {
      return track;
    }
    if (/^https?:\/\//i.test(track.uri) || track.uri.startsWith('content://')) {
      return track;
    }
    const installed = pluginsRef.current.find(
      item => item.manifest.id === track.pluginId,
    );
    if (!installed) {
      throw new Error('找不到对应的音源插件');
    }
    if (!installed.enabled) {
      throw new Error('音源插件已停用');
    }
    if (installed.engine === 'musicfree') {
      const resolved = await resolveMusicFreeTrack(installed, track);
      if (!resolved.uri) {
        throw new Error('未解析到可播放地址');
      }
      return resolved;
    }
    const resolved = await resolveWithPlugin(installed.manifest, track);
    if (!resolved.uri) {
      throw new Error('未解析到可播放地址');
    }
    return resolved;
  }, []);

  const fetchLyrics = useCallback(async (track: Track): Promise<string> => {
    const cache = lyricsCacheRef.current;
    const cached = cache.get(track.id);
    if (cached !== undefined) {
      return cached;
    }
    const candidates = pluginsRef.current
      .filter(item => item.enabled && pluginSupports(item.manifest, 'lyrics'))
      .sort((a, b) => {
        const aScore = a.manifest.id === track.pluginId ? 0 : 1;
        const bScore = b.manifest.id === track.pluginId ? 0 : 1;
        return aScore - bScore;
      });
    for (const plugin of candidates) {
      try {
        const lrc =
          plugin.engine === 'musicfree'
            ? await fetchMusicFreeLyrics(plugin, track)
            : await fetchLyricsWithPlugin(plugin.manifest, track);
        if (lrc.trim()) {
          cache.set(track.id, lrc);
          return lrc;
        }
      } catch {
        // 尝试下一个具备歌词能力的插件
      }
    }
    cache.set(track.id, '');
    return '';
  }, []);

  const findSourceCandidates = useCallback(
    async (track: Track): Promise<Track[]> => {
      const keyword = `${track.title} ${
        track.artist === '未知歌手' ? '' : track.artist
      }`.trim();
      if (!keyword) {
        return [];
      }
      const groups = await searchPlugins(keyword);
      return pickSourceCandidates(groups, track).filter(
        item => item.id !== track.id,
      );
    },
    [searchPlugins],
  );

  const getCapabilityPlugins = useCallback(
    (capability: PluginCapability) =>
      plugins.filter(
        item => item.enabled && pluginSupports(item.manifest, capability),
      ),
    [plugins],
  );

  const resetPlugins = useCallback(() => {
    lyricsCacheRef.current.clear();
    commitPlugins([]);
  }, [commitPlugins]);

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
      resolveTrack,
      fetchLyrics,
      findSourceCandidates,
      getCapabilityPlugins,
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
      resolveTrack,
      fetchLyrics,
      findSourceCandidates,
      getCapabilityPlugins,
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
