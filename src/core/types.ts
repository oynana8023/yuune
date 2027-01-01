import type { SourceKind } from './matching/rules';

/** 导入来源的音乐平台，用于应用内无源时兜底唤起原平台 App */
export type OriginPlatform = 'kugou' | 'qq' | 'netease' | 'kuwo';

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
  /** 当前展示用封面（音源 / 本地标签 / 导入封面） */
  artworkUri?: string;
  /** 第三方链接导入时自带的原始封面，匹配回填时永不覆盖，作为封面兜底 */
  originCoverUri?: string;
  /** 本地媒体库文件名（用于识别缺失标签） */
  fileName?: string;
  pluginId?: string;
  /** 音源原始标题（未清洗的 rawTitle），版本标签与歌名核对必须看它 */
  sourceTitle?: string;
  /** 音源类型：catalog 曲库（官方歌手/时长可信） / ugc 用户上传 */
  sourceKind?: SourceKind;
  raw?: Record<string, string>;
  /** MusicFree 兼容插件返回的原始曲目 JSON，用于后续解析与歌词请求 */
  pluginRaw?: string;
  /** 当前 uri 是否为插件临时解析出的播放地址（可能过期，需要重新解析） */
  resolved?: boolean;
  /** 最近一次解析播放地址的时间戳 */
  resolvedAt?: number;
  /** 解析前的原始 uri，用于过期后重新解析 */
  originalUri?: string;
  /** 导入来源平台（酷狗 / QQ / 网易云 / 酷我），无源时用于兜底唤起原平台 App */
  originPlatform?: OriginPlatform;
  /** 原平台内的歌曲标识（hash / songmid / songId / rid） */
  originId?: string;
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
  /** 歌单导入时来源平台自带的封面，优先于曲目封面展示 */
  artworkUri?: string;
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
