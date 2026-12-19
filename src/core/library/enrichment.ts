import type { Track } from '../types';

export const UNKNOWN_TITLE = '未知歌曲';
export const UNKNOWN_ARTIST = '未知歌手';
export const UNKNOWN_ALBUM = '未知专辑';

export interface LocalEnrichment {
  artworkUri?: string;
  title?: string;
  artist?: string;
  album?: string;
  matchedPluginId?: string;
  attemptedPlugins?: string;
  attemptedAt?: number;
  updatedAt?: number;
}

const AUDIO_EXTENSION = /\.(mp3|flac|m4a|aac|wav|ogg|opus|ape|wma)$/i;
const LEADING_TRACK_NUMBER = /^\s*(?:\[?\d{1,3}\]?|\(\d{1,3}\))[\s._\-、]+/;

function asText(value: string | undefined | null): string {
  return (value ?? '').trim();
}

export function stripAudioExtension(value: string): string {
  const text = asText(value);
  const stripped = text.replace(AUDIO_EXTENSION, '').trim();
  return stripped || text;
}

export function isUnknownTitle(value: string | undefined): boolean {
  const text = asText(value).toLowerCase();
  return (
    !text ||
    text === UNKNOWN_TITLE.toLowerCase() ||
    text === '<unknown>' ||
    text === 'unknown' ||
    text === '未知'
  );
}

export function isUnknownArtist(value: string | undefined): boolean {
  const text = asText(value).toLowerCase();
  return (
    !text ||
    text === UNKNOWN_ARTIST.toLowerCase() ||
    text === '未知艺术家' ||
    text === '<unknown>' ||
    text === 'unknown' ||
    text === 'unknown artist' ||
    text === '未知'
  );
}

export function isUnknownAlbum(value: string | undefined): boolean {
  const text = asText(value).toLowerCase();
  return (
    !text ||
    text === UNKNOWN_ALBUM.toLowerCase() ||
    text === '<unknown>' ||
    text === 'unknown' ||
    text === 'unknown album' ||
    text === '未知'
  );
}

function isLikelyTrackNumberPrefix(value: string): boolean {
  return (
    /^\s*(?:\[?\d{1,3}\]?|\(\d{1,3}\))(?:[\s._\-、].*)?$/.test(value) ||
    LEADING_TRACK_NUMBER.test(value)
  );
}

function stripLeadingNumber(value: string): string {
  const stripped = value.replace(LEADING_TRACK_NUMBER, '').trim();
  return stripped || value;
}

function splitArtistTitle(
  value: string,
): { artist: string; title: string } | null {
  const text = value.trim();
  if (!text) {
    return null;
  }
  const bracket = /^(?:【([^】]{1,24})】|\[([^\]]{1,24})\])\s*(.{1,120})$/.exec(
    text,
  );
  if (bracket) {
    const artist = (bracket[1] ?? bracket[2] ?? '').trim();
    const title = (bracket[3] ?? '').trim();
    if (artist && title) {
      return { artist, title };
    }
  }
  const dash = /^(.{1,24}?)\s*[-–—]\s*(.{1,120})$/.exec(text);
  if (dash) {
    const left = dash[1].trim();
    const right = dash[2].trim();
    if (left && right && !isLikelyTrackNumberPrefix(left)) {
      return { artist: left, title: right };
    }
  }
  return null;
}

/**
 * 根据媒体库标签与文件名推断并清理本地歌曲信息：
 * - 去掉扩展名、序号前缀
 * - 补全缺失的「歌手 - 歌名」或「【歌手】歌名」结构
 * - 清理已知歌手重复出现在标题开头的情况
 */
