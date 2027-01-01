import type { Track } from '../types';
import { candidateExtra } from '../import/linkImport';
import {
  evaluateCandidate,
  normalizeForMatch,
  verdictRank,
  type CandidateEvaluation,
  type MatchCandidateInput,
  type MatchQueryInput,
} from '../matching';

export { normalizeForMatch };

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

/** 本地曲目作为查询：标题 / 歌手来自文件标签，歌手可信 */
function localQuery(local: Track): MatchQueryInput {
  return {
    title: local.title,
    artist: isUnknownArtist(local.artist) ? '' : local.artist,
    durationMs: local.duration,
    artistTrusted: true,
  };
}

/** 音源候选转为统一判定输入（原始标题、UP 主/标签/简介全文一并带上） */
function localCandidateInput(candidate: Track): MatchCandidateInput {
  return {
    title: candidate.title,
    sourceTitle: candidate.raw?.rawTitle,
    artist: candidate.artist,
    durationMs: candidate.duration,
    extra: candidateExtra(candidate),
    pluginId: candidate.pluginId,
    sourceKind: candidate.sourceKind,
  };
}

/** 候选排序分（硬失败记 0，供外部排序用） */
export function scoreLocalCandidate(local: Track, candidate: Track): number {
  const evaluation: CandidateEvaluation = evaluateCandidate(
    localQuery(local),
    localCandidateInput(candidate),
  );
  return evaluation.verdict === 'reject' ? 0 : evaluation.score;
}

export function pickBestLocalMatch(
  local: Track,
  candidates: Track[],
): Track | null {
  const query = localQuery(local);
  let best: Track | null = null;
  let bestEvaluation: CandidateEvaluation | null = null;
  for (const candidate of candidates) {
    // 统一判定：体裁 / 歌名 / 歌手 / 时长（含 ±5 秒红线与 5~45 秒 near-miss）一次判定
    const evaluation = evaluateCandidate(query, localCandidateInput(candidate));
    if (evaluation.verdict === 'reject') {
      continue;
    }
    if (
      !bestEvaluation ||
      verdictRank(evaluation.verdict) > verdictRank(bestEvaluation.verdict) ||
      (evaluation.verdict === bestEvaluation.verdict &&
        evaluation.score > bestEvaluation.score)
    ) {
      best = candidate;
      bestEvaluation = evaluation;
    }
  }
  // 本地曲库自动改写只接受证据票全过的结果（auto），review 级不下手
  return bestEvaluation && bestEvaluation.verdict === 'auto' ? best : null;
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
