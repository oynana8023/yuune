/**
 * 磁盘数据（SharedPreferences JSON）运行时校验。
 *
 * 背景：`loadJSON` 只做 `JSON.parse` + 兜底，不做 schema 校验。一旦存储里出现
 * 旧版本结构、被截断的数组项、字段被写成 null / 字符串，后续渲染或播放里
 * 任何一次 `track.duration`、`section.data.length` 都会直接抛 TypeError 崩掉整个页面。
 *
 * 约定：所有从磁盘恢复的曲目、歌单、播放会话都必须先过这里，
 * 校验失败的单条数据被丢弃，而不是带着坏字段继续往组件里传。
 */
import type { OriginPlatform, PlayEvent, Playlist, Track, TrackSource } from './types';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asFiniteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** 只保留字符串值（数字 / 布尔按字符串保留），其它结构丢弃 */
export function asStringMap(value: unknown): Record<string, string> | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const out: Record<string, string> = {};
  for (const [key, raw] of Object.entries(value)) {
    if (typeof raw === 'string') {
      out[key] = raw;
    } else if (typeof raw === 'number' || typeof raw === 'boolean') {
      out[key] = String(raw);
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

const TRACK_SOURCES: readonly TrackSource[] = ['local', 'plugin', 'pending'];
const ORIGIN_PLATFORMS: readonly OriginPlatform[] = [
  'kugou',
  'qq',
  'netease',
  'kuwo',
];

function asTrackSource(value: unknown): TrackSource | null {
  return typeof value === 'string' &&
    (TRACK_SOURCES as readonly string[]).includes(value)
    ? (value as TrackSource)
    : null;
}

function asOriginPlatform(value: unknown): OriginPlatform | undefined {
  return typeof value === 'string' &&
    (ORIGIN_PLATFORMS as readonly string[]).includes(value)
    ? (value as OriginPlatform)
    : undefined;
}

/**
 * 把任意一条存储记录规整成可用的 Track；缺少 id / source 等关键字段的
 * 坏数据直接返回 null 丢弃。
 */
export function sanitizeTrack(value: unknown): Track | null {
  if (!isRecord(value)) {
    return null;
  }
  const id = asString(value.id).trim();
  const source = asTrackSource(value.source);
  if (!id || !source) {
    return null;
  }
  const rawDuration = asFiniteNumber(value.duration);
  const track: Track = {
    id,
    source,
    title: asString(value.title).trim() || '未知歌曲',
    artist: asString(value.artist).trim() || '未知歌手',
    album: asString(value.album).trim() || '未知专辑',
    duration:
      rawDuration !== undefined && rawDuration > 0
        ? Math.round(rawDuration)
        : 0,
    uri: asString(value.uri),
  };

  const headers = asStringMap(value.headers);
  if (headers) {
    track.headers = headers;
  }
  const artworkUri = asString(value.artworkUri).trim();
  if (artworkUri) {
    track.artworkUri = artworkUri;
  }
  const originCoverUri = asString(value.originCoverUri).trim();
  if (originCoverUri) {
    track.originCoverUri = originCoverUri;
  }
  const fileName = asString(value.fileName).trim();
  if (fileName) {
    track.fileName = fileName;
  }
  const pluginId = asString(value.pluginId).trim();
  if (pluginId) {
    track.pluginId = pluginId;
  }
  const raw = asStringMap(value.raw);
  if (raw) {
    track.raw = raw;
  }
  const pluginRaw = asString(value.pluginRaw);
  if (pluginRaw) {
    track.pluginRaw = pluginRaw;
  }
  if (typeof value.resolved === 'boolean') {
    track.resolved = value.resolved;
  }
  const resolvedAt = asFiniteNumber(value.resolvedAt);
  if (resolvedAt !== undefined && resolvedAt > 0) {
    track.resolvedAt = resolvedAt;
  }
  const originalUri = asString(value.originalUri);
  if (originalUri) {
    track.originalUri = originalUri;
  }
  const originPlatform = asOriginPlatform(value.originPlatform);
  if (originPlatform) {
    track.originPlatform = originPlatform;
  }
  const originId = asString(value.originId).trim();
  if (originId) {
    track.originId = originId;
  }
  const matchFailedAt = asFiniteNumber(value.matchFailedAt);
  if (matchFailedAt !== undefined && matchFailedAt > 0) {
    track.matchFailedAt = matchFailedAt;
  }
  const dateAdded = asFiniteNumber(value.dateAdded);
  if (dateAdded !== undefined && dateAdded > 0) {
    track.dateAdded = dateAdded;
  }
  const trackNumber = asFiniteNumber(value.trackNumber);
  if (trackNumber !== undefined && trackNumber > 0) {
    track.trackNumber = Math.round(trackNumber);
  }
  return track;
}

/** 过滤并按顺序保留所有合法曲目 */
export function sanitizeTrackList(value: unknown): Track[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const result: Track[] = [];
  for (const item of value) {
    const track = sanitizeTrack(item);
    if (track) {
      result.push(track);
    }
  }
  return result;
}

export interface SanitizedSession {
  queue: Track[];
  index: number;
  position: number;
}

/**
 * 播放会话恢复：队列逐项校验，下标与进度夹取到合法区间，
 * 任何损坏字段都降级为安全默认值而不是抛异常。
 */
export function sanitizePlayerSession(value: unknown): SanitizedSession {
  if (!isRecord(value)) {
    return { queue: [], index: -1, position: 0 };
  }
  const queue = sanitizeTrackList(value.queue);
  if (queue.length === 0) {
    return { queue: [], index: -1, position: 0 };
  }
  const rawIndex = asFiniteNumber(value.index);
  const index = Math.min(
    Math.max(rawIndex !== undefined ? Math.round(rawIndex) : 0, 0),
    queue.length - 1,
  );
  const rawPosition = asFiniteNumber(value.position);
  const safeRawPosition =
    rawPosition !== undefined && rawPosition > 0 ? rawPosition : 0;
  const duration = queue[index].duration;
  const position =
    duration > 0
      ? Math.min(Math.max(safeRawPosition, 0), Math.max(duration - 1000, 0))
      : Math.max(safeRawPosition, 0);
  return { queue, index, position: Math.round(position) };
}

/** 歌单校验：非法曲目直接从 tracks 中剔除，避免渲染层再遇到坏条目 */
export function sanitizePlaylist(value: unknown): Playlist | null {
  if (!isRecord(value)) {
    return null;
  }
  const id = asString(value.id).trim();
  const name = asString(value.name).trim();
  if (!id || !name) {
    return null;
  }
  const now = Date.now();
  const createdAt = asFiniteNumber(value.createdAt);
  const updatedAt = asFiniteNumber(value.updatedAt);
  const artworkUri = asString(value.artworkUri).trim();
  return {
    id,
    name,
    ...(artworkUri ? { artworkUri } : {}),
    tracks: sanitizeTrackList(value.tracks),
    createdAt: createdAt !== undefined && createdAt > 0 ? createdAt : now,
    updatedAt: updatedAt !== undefined && updatedAt > 0 ? updatedAt : now,
  };
}

export function sanitizePlaylists(value: unknown): Playlist[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const result: Playlist[] = [];
  for (const item of value) {
    const playlist = sanitizePlaylist(item);
    if (playlist) {
      result.push(playlist);
    }
  }
  return result;
}

/** 播放记录校验：字段缺失补默认值，时间非法直接丢弃 */
export function sanitizePlayEvents(value: unknown): PlayEvent[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const result: PlayEvent[] = [];
  for (const item of value) {
    if (!isRecord(item)) {
      continue;
    }
    const trackId = asString(item.trackId).trim();
    const playedAt = asFiniteNumber(item.playedAt);
    if (!trackId || playedAt === undefined || playedAt <= 0) {
      continue;
    }
    const listenedMs = asFiniteNumber(item.listenedMs);
    const durationMs = asFiniteNumber(item.durationMs);
    result.push({
      trackId,
      title: asString(item.title).trim() || '未知歌曲',
      artist: asString(item.artist).trim() || '未知歌手',
      album: asString(item.album).trim() || '未知专辑',
      playedAt,
      durationMs:
        durationMs !== undefined && durationMs > 0 ? Math.round(durationMs) : 0,
      listenedMs:
        listenedMs !== undefined && listenedMs > 0 ? Math.round(listenedMs) : 0,
    });
  }
  return result;
}
