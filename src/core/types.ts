export type TrackSource = 'local' | 'plugin';

export interface Track {
  id: string;
  source: TrackSource;
  title: string;
  artist: string;
  album: string;
  duration: number;
  uri: string;
  artworkUri?: string;
  /** 本地媒体库文件名（用于识别缺失标签） */
  fileName?: string;
  pluginId?: string;
  raw?: Record<string, string>;
  /** MusicFree 兼容插件返回的原始曲目 JSON，用于后续解析与歌词请求 */
  pluginRaw?: string;
  dateAdded?: number;
  trackNumber?: number;
}

export type RepeatMode = 'off' | 'all' | 'one';

export type PlaybackStatus =
  | 'idle'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'buffering'
  | 'ended'
  | 'error';

export interface Playlist {
  id: string;
  name: string;
  tracks: Track[];
  createdAt: number;
  updatedAt: number;
}

export interface PlayEvent {
  trackId: string;
  title: string;
  artist: string;
  album: string;
  playedAt: number;
  durationMs: number;
}

export interface LyricLine {
  time: number;
  text: string;
}

export type PlayerLayout = 'minimal' | 'cover' | 'theater';
