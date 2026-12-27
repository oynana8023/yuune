import { loadJSON, saveJSON, STORAGE_KEYS } from '../storage';

/**
 * 单曲歌词偏移（毫秒）：正值表示歌词延后，负值表示歌词提前。
 *
 * 每首歌的歌词时间轴各自独立 —— 某首歌的 LRC 时间轴不准时，
 * 只为这一首歌调整，切歌后自动回到该曲自己的偏移（默认 0）。
 */
export const LYRIC_OFFSET_MIN = -5000;
export const LYRIC_OFFSET_MAX = 5000;

type OffsetMap = Record<string, number>;

let cache: OffsetMap | null = null;
let loadPromise: Promise<OffsetMap> | null = null;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach(listener => listener());
}

export function clampLyricOffset(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(LYRIC_OFFSET_MAX, Math.max(LYRIC_OFFSET_MIN, Math.round(value)));
}

function sanitize(raw: unknown): OffsetMap {
  if (!raw || typeof raw !== 'object') {
    return {};
  }
  const result: OffsetMap = {};
  Object.entries(raw as Record<string, unknown>).forEach(([key, value]) => {
    if (typeof value === 'number' && Number.isFinite(value)) {
      const offset = clampLyricOffset(value);
      if (offset !== 0) {
        result[key] = offset;
      }
    }
  });
  return result;
}

/** 订阅偏移变化（返回取消订阅函数）。 */
export function subscribeLyricOffsets(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** 读取全部偏移（内存缓存，首次从磁盘加载；并发调用共用同一个加载过程）。 */
export function loadLyricOffsets(): Promise<OffsetMap> {
  if (cache) {
    return Promise.resolve(cache);
  }
  if (!loadPromise) {
    loadPromise = loadJSON<unknown>(STORAGE_KEYS.lyricOffsets, {}).then(stored => {
      cache = sanitize(stored);
      loadPromise = null;
      return cache;
    });
  }
  return loadPromise;
}

/** 同步读取某首歌的偏移（未加载或未设置返回 0）。 */
export function getLyricOffset(trackId: string | null | undefined): number {
  if (!trackId || !cache) {
    return 0;
  }
  return cache[trackId] ?? 0;
}

/** 设置某首歌的歌词偏移；传 0 等价于清除该曲目的偏移记录。 */
export async function setLyricOffset(
  trackId: string,
  offsetMs: number,
): Promise<void> {
  if (!trackId) {
    return;
  }
  const map = await loadLyricOffsets();
  const next: OffsetMap = { ...map };
  const offset = clampLyricOffset(offsetMs);
  if (offset === 0) {
    delete next[trackId];
  } else {
    next[trackId] = offset;
  }
  cache = next;
  await saveJSON(STORAGE_KEYS.lyricOffsets, next);
  notify();
}

/** 清除某首歌的歌词偏移。 */
export async function resetLyricOffset(trackId: string): Promise<void> {
  await setLyricOffset(trackId, 0);
}

/** 清空全部偏移（用于「清空本地数据」）。 */
export async function clearLyricOffsets(): Promise<void> {
  cache = {};
  await saveJSON(STORAGE_KEYS.lyricOffsets, {});
  notify();
}

/** 仅供测试复位内存缓存。 */
export function resetLyricOffsetCacheForTest(): void {
  cache = null;
  loadPromise = null;
  listeners.clear();
}
