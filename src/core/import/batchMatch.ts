import type { Track } from '../types';

/** 歌单匹配状态：未匹配即仍是导入时的 pending 曲目 */
export function isMatchedTrack(track: Track): boolean {
  return track.source !== 'pending';
}

export interface MatchGrouping {
  matched: Track[];
  unmatched: Track[];
}

export interface MatchSummary {
  total: number;
  matched: number;
  unmatched: number;
  /** 已尝试过但确认无源的曲目数 */
  failed: number;
}

export interface BatchMatchProgress {
  done: number;
  total: number;
  matched: number;
  failed: number;
  /** 当前正在处理的曲目，用于进度条下方展示 */
  currentTitle: string;
}

export interface BatchMatchHooks {
  onProgress?: (progress: BatchMatchProgress) => void;
  shouldAbort?: () => boolean;
}

export interface BatchMatchResult {
  matchedIds: string[];
  failedIds: string[];
  aborted: boolean;
  /** 所有音源请求失败（网络/风控），与「这首歌确实没源」区分开 */
  searchFailed: boolean;
}

export function groupTracksByMatch(tracks: Track[]): MatchGrouping {
  const matched: Track[] = [];
  const unmatched: Track[] = [];
  for (const track of tracks) {
    if (isMatchedTrack(track)) {
      matched.push(track);
    } else {
      unmatched.push(track);
    }
  }
  return { matched, unmatched };
}

export function summarizeMatch(tracks: Track[]): MatchSummary {
  const { matched, unmatched } = groupTracksByMatch(tracks);
  return {
    total: tracks.length,
    matched: matched.length,
    unmatched: unmatched.length,
    failed: unmatched.filter(track => typeof track.matchFailedAt === 'number')
      .length,
  };
}

/**
 * 串行批量匹配：一首成功或确认无源后再进入下一首，避免并发打爆音源触发风控。
 * resolver 返回 undefined 表示音源整体故障，此时中止本轮且不把曲目标成「无源」。
 */
export async function runBatchMatch(
  tracks: Track[],
  resolve: (track: Track) => Promise<Track | null | undefined>,
  hooks?: BatchMatchHooks,
): Promise<BatchMatchResult> {
  const result: BatchMatchResult = {
    matchedIds: [],
    failedIds: [],
    aborted: false,
    searchFailed: false,
  };
  const total = tracks.length;
  for (let index = 0; index < total; index += 1) {
    if (hooks?.shouldAbort?.()) {
      result.aborted = true;
      break;
    }
    const track = tracks[index];
    let resolved: Track | null | undefined;
    try {
      resolved = await resolve(track);
    } catch {
      resolved = undefined;
    }
    if (resolved === undefined) {
      result.searchFailed = true;
      result.aborted = true;
      break;
    }
    if (resolved) {
      result.matchedIds.push(track.id);
    } else {
      result.failedIds.push(track.id);
    }
    hooks?.onProgress?.({
      done: index + 1,
      total,
      matched: result.matchedIds.length,
      failed: result.failedIds.length,
      currentTitle: track.title,
    });
  }
  return result;
}
