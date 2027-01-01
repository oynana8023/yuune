import type { Track } from '../types';

export interface DownloadMetadata {
  /** 清理后的歌名 */
  title: string;
  /** 清理后的歌手（UGC 发布者名会被剥离） */
  artist: string;
  /** 最终落盘文件名（含扩展名） */
  fileName: string;
}

/** 文件名非法字符与首尾空白、点号 */
export function sanitizeFileNamePart(value: string, maxLength = 60): string {
  const cleaned = Array.from(String(value ?? ''))
    .map(ch => (ch.charCodeAt(0) < 32 || '\\/:*?"<>|'.includes(ch) ? ' ' : ch))
    .join('');
  return cleaned
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, maxLength)
    .trim();
}

/** 判断是否是 UGC 音源常见的「发布者 / 平台」字段，而非真实歌手 */
export function looksLikeUploaderName(name: string): boolean {
  const value = name.trim();
  if (!value) {
    return true;
  }
  if (/^(未知歌手|未知|unknown)$/i.test(value)) {
    return true;
  }
  return /(up主|UP|发布者|哔哩哔哩|bilibili|官方账号|频道)/i.test(value);
}

/** 版本修饰词：这些括号内容属于歌曲本体，下载时保留 */
const KEEP_PARENTHESIS = /(live|remix|acoustic|instrumental|feat|ft\.|cover|version|edit|demo|原版|现场|伴奏|合唱)/i;

/**
 * 清理 B站 / UGC 音源常见的标题噪声：
 * 平台尾巴、画质标签、合集编号、超长描述；保留有意义的版本词。
 */
export function cleanDownloadTitle(rawTitle: string): string {
  let text = String(rawTitle ?? '').trim();
  // 平台尾巴：_哔哩哔哩_bilibili / - bilibili / 【哔哩哔哩】
  text = text.replace(/[_—\-\s]*哔哩哔哩[_—\-\s]*bilibili\s*$/i, '');
  text = text.replace(/[_—\-\s]*bilibili\s*$/i, '');
  // 画质 / 音质 / 分辨率 / 转载 / 中字等标签
  const dropTags = /([【[])([^[\]【】]{0,24})(4k|8k|1080p|720p|60fps|hdr|无损|超清|高清|中字|字幕|官方mv|mv|转载|搬运|全集|合集|p\d+|分P)([^[\]【】]{0,24})([】\]])/gi;
  for (let i = 0; i < 4; i += 1) {
    const next = text.replace(dropTags, ' ');
    if (next === text) {
      break;
    }
    text = next;
  }
  // 保留版本词的括号，去掉其它括号内容
  text = text.replace(/[【〔[(（]([^【〔[(（)）)】〕\]]*)[】〕\])）]/g, (_match, inner: string) =>
    KEEP_PARENTHESIS.test(inner) ? `(${inner.trim()})` : ' ',
  );
  // 全角空格、分隔点与多余空白
  text = text
    .replace(/[\u3000·•|]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return text.slice(0, 80).trim();
}

/**
 * 从「歌手 - 歌名」形式里拆出真实歌手，避免把 B站发布者名字写进歌手字段。
 * 只在歌手缺失或疑似发布者时生效，不覆盖导入歌单里已经准确的歌手。
 */
export function extractArtistFromTitle(
  title: string,
  artist: string,
  pluginId?: string,
): { title: string; artist: string } {
  // B站等 UGC 音源的 artist 常是 UP 主名（未必带「UP主」字样），
  // 因此只要来自 UGC 源就允许从「歌手 - 歌名」里还原真实歌手。
  const isUgc = pluginId === 'yuune.bilibili' || /bilibili|b站/i.test(pluginId ?? '');
  const suspect = looksLikeUploaderName(artist) || isUgc;
  if (!suspect) {
    return { title, artist };
  }
  const parts = title.split(/\s+[-–—]\s+/);
  if (parts.length >= 2) {
    const candidateArtist = parts[0].trim();
    const candidateTitle = parts.slice(1).join(' - ').trim();
    if (candidateArtist && candidateTitle && !looksLikeUploaderName(candidateArtist)) {
      return { title: candidateTitle, artist: candidateArtist };
    }
  }
  return { title, artist: looksLikeUploaderName(artist) ? '' : artist };
}

/** 依据已匹配曲目生成下载弹窗的默认歌名 / 歌手 / 文件名 */
export function normalizeDownloadMetadata(
  track: Pick<Track, 'title' | 'artist' | 'pluginId' | 'raw'>,
  format = 'mp3',
): DownloadMetadata {
  const cleanedTitle = cleanDownloadTitle(track.title);
  const extracted = extractArtistFromTitle(
    cleanedTitle,
    track.artist,
    track.pluginId,
  );
  const title = sanitizeFileNamePart(extracted.title || cleanedTitle) || '未知歌曲';
  const artist = sanitizeFileNamePart(extracted.artist, 40);
  return {
    title,
    artist,
    fileName: buildDownloadFileName(title, artist, format),
  };
}

/** 统一按「歌手 - 歌名.扩展名」命名；没有可靠歌手时只写歌名 */
export function buildDownloadFileName(
  title: string,
  artist: string,
  format: string,
): string {
  const safeTitle = sanitizeFileNamePart(title, 60) || '未知歌曲';
  const safeArtist = sanitizeFileNamePart(artist, 40);
  const ext = String(format ?? 'mp3').replace(/^\./, '').toLowerCase() || 'mp3';
  // 留 8 个字符给 " - .mp3"
  const base = safeArtist && !looksLikeUploaderName(safeArtist)
    ? `${safeArtist} - ${safeTitle}`.slice(0, 100)
    : safeTitle.slice(0, 100);
  return `${sanitizeFileNamePart(base, 100)}.${ext}`;
}