export function normalizeLocalMetadata(track: Track): Track {
  if (track.source !== 'local') {
    return track;
  }
  let title = stripAudioExtension(asText(track.title));
  let artist = asText(track.artist);
  let album = asText(track.album);
  const fileName = stripAudioExtension(asText(track.fileName));

  if (isUnknownTitle(title) && fileName) {
    title = stripAudioExtension(fileName);
  }
  if (title && isLikelyTrackNumberPrefix(title)) {
    title = stripLeadingNumber(title);
  }

  if (isUnknownArtist(artist)) {
    const split = splitArtistTitle(title);
    if (split) {
      artist = split.artist;
      title = split.title;
    } else if (fileName && fileName !== title) {
      const fileSplit = splitArtistTitle(fileName);
      if (fileSplit) {
        artist = fileSplit.artist;
        title = fileSplit.title;
      }
    }
  } else if (title) {
    const prefix = new RegExp(
      `^${artist.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[-–—]\\s*`,
      'i',
    );
    if (prefix.test(title)) {
      const stripped = title.replace(prefix, '').trim();
      if (stripped) {
        title = stripped;
      }
    }
  }

  if (isUnknownTitle(title)) {
    title = fileName || UNKNOWN_TITLE;
  }
  if (isUnknownArtist(artist)) {
    artist = UNKNOWN_ARTIST;
  }
  if (isUnknownAlbum(album)) {
    album = UNKNOWN_ALBUM;
  }

  return {
    ...track,
    title: title.trim() || UNKNOWN_TITLE,
    artist: artist.trim() || UNKNOWN_ARTIST,
    album: album.trim() || UNKNOWN_ALBUM,
    artworkUri: asText(track.artworkUri) || undefined,
  };
}

export function normalizeArtworkUri(value: string | undefined): string {
  const text = asText(value);
  if (!text) {
    return '';
  }
  if (text.startsWith('//')) {
    return `https:${text}`;
  }
  if (/^https?:\/\//i.test(text)) {
    return text;
  }
  return '';
}

export function buildSearchKeywords(track: Track): string[] {
  const title = isUnknownTitle(track.title)
    ? ''
    : stripAudioExtension(track.title);
  const artist = isUnknownArtist(track.artist) ? '' : track.artist.trim();
  const keywords: string[] = [];
  if (title && artist) {
    keywords.push(`${title} ${artist}`);
  }
  if (title) {
    keywords.push(title);
  }
  if (!title && artist) {
    keywords.push(artist);
  }
  return Array.from(new Set(keywords)).slice(0, 2);
}

