import type { PluginSearchGroup } from '../search/searchAll';
import type { Track } from '../types';
import { DURATION_REJECT_MS, matchSharedSong } from './linkImport';

export interface PendingQuery {
  title: string;
  artist: string;
  /** 毫秒 */
  durationMs?: number;
}

export type SearchPlugins = (
  keyword: string,
  page?: number,
) => Promise<PluginSearchGroup[]>;

/**
 * 候选可检索文本：标题、歌手、原始标题、UP 主名、标签、简介，以及详情页摊平的其它文字字段。
 * B 站音源的 artist 是 UP 主名而非演唱者，真正歌手往往写在标题/标签/简介里，
 * 这些字段在插件运行时被摊平进 track.raw，这里聚起来交给匹配评分。
 */
/** 标识与资源地址字段不含文字信息，拼进匹配文本只会引入噪声 */
const RAW_SKIP_KEYS = /^(id|bvid|aid|cid|_cid|artwork|cover|uri|url|headers|pluginRaw)$/i;

function candidateExtra(track: Track): string {
  const raw = track.raw ?? {};
  const parts: string[] = [track.title, track.artist];
  for (const [key, value] of Object.entries(raw)) {
    if (RAW_SKIP_KEYS.test(key) || typeof value !== 'string' || !value) {
      continue;
    }
    parts.push(value.slice(0, 600));
  }
  return parts.join(' ').slice(0, 3000);
}

/** 时长误差 15 秒以上的候选直接排除；任一方没有时长则不排除 */
function withinDuration(query: PendingQuery, track: Track): boolean {
  if (!query.durationMs || track.duration <= 0) {
    return true;
  }
  return Math.abs(track.duration * 1000 - query.durationMs) <= DURATION_REJECT_MS;
}

/** 从一组候选里按评分挑出可直接播放的曲目；没有合格的就返回 null */
function pickBest(query: PendingQuery, tracks: Track[]): Track | null {
  const playable = tracks.filter(track => withinDuration(query, track));
  if (playable.length === 0) {
    return null;
  }
  const candidates = playable.map(track => ({
    track,
    title: track.title,
    artist: track.artist,
    durationMs: track.duration > 0 ? track.duration * 1000 : undefined,
    extra: candidateExtra(track),
  }));
  const match = matchSharedSong(
    {
      title: query.title,
      artist: query.artist,
      durationMs: query.durationMs,
    },
    candidates,
  );
  // 标题都不沾边或分数过低则宁可提示未找到也不播错歌
  const top = match.ranked[0];
  if (!match.best || !top || match.score < 0.45 || top.titleSim < 0.5) {
    return null;
  }
  return match.best.track;
}

/** 播放待匹配曲目时自动挑最佳音源：直接返回可播放曲目，不再要求用户逐首确认。 */
export async function matchPendingTrack(
  query: PendingQuery,
  searchPlugins: SearchPlugins,
): Promise<Track | null> {
  const keyword = query.artist ? `${query.title} ${query.artist}` : query.title;
  const search = async (kw: string, page: number): Promise<Track[]> => {
    try {
      const groups = await searchPlugins(kw, page);
      return groups.flatMap(group => group.tracks);
    } catch {
      return [];
    }
  };
  const tracks = await search(keyword, 1);
  const first = pickBest(query, tracks);
  if (first) {
    return first;
  }
  // 歌名+歌手没结果时退回只用歌名搜
  if (tracks.length === 0 && query.artist) {
    const byTitle = await search(query.title, 1);
    const found = pickBest(query, byTitle);
    if (found) {
      return found;
    }
    return pickBest(query, [...byTitle, ...(await search(query.title, 2))]);
  }
  // 首屏没有合格候选时再翻一页
  const more = await search(keyword, 2);
  if (more.length === 0) {
    return null;
  }
  return pickBest(query, [...tracks, ...more]);
}
