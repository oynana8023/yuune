import type { Playlist } from '../types';

export interface PlaylistCoverUris {
  /** 首选封面：歌单自带封面 > 曲目当前封面 > 曲目导入原始封面 */
  uri?: string;
  /** 首选封面加载失败时的兜底：导入平台原始封面 */
  fallbackUri?: string;
}

/**
 * 按歌单对象引用缓存封面解析结果，避免在长列表 / 多次渲染里反复扫描几百首曲目。
 * 歌单每次更新都会产生新对象，WeakMap 自动失效，不会展示过期封面。
 */
const coverCache = new WeakMap<Playlist, PlaylistCoverUris>();

export function resolvePlaylistCover(playlist: Playlist): PlaylistCoverUris {
  const cached = coverCache.get(playlist);
  if (cached) {
    return cached;
  }
  const firstWithCover = playlist.tracks.find(
    track => track.artworkUri || track.originCoverUri,
  );
  const primary =
    playlist.artworkUri ||
    firstWithCover?.artworkUri ||
    firstWithCover?.originCoverUri;
  const fallback = firstWithCover?.originCoverUri;
  const resolved: PlaylistCoverUris = {
    uri: primary,
    fallbackUri: fallback && fallback !== primary ? fallback : undefined,
  };
  coverCache.set(playlist, resolved);
  return resolved;
}