export function normalizeForMatch(value: string): string {
  return value
    .toLowerCase()
    .replace(/[([（【].*?[)\]）】]/g, ' ')
    .replace(/[\s\-_·.,!?，。！？、'"“”‘’:/\\|]+/g, '')
    .trim();
}

function bigramSimilarity(a: string, b: string): number {
  if (!a || !b) {
    return 0;
  }
  if (a === b) {
    return 1;
  }
  if (a.includes(b) || b.includes(a)) {
    const shorter = Math.min(a.length, b.length);
    const longer = Math.max(a.length, b.length);
    return 0.5 + 0.5 * (shorter / longer);
  }
  if (a.length < 2 || b.length < 2) {
    return 0;
  }
  const grams = new Map<string, number>();
  for (let index = 0; index < a.length - 1; index += 1) {
    const gram = a.slice(index, index + 2);
    grams.set(gram, (grams.get(gram) ?? 0) + 1);
  }
  let overlap = 0;
  for (let index = 0; index < b.length - 1; index += 1) {
    const gram = b.slice(index, index + 2);
    const count = grams.get(gram) ?? 0;
    if (count > 0) {
      grams.set(gram, count - 1);
      overlap += 1;
    }
  }
  return (2 * overlap) / (a.length - 1 + (b.length - 1));
}

function durationScore(local: Track, candidate: Track): number {
  if (local.duration <= 0 || candidate.duration <= 0) {
    return 0.5;
  }
  const diff = Math.abs(local.duration - candidate.duration);
  if (diff <= 1500) {
    return 1;
  }
  if (diff <= 4000) {
    return 0.85;
  }
  if (diff <= 10000) {
    return 0.55;
  }
  if (diff <= 20000) {
    return 0.25;
  }
  return 0;
}

export function scoreLocalCandidate(local: Track, candidate: Track): number {
  const localTitle = normalizeForMatch(local.title);
  const candidateTitle = normalizeForMatch(candidate.title);
  const titleScore = bigramSimilarity(localTitle, candidateTitle);
  if (titleScore < 0.5) {
    return 0;
  }
  let artistScore = 0.65;
  if (!isUnknownArtist(local.artist)) {
    const localArtist = normalizeForMatch(local.artist);
    const candidateArtist = normalizeForMatch(candidate.artist);
    artistScore = isUnknownArtist(candidate.artist)
      ? 0.35
      : bigramSimilarity(localArtist, candidateArtist);
  }
  return (
    titleScore * 0.62 +
    artistScore * 0.26 +
    durationScore(local, candidate) * 0.12
  );
}

export function pickBestLocalMatch(
  local: Track,
  candidates: Track[],
): Track | null {
  let best: Track | null = null;
  let bestScore = 0;
  for (const candidate of candidates) {
    const score = scoreLocalCandidate(local, candidate);
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return bestScore >= 0.58 ? best : null;
}

export function buildEnrichmentPatch(
  local: Track,
  candidate: Track,
  pluginsSignature: string,
): LocalEnrichment {
  const now = Date.now();
  const patch: LocalEnrichment = {
    matchedPluginId: candidate.pluginId,
    attemptedPlugins: pluginsSignature,
    attemptedAt: now,
    updatedAt: now,
  };
  const cover = normalizeArtworkUri(candidate.artworkUri);
  if (!local.artworkUri && cover) {
    patch.artworkUri = cover;
  }
  if (isUnknownTitle(local.title) && !isUnknownTitle(candidate.title)) {
    patch.title = candidate.title;
  }
  if (isUnknownArtist(local.artist) && !isUnknownArtist(candidate.artist)) {
    patch.artist = candidate.artist;
  }
  if (isUnknownAlbum(local.album) && !isUnknownAlbum(candidate.album)) {
    patch.album = candidate.album;
  }
  return patch;
}

export function createAttemptPatch(
  pluginsSignature: string,
  existing?: LocalEnrichment,
): LocalEnrichment {
  const now = Date.now();
  return {
    ...(existing ?? {}),
    attemptedPlugins: pluginsSignature,
    attemptedAt: now,
    updatedAt: now,
  };
}

export function applyEnrichment(track: Track, patch?: LocalEnrichment): Track {
  if (!patch) {
    return track;
  }
  const next: Track = { ...track };
  if (patch.title && isUnknownTitle(next.title)) {
    next.title = patch.title;
  }
  if (patch.artist && isUnknownArtist(next.artist)) {
    next.artist = patch.artist;
  }
  if (patch.album && isUnknownAlbum(next.album)) {
    next.album = patch.album;
  }
  if (!next.artworkUri && patch.artworkUri) {
    next.artworkUri = patch.artworkUri;
  }
  return next;
}

export function shouldAttemptEnrichment(
  track: Track,
  patch: LocalEnrichment | undefined,
  pluginsSignature: string,
  now = Date.now(),
): boolean {
  if (track.source !== 'local') {
    return false;
  }
  const missing =
    !track.artworkUri ||
    isUnknownTitle(track.title) ||
    isUnknownArtist(track.artist) ||
    isUnknownAlbum(track.album);
  if (!missing) {
    return false;
  }
  if (
    patch &&
    patch.attemptedPlugins === pluginsSignature &&
    patch.attemptedAt &&
    now - patch.attemptedAt < 7 * 24 * 60 * 60 * 1000
  ) {
    return false;
  }
  return true;
}

export function sanitizeEnrichmentCache(
  value: unknown,
): Record<string, LocalEnrichment> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  const result: Record<string, LocalEnrichment> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      continue;
    }
    const record = raw as Record<string, unknown>;
    const patch: LocalEnrichment = {};
    if (typeof record.artworkUri === 'string' && record.artworkUri) {
      patch.artworkUri = record.artworkUri;
    }
    if (typeof record.title === 'string' && record.title) {
      patch.title = record.title;
    }
    if (typeof record.artist === 'string' && record.artist) {
      patch.artist = record.artist;
    }
    if (typeof record.album === 'string' && record.album) {
      patch.album = record.album;
    }
    if (typeof record.matchedPluginId === 'string') {
      patch.matchedPluginId = record.matchedPluginId;
    }
    if (typeof record.attemptedPlugins === 'string') {
      patch.attemptedPlugins = record.attemptedPlugins;
    }
    if (typeof record.attemptedAt === 'number') {
      patch.attemptedAt = record.attemptedAt;
    }
    if (typeof record.updatedAt === 'number') {
      patch.updatedAt = record.updatedAt;
    }
    if (Object.keys(patch).length > 0) {
      result[key] = patch;
    }
  }
  return result;
}
