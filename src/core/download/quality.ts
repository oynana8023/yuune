import type { Track } from '../types';

export type AudioQuality = 'standard' | 'high' | 'lossless';

export interface QualityOption {
  value: AudioQuality;
  label: string;
  /** 该档位通常对应的封装格式；最终以实际音频内容为准 */
  format: string;
}

export const STANDARD_QUALITY: QualityOption = {
  value: 'standard',
  label: '标准音质',
  format: 'mp3',
};

export const QUALITY_OPTIONS: QualityOption[] = [
  STANDARD_QUALITY,
  { value: 'high', label: '高品音质', format: 'mp3' },
  { value: 'lossless', label: '无损音质', format: 'flac' },
];

const QUALITY_ALIASES: Record<string, AudioQuality> = {
  standard: 'standard',
  '128': 'standard',
  '标准': 'standard',
  high: 'high',
  '320': 'high',
  highquality: 'high',
  hq: 'high',
  '高品': 'high',
  '高品质': 'high',
  lossless: 'lossless',
  flac: 'lossless',
  sq: 'lossless',
  '无损': 'lossless',
};

const FORMAT_BY_MIME: Record<string, string> = {
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'm4a',
  'audio/flac': 'flac',
  'audio/x-flac': 'flac',
  'audio/ogg': 'ogg',
  'audio/opus': 'opus',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
};

const MIME_BY_FORMAT: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  flac: 'audio/flac',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  wav: 'audio/wav',
};

const SUPPORTED_FORMATS = new Set(Object.keys(MIME_BY_FORMAT));

/**
 * 音质选项完全由音源声明决定：
 * - B站 / 酷我等公开免费源只提供单一标准音质，不显示无意义的选择器；
 * - 声明了 qualityOptions / qualities 的音源才开放多档选择。
 */
export function getQualityOptions(
  track: Pick<Track, 'raw' | 'pluginId'>,
): QualityOption[] {
  const raw = track.raw ?? {};
  const declared = raw.qualityOptions ?? raw.qualities;
  if (!declared) {
    return [STANDARD_QUALITY];
  }
  const tokens = declared
    .split(/[,，\s|]+/)
    .map(token => QUALITY_ALIASES[token.trim().toLowerCase()])
    .filter((value): value is AudioQuality => Boolean(value));
  const unique = Array.from(new Set(tokens));
  if (unique.length === 0) {
    return [STANDARD_QUALITY];
  }
  return QUALITY_OPTIONS.filter(option => unique.includes(option.value));
}

/** 下载格式标准化：优先用真实 URL 扩展名 / MIME，绝不把 m4a 误标成 mp3 */
export function normalizeAudioFormat(
  url: string,
  contentType?: string,
  quality?: AudioQuality,
): string {
  const path = String(url ?? '').split(/[?#]/)[0];
  const ext = path.includes('.') ? path.split('.').pop()?.toLowerCase() : '';
  if (ext && SUPPORTED_FORMATS.has(ext)) {
    return ext;
  }
  const mime = String(contentType ?? '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (FORMAT_BY_MIME[mime]) {
    return FORMAT_BY_MIME[mime];
  }
  return quality === 'lossless' ? 'flac' : 'mp3';
}

export function mimeTypeForFormat(format: string): string {
  return MIME_BY_FORMAT[String(format ?? 'mp3').toLowerCase()] ?? 'audio/mpeg';
}
