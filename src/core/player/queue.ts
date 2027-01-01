import type { PlayerLayout, RepeatMode, Track } from '../types';

/** 插件解析得到的临时播放地址有效时长，超过后播放前会重新解析。 */
export const RESOLVED_URL_TTL_MS = 10 * 60 * 1000;

export function isDirectPlayableUri(uri: string): boolean {
  return /^https?:\/\//i.test(uri) || uri.startsWith('content://');
}

/** 判断曲目在加入原生播放队列前是否需要向插件解析（或重新解析）播放地址。 */
export function needsTrackResolution(track: Track, now = Date.now()): boolean {
  // 导入歌单里的占位曲目在播放时才按歌名/歌手匹配音源，不在导入阶段逐首搜索
  if (track.source === 'pending') {
    return true;
  }
  if (track.source !== 'plugin') {
    return false;
  }
  if (!isDirectPlayableUri(track.uri)) {
    return true;
  }
  if (track.resolved) {
    return (
      typeof track.resolvedAt !== 'number' ||
      now - track.resolvedAt >= RESOLVED_URL_TTL_MS
    );
  }
  return false;
}

/** 以固定并发度按顺序映射数组，避免一次性发起大量插件 / 网络请求。 */
export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  mapper: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) {
    return [];
  }
  const results = new Array<R>(items.length);
  const safeLimit = Math.max(1, Math.min(limit, items.length));
  let nextIndex = 0;
  const workers = Array.from({ length: safeLimit }, async () => {
    while (true) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= items.length) {
        return;
      }
      results[index] = await mapper(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

export function nextRepeatMode(mode: RepeatMode): RepeatMode {
  if (mode === 'off') {
    return 'all';
  }
  if (mode === 'all') {
    return 'one';
  }
  return 'off';
}

export const REPEAT_LABELS: Record<RepeatMode, string> = {
  off: '顺序播放',
  all: '列表循环',
  one: '单曲循环',
};

export function nextLayout(layout: PlayerLayout): PlayerLayout {
  if (layout === 'minimal') {
    return 'theater';
  }
  if (layout === 'theater') {
    return 'cover';
  }
  if (layout === 'cover') {
    return 'disc';
  }
  return 'minimal';
}

export const LAYOUT_LABELS: Record<PlayerLayout, string> = {
  minimal: '舞台 1',
  theater: '舞台 2',
  cover: '舞台 3',
  disc: '舞台 4',
};

/** 在给定队列与循环模式下计算下一首下标；无下一首时返回 -1。 */
export function resolveNextIndex(
  current: number,
  length: number,
  repeat: RepeatMode,
): number {
  if (length <= 0) {
    return -1;
  }
  if (repeat === 'one') {
    return current;
  }
  if (current + 1 < length) {
    return current + 1;
  }
  return repeat === 'all' ? 0 : -1;
}

/** 在给定队列与循环模式下计算上一首下标。 */
export function resolvePreviousIndex(current: number, length: number): number {
  if (length <= 0) {
    return -1;
  }
  return current <= 0 ? 0 : current - 1;
}

export function uniqTracks<T extends { id: string }>(tracks: T[]): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const track of tracks) {
    if (!seen.has(track.id)) {
      seen.add(track.id);
      result.push(track);
    }
  }
  return result;
}

/**
 * 过滤出真正可播放的曲目：导入歌单里尚未匹配的 pending 曲目不能直接播放，
 * 播放队列与自动续播一律跳过它们，只能在「重新匹配音源」成功后再进入队列。
 */
export function filterPlayableTracks(tracks: Track[]): Track[] {
  if (!Array.isArray(tracks)) {
    return [];
  }
  return tracks.filter(track => Boolean(track) && track.source !== 'pending');
}
