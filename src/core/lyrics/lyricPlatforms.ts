import type { Track } from '../types';

/**
 * 正规音乐平台歌词服务（v0.35.0）
 * - 歌词版本搜索与关联直接面向网易云音乐 / 酷狗音乐 / QQ 音乐，
 *   不再依赖 B 站等音源插件的搜索结果（插件侧的歌词本身也是自动关联的）。
 * - 只读取公开搜索与 LRC 文本接口，不涉及 VIP / 破解 / 音频下载。
 */

export type LyricPlatformId = 'netease' | 'kugou' | 'qq';

export interface LyricPlatformInfo {
  id: LyricPlatformId;
  name: string;
  shortName: string;
  color: string;
}

export const LYRIC_PLATFORMS: LyricPlatformInfo[] = [
  { id: 'netease', name: '网易云音乐', shortName: '网易云', color: '#D43C3C' },
  { id: 'kugou', name: '酷狗音乐', shortName: '酷狗', color: '#2D8CF0' },
  { id: 'qq', name: 'QQ 音乐', shortName: 'QQ', color: '#31C27C' },
];

export interface LyricVersion {
  key: string;
  platform: LyricPlatformId;
  platformName: string;
  /** 平台内歌曲标识：网易云 id / 酷狗 FileHash / QQ songmid */
  id: string;
  title: string;
  artist: string;
  album?: string;
  /** 时长（毫秒） */
  duration?: number;
}

export interface LyricVersionDetail extends LyricVersion {
  lrc: string;
}

export interface LyricSearchResult {
  versions: LyricVersion[];
  errors: Partial<Record<LyricPlatformId, string>>;
}

const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0) AppleWebKit/605.1.15 Mobile/15E148';

const TIMEOUT_MS = 7000;

async function getJson(url: string, referer?: string): Promise<unknown> {
  const text = await getText(url, referer);
  return JSON.parse(text) as unknown;
}

