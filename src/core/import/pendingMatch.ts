import type { PluginSearchGroup } from '../search/searchAll';
import type { Track } from '../types';
import { matchSharedSong } from './linkImport';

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

/** 播放待匹配曲目时自动挑最佳音源：直接返回可播放曲目，不再要求用户逐首确认。 */
export async function matchPendingTrack(
  query: PendingQuery,
  searchPlugins: SearchPlugins,
): Promise<Track | null> {
  const keyword = query.artist ? `${query.title} ${query.artist}` : query.title;
  let groups: PluginSearchGroup[] = [];
  try {
    groups = await searchPlugins(keyword, 1);
  } catch {
    return null;
  }
  let tracks = groups.flatMap(group => group.tracks);
  if (tracks.length === 0 && query.artist) {
    try {
      groups = await searchPlugins(query.title, 1);
    } catch {
      return null;
    }
    tracks = groups.flatMap(group => group.tracks);
  }
  if (tracks.length === 0) {
    return null;
  }
  const candidates = tracks.map(track => ({
    track,
    title: track.title,
    artist: track.artist,
    durationMs: track.duration > 0 ? track.duration * 1000 : undefined,
  }));
  const match = matchSharedSong(
    {
      title: query.title,
      artist: query.artist,
      durationMs: query.durationMs,
    },
    candidates,
  );
  // 自动匹配门槛低于导入确认门槛，尽量直接可播；过低则宁可提示未找到也不播错歌
  if (!match.best || match.score < 0.45) {
    return null;
  }
  return match.best.track;
}
