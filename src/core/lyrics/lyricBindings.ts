import { loadJSON, saveJSON, STORAGE_KEYS } from '../storage';

/** 用户手动关联的歌词版本：把某首歌绑定到搜索到的某个具体版本。 */
export interface LyricBinding {
  /** 绑定到的曲目 id（搜索结果里的版本 id） */
  trackId: string;
  /** 来源音源 id */
  pluginId: string;
  /** 来源音源名称 / 正规平台名称 */
  pluginName: string;
  /** 正规歌词平台（网易云 / 酷狗 / QQ） */
  platform?: string;
  /** 版本标题 */
  title: string;
  /** 版本歌手 */
  artist: string;
  /** 已解析的 LRC 文本 */
  lrc: string;
  /** 关联时间 */
  boundAt: number;
}

type BindingMap = Record<string, LyricBinding>;

/** 校验存储里的绑定表：数组 / 坏条目一律丢弃，避免把非法结构当对象使用 */
function sanitizeBindings(raw: unknown): BindingMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const result: BindingMap = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      continue;
    }
    const item = value as Partial<LyricBinding>;
    if (typeof item.trackId !== 'string' || typeof item.lrc !== 'string') {
      continue;
    }
    result[key] = {
      trackId: item.trackId,
      pluginId: typeof item.pluginId === 'string' ? item.pluginId : '',
      pluginName: typeof item.pluginName === 'string' ? item.pluginName : '',
      platform:
        typeof item.platform === 'string' ? item.platform : undefined,
      title: typeof item.title === 'string' ? item.title : '',
      artist: typeof item.artist === 'string' ? item.artist : '',
      lrc: item.lrc,
      boundAt:
        typeof item.boundAt === 'number' && Number.isFinite(item.boundAt)
          ? item.boundAt
          : 0,
    };
  }
  return result;
}

let cache: BindingMap | null = null;
let loaded = false;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach(listener => listener());
}

/** 订阅绑定变化（返回取消订阅函数）。 */
export function subscribeLyricBindings(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** 读取全部绑定（内存缓存，首次从磁盘加载）。 */
export async function loadLyricBindings(): Promise<BindingMap> {
  if (loaded && cache) {
    return cache;
  }
  const stored = await loadJSON<unknown>(STORAGE_KEYS.lyricBindings, {});
  cache = sanitizeBindings(stored);
  loaded = true;
  return cache;
}

/** 同步读取（须在 loadLyricBindings 之后调用）。 */
export function getLyricBinding(key: string): LyricBinding | null {
  return cache?.[key] ?? null;
}

/** 绑定某首歌到一个歌词版本；key 通常是当前播放曲目的 id。 */
export async function setLyricBinding(
  key: string,
  binding: LyricBinding,
): Promise<void> {
  const map = await loadLyricBindings();
  const next = { ...map, [key]: binding };
  cache = next;
  await saveJSON(STORAGE_KEYS.lyricBindings, next);
  notify();
}

/** 清除某首歌的歌词绑定。 */
export async function removeLyricBinding(key: string): Promise<void> {
  const map = await loadLyricBindings();
  const next = { ...map };
  delete next[key];
  cache = next;
  await saveJSON(STORAGE_KEYS.lyricBindings, next);
  notify();
}

/** 清空全部绑定（用于「清空本地数据」）。 */
export async function clearLyricBindings(): Promise<void> {
  cache = {};
  loaded = true;
  await saveJSON(STORAGE_KEYS.lyricBindings, {});
  notify();
}