async function getText(url: string, referer?: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': UA,
        Accept: 'application/json, text/plain, */*',
        ...(referer ? { Referer: referer } : {}),
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function asNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function platformInfo(id: LyricPlatformId): LyricPlatformInfo {
  return LYRIC_PLATFORMS.find(item => item.id === id) ?? LYRIC_PLATFORMS[0];
}

function versionOf(
  platform: LyricPlatformId,
  id: string,
  title: string,
  artist: string,
  album?: string,
  duration?: number,
): LyricVersion | null {
  if (!id || !title) {
    return null;
  }
  return {
    key: `${platform}:${id}`,
    platform,
    platformName: platformInfo(platform).shortName,
    id,
    title,
    artist: artist || '未知歌手',
    album: album || undefined,
    duration: duration && duration > 0 ? duration : undefined,
  };
}

async function searchNetease(keyword: string): Promise<LyricVersion[]> {
  const url = `https://music.163.com/api/search/get/web?s=${encodeURIComponent(
    keyword,
  )}&type=1&offset=0&limit=12`;
  const data = asRecord(await getJson(url, 'https://music.163.com/'));
  const result = asRecord(data.result);
  return asArray(result.songs)
    .map(song => {
      const item = asRecord(song);
      const artists = asArray(item.artists)
        .map(a => asString(asRecord(a).name))
        .filter(Boolean)
        .join(' / ');
      return versionOf(
        'netease',
        String(asNumber(item.id) || ''),
        asString(item.name),
        artists,
        asString(asRecord(item.album).name),
        asNumber(item.duration),
      );
    })
    .filter((v): v is LyricVersion => Boolean(v));
}

async function searchKugou(keyword: string): Promise<LyricVersion[]> {
  const url = `https://songsearch.kugou.com/song_search_v2?keyword=${encodeURIComponent(
    keyword,
  )}&page=1&pagesize=12`;
  const data = asRecord(await getJson(url, 'https://www.kugou.com/'));
  const payload = asRecord(data.data);
  return asArray(payload.lists)
    .map(song => {
      const item = asRecord(song);
      return versionOf(
        'kugou',
        asString(item.FileHash),
        asString(item.SongName),
        asString(item.SingerName),
        asString(item.AlbumName),
        asNumber(item.Duration) * 1000,
      );
    })
    .filter((v): v is LyricVersion => Boolean(v));
}

async function searchQQ(keyword: string): Promise<LyricVersion[]> {
  const url = `https://c.y.qq.com/soso/fcgi-bin/client_search_cp?p=1&n=12&w=${encodeURIComponent(
    keyword,
  )}&format=json`;
  const data = asRecord(await getJson(url, 'https://y.qq.com/'));
  const payload = asRecord(asRecord(data.data).song);
  return asArray(payload.list)
    .map(song => {
      const item = asRecord(song);
      const singers = asArray(item.singer)
        .map(s => asString(asRecord(s).name))
        .filter(Boolean)
        .join(' / ');
      return versionOf(
        'qq',
        asString(item.songmid),
        asString(item.songname),
        singers,
        asString(item.albumname),
        asNumber(item.interval) * 1000,
      );
    })
    .filter((v): v is LyricVersion => Boolean(v));
}

const SEARCHERS: Record<
  LyricPlatformId,
  (keyword: string) => Promise<LyricVersion[]>
> = {
  netease: searchNetease,
  kugou: searchKugou,
  qq: searchQQ,
};

/**
 * 并行搜索三个正规平台的歌词版本；单个平台失败不影响其他平台结果。
 */
export async function searchLyricVersions(
  keyword: string,
): Promise<LyricSearchResult> {
  const trimmed = keyword.trim();
  if (!trimmed) {
    return { versions: [], errors: {} };
  }
  const entries = await Promise.all(
    LYRIC_PLATFORMS.map(async info => {
      try {
        return { id: info.id, versions: await SEARCHERS[info.id](trimmed), error: null };
      } catch {
        return { id: info.id, versions: [], error: '搜索失败' };
      }
    }),
  );
  const versions: LyricVersion[] = [];
  const errors: Partial<Record<LyricPlatformId, string>> = {};
  for (const entry of entries) {
    versions.push(...entry.versions);
    if (entry.error) {
      errors[entry.id] = entry.error;
    }
  }
  return { versions, errors };
}

/** 拉取指定正规平台版本的 LRC 文本。 */
export async function fetchLyricVersionLrc(
  version: LyricVersion,
): Promise<string> {
  if (version.platform === 'netease') {
    const url = `https://music.163.com/api/song/lyric?id=${encodeURIComponent(
      version.id,
    )}&lv=1&kv=1&tv=-1`;
    const data = asRecord(await getJson(url, 'https://music.163.com/'));
    return asString(asRecord(data.lrc).lyric);
  }
  if (version.platform === 'kugou') {
    const duration = Math.max(60, Math.round((version.duration ?? 200000) / 1000));
    const url = `https://m.kugou.com/app/i/krc.php?cmd=100&hash=${encodeURIComponent(
      version.id,
    )}&timelength=${duration * 1000}`;
    return (await getText(url, 'https://m.kugou.com/')).replace(/^\uFEFF/, '').trim();
  }
  const url = `https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?songmid=${encodeURIComponent(
    version.id,
  )}&format=json&nobase64=1`;
  const data = asRecord(await getJson(url, 'https://y.qq.com/'));
  const raw = asString(data.lyric);
  if (raw.includes('[00:')) {
    return raw;
  }
  // 部分接口仍返回 base64，做一次兜底解码
  try {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
    let output = '';
    let buffer = '';
    for (const ch of raw.replace(/[^A-Za-z0-9+/=]/g, '')) {
      buffer += ch;
      while (buffer.length >= 4) {
        const block = buffer.slice(0, 4);
        buffer = buffer.slice(4);
        const n =
          (chars.indexOf(block[0]) << 18) |
          (chars.indexOf(block[1]) << 12) |
          (chars.indexOf((block[2] ?? '=') ) << 6) |
          chars.indexOf(block[3] ?? '=');
        output += String.fromCharCode(
          (n >> 16) & 0xff,
          (n >> 8) & 0xff,
          n & 0xff,
        );
      }
    }
    return decodeURIComponent(escape(output.replace(/\0+$/, '')));
  } catch {
    return raw;
  }
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/\([^)]*\)|（[^）]*）|\[[^\]]*\]/g, '')
    .replace(/[\s\-_·,，.。:：'"!！?？]/g, '');
}

/** 计算候选版本与当前曲目的匹配度（0~100）。 */
export function scoreLyricVersion(
  track: Pick<Track, 'title' | 'artist'>,
  version: LyricVersion,
): number {
  const title = normalize(track.title);
  const artist = normalize(track.artist);
  const candTitle = normalize(version.title);
  const candArtist = normalize(version.artist);
  if (!title || !candTitle) {
    return 0;
  }
  let score = 0;
  if (candTitle === title) {
    score += 60;
  } else if (candTitle.includes(title) || title.includes(candTitle)) {
    score += 40;
  }
  if (artist && artist !== '未知歌手' && candArtist) {
    if (candArtist === artist) {
      score += 40;
    } else if (candArtist.includes(artist) || artist.includes(candArtist)) {
      score += 25;
    }
  }
  // 正规平台词库优先于其余版本
  return score;
}

/** 生成自动匹配关键词：优先「歌名 + 歌手」，再退回「歌名」。 */
export function buildLyricKeywords(
  track: Pick<Track, 'title' | 'artist'>,
): string[] {
  const title = track.title.trim();
  const artist = (track.artist || '').trim();
  const keywords: string[] = [];
  if (title && artist && artist !== '未知歌手') {
    keywords.push(`${title} ${artist}`);
  }
  if (title) {
    keywords.push(title);
  }
  return keywords;
}

/**
 * 自动从网易云 / 酷狗 / QQ 音乐匹配最佳歌词版本。
 * 依次尝试评分最高的几个候选，遇到有有效 LRC 的即返回。
 */
export async function findBestLyricVersion(
  track: Pick<Track, 'title' | 'artist'>,
): Promise<LyricVersionDetail | null> {
  for (const keyword of buildLyricKeywords(track)) {
    const { versions } = await searchLyricVersions(keyword);
    if (versions.length === 0) {
      continue;
    }
    const ranked = versions
      .map(version => ({ version, score: scoreLyricVersion(track, version) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);
    for (const { version, score } of ranked) {
      if (score < 40) {
        break;
      }
      try {
        const lrc = await fetchLyricVersionLrc(version);
        if (lrc.includes('[00:') || lrc.includes('[01:') || lrc.includes('[offset:')) {
          return { ...version, lrc };
        }
      } catch {
        // 换下一个候选
      }
    }
  }
  return null;
}
