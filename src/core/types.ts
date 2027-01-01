/** pending：第三方链接导入的待匹配曲目，仅保存歌名/歌手，播放时才匹配音源 */
export type TrackSource = 'local' | 'plugin' | 'pending';

export interface Track {
  id: string;
  source: TrackSource;
  title: string;
  artist: string;
  album: string;
  duration: number;
  uri: string;
  /** 播放该 uri 需要携带的请求头（如 B 站 / 抖音 CDN 要求的 Referer、User-Agent） */
  headers?: Record<string, string>;
  artworkUri?: string;
  /** 本地媒体库文件名（用于识别缺失标签） */
  fileName?: string;
  pluginId?: string;
  raw?: Record<string, string>;
  /** MusicFree 兼容插件返回的原始曲目 JSON，用于后续解析与歌词请求 */
  pluginRaw?: string;
  /** 当前 uri 是否为插件临时解析出的播放地址（可能过期，需要重新解析） */
  resolved?: boolean;
  /** 最近一次解析播放地址的时间戳 */
  resolvedAt?: number;
  /** 解析前的原始 uri，用于过期后重新解析 */
  originalUri?: string;
  /** 待匹配曲目最近一次自动匹配失败的时间（用于区分「未找过」与「找过但无源」） */
  matchFailedAt?: number;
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
  /** 歌曲总时长（元数据） */
  durationMs: number;
  /** 本次实际收听时长（毫秒），用于听歌统计 */
  listenedMs?: number;
}

export interface LyricLine {
  time: number;
  text: string;
}

export type PlayerLayout = 'minimal' | 'cover' | 'theater' | 'disc';
