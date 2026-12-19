import type { PlayerLayout, RepeatMode } from '../types';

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
    return 'cover';
  }
  if (layout === 'cover') {
    return 'theater';
  }
  return 'minimal';
}

export const LAYOUT_LABELS: Record<PlayerLayout, string> = {
  minimal: '留白',
  cover: '封面',
  theater: '歌词剧场',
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
