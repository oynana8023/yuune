import { storageGet, storageRemove, storageSet } from '../native/bridge';

export const STORAGE_KEYS = {
  settings: 'yuune.settings.v1',
  library: 'yuune.library.v1',
  stats: 'yuune.stats.v1',
  plugins: 'yuune.plugins.v1',
  player: 'yuune.player.v1',
  metadata: 'yuune.metadata.v1',
  searchHistory: 'yuune.search.history.v1',
  lyricBindings: 'yuune.lyric.bindings.v1',
  lyricOffsets: 'yuune.lyric.offsets.v1',
  downloads: 'yuune.downloads.v1',
  updates: 'yuune.updates.v1',
} as const;

export async function loadJSON<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await storageGet(key);
    if (!raw) {
      return fallback;
    }
    const parsed: unknown = JSON.parse(raw);
    return (parsed ?? fallback) as T;
  } catch {
    return fallback;
  }
}

export async function saveJSON(key: string, value: unknown): Promise<void> {
  try {
    await storageSet(key, JSON.stringify(value));
  } catch {
    // 序列化失败时放弃本次持久化
  }
}

export async function clearStoredData(): Promise<void> {
  await Promise.all(Object.values(STORAGE_KEYS).map(key => storageRemove(key)));
}
