import type { Track } from '../types';

const REMOTE_URI = /^https?:\/\//i;

/**
 * 只有在线音源（http/https）才需要「下载音频」。
 * 本地音乐已经在手机里，不再提供下载入口，避免把本地文件重复拷贝一份。
 */
export function isDownloadableTrack(track: Track | null | undefined): boolean {
  if (!track || track.source !== 'plugin') {
    return false;
  }
  const uri = track.uri || track.originalUri || '';
  return REMOTE_URI.test(uri);
}

/**
 * 在线音源与待匹配曲目可以手动挑选/替换音源；
 * 本地音乐不走在线音源体系。
 */
export function hasOnlineSourceFlow(track: Track | null | undefined): boolean {
  return Boolean(track && track.source !== 'local');
}
