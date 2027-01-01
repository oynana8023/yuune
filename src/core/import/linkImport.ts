/**
 * 第三方分享链接导入（酷狗 / 网易云 / QQ 音乐 / 酷我音乐）。
 *
 * 流程：粘贴文本 → 提取 URL → 展开短链（t1.kugou.com / 163cn.tv / url.cn 等）→ 从最终地址解析
 * 平台与歌单/单曲参数 → 调各平台公开接口拉取歌单元数据与歌曲列表 → 返回标准化歌曲，
 * 供音源匹配后导入本地歌单。
 *
 * 签名（逆向自酷狗分享页 @kg_request chunk）：
 *   1. 参数合并默认值 { srcappid:2919, clientver:20000, clienttime, mid, uuid, dfid:- }
 *   2. 按参数名排序后把每个 k=v **直接拼接（无 & 分隔符）**
 *   3. md5(SALT + 拼接串 + SALT)
 * 请求头需携带 mid（kg_mid，客户端指纹，32 位十六进制）与 clienttime / dfid。
 * mid 只用于接口身份标识，随机生成一次并持久化即可。
 */
import { md5 } from './md5';
import { isDurationCompatible } from '../search/relevanceFilter';
import type { OriginPlatform, Track } from '../types';

/** 酷狗 H5 接口固定盐值（来自分享页 @kg_request chunk） */
const KUGOU_SALT = 'NVPh5oo715z5DIWAeQlhMDsWXXQV4hwt';

/** 一次最多拉取的歌单页数（30 首/页 × 10 = 300 首），防御性上限 */
const MAX_PAGES = 10;

export interface SharedSong {
  title: string;
  artist: string;
  /** 歌曲时长（毫秒） */
  durationMs: number;
  /** 酷狗 hash，可用于后续扩展 */
  hash?: string;
  cover?: string;
  /** 导入来源平台，应用内无源时用于兜底唤起原平台 App */
  platform?: OriginPlatform;
  /** 原平台内的歌曲标识（hash / mid / songId / rid） */
  originId?: string;
  /** 原平台歌曲页地址 */
  originalUri?: string;
}

export interface SharedPlaylist {
  kind: 'playlist';
  name: string;
  creator: string;
  cover?: string;
  songs: SharedSong[];
}

export interface SharedSingle {
  kind: 'single';
  name: string;
  creator: string;
  songs: SharedSong[];
}

export type LinkResolveResult =
  | SharedPlaylist
  | SharedSingle
  | { kind: 'unsupported'; reason: string };

type FetchLike = (
  url: string,
  options?: { headers?: Record<string, string> },
) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
  /** 跟随重定向后的最终地址（短链展开依赖它）；测试 mock 可省略 */
  url?: string;
}>;

const H5_UA =
  'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';

const defaultFetch: FetchLike = (url, options) =>
  fetch(url, {
    ...options,
    headers: { 'User-Agent': H5_UA, ...(options?.headers ?? {}) },
  }).then(response => ({
    ok: response.ok,
    status: response.status,
    text: () => response.text(),
    // RN 原生 fetch 会跟随 302 并把最终地址写到 response.url，
    // 之前这里丢弃了它，导致 t1.kugou.com 等短链永远解析不到歌单参数。
    url: response.url || url,
  }));

/** 从粘贴文本里提取第一个 http(s) 链接（酷狗分享文本常夹在文案里） */
export function extractUrl(text: string): string | null {
  // 排除空白、常见中文标点与汉字（分享文案会把链接和中文直接连在一起）
  const match = text.match(
    /https?:\/\/[^\s"'<>）】」，。；！？\u4e00-\u9fff\u3000-\u303f]+/i,
  );
  return match ? match[0] : null;
}

/** 生成一个 kg_mid（32 位十六进制），仅用于接口身份标识 */
export function randomKgMid(): string {
  let out = '';
  for (let i = 0; i < 32; i++) {
    out += Math.floor(Math.random() * 16).toString(16);
  }
  return out;
}

/** 酷狗 H5 签名：排序后 k=v 直接拼接（无 &），md5(SALT + 拼接串 + SALT) */
export function kugouH5Sign(
  extra: Record<string, string | number>,
  ts: number,
  mid: string,
): string {
  const merged: Record<string, string> = {
    srcappid: '2919',
    clientver: '20000',
    clienttime: String(ts),
    mid,
    uuid: String(ts),
    dfid: '-',
  };
  for (const [key, value] of Object.entries(extra)) {
    merged[key] = String(value);
  }
  const keys = Object.keys(merged).sort();
  let raw = KUGOU_SALT;
  for (const key of keys) {
    raw += `${key}=${merged[key]}`;
  }
  raw += KUGOU_SALT;
  return md5(raw);
}

interface KugouRequestInit {
  host: string;
  path: string;
  params: Record<string, string | number>;
  mid: string;
  fetchImpl: FetchLike;
}

async function kugouGet({
  host,
  path,
  params,
  mid,
  fetchImpl,
}: KugouRequestInit): Promise<Record<string, unknown> | null> {
  const ts = Date.now();
  const signature = kugouH5Sign(params, ts, mid);
  // 官方 H5 请求会把签名用的公共参数（srcappid/clientver/clienttime/mid/uuid/dfid）
  // 一并放进 query，服务端按签名串回验；缺了 clientver 会直接报 error clientver。
  const query = new URLSearchParams();
  query.set('srcappid', '2919');
  query.set('clientver', '20000');
  query.set('clienttime', String(ts));
  query.set('mid', mid);
  query.set('uuid', String(ts));
  query.set('dfid', '-');
  for (const [key, value] of Object.entries(params)) {
    query.set(key, String(value));
  }
  query.set('signature', signature);
  const url = `${host}${path}?${query.toString()}`;
  try {
    const response = await fetchImpl(url, {
      headers: { mid, clienttime: String(ts), dfid: '-' },
    });
    if (!response.ok) {
      return null;
    }
    const text = await response.text();
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
}

interface ParsedShare {
  platform: 'kugou' | 'netease' | 'qq' | 'kuwo';
  specialId: string;
  globalCollectionId: string;
  hash: string;
  neteaseId: string;
  neteaseKindHint: 'song' | 'playlist' | '';
  qqPlaylistId: string;
  qqSongMid: string;
  qqKindHint: 'song' | 'playlist' | '';
  kuwoPlaylistId: string;
  kuwoSongId: string;
  kuwoKindHint: 'song' | 'playlist' | '';
}

/** 取 URL hash 里的查询参数（兼容 music.163.com/#/song?id=…、y.qq.com/#type=…） */
function hashQueryOf(parsed: URL): URLSearchParams | null {
  if (!parsed.hash.includes('?') && !parsed.hash.includes('type=')) {
    return null;
  }
  const raw = parsed.hash.startsWith('#?')
    ? parsed.hash.slice(2)
    : parsed.hash.includes('?')
      ? parsed.hash.slice(parsed.hash.indexOf('?') + 1)
      : parsed.hash.slice(1);
  return new URLSearchParams(raw);
}

/** 从展开后的分享页地址解析歌单 / 单曲参数 */
export function parseShareUrl(url: string): ParsedShare | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  const query = parsed.searchParams;
  const empty = {
    specialId: '',
    globalCollectionId: '',
    hash: '',
    neteaseId: '',
    neteaseKindHint: '' as const,
    qqPlaylistId: '',
    qqSongMid: '',
    qqKindHint: '' as const,
    kuwoPlaylistId: '',
    kuwoSongId: '',
    kuwoKindHint: '' as const,
  };
  if (host.endsWith('kugou.com')) {
    const segments = parsed.pathname.split('/').filter(Boolean);
    const last = segments[segments.length - 1] ?? '';
    const specialFromPath =
      /special|collection/i.test(parsed.pathname) && /^\d+$/.test(last) ? last : '';
    return {
      ...empty,
      platform: 'kugou',
      specialId: query.get('specialid') ?? specialFromPath,
      globalCollectionId:
        query.get('global_specialid') ?? query.get('global_collection_id') ?? '',
      hash: query.get('hash') ?? query.get('h1') ?? '',
    };
  }
  // y.music.163.com/m/song?id=…、music.163.com/#/playlist?id=…、163cn.tv 跳转后落地到 music.163.com
  if (host === 'music.163.com' || host.endsWith('.music.163.com') || host.endsWith('163cn.tv')) {
    const pathAndHash = `${parsed.pathname} ${parsed.hash}`;
    let hint: 'song' | 'playlist' | '' = '';
    if (/\b(song|\/song\b)/i.test(pathAndHash)) {
      hint = 'song';
    } else if (/playlist/i.test(pathAndHash)) {
      hint = 'playlist';
    }
    // 网易云老版分享地址形如 music.163.com/#/song?id=123，参数在 hash 里
    const hashQuery = parsed.hash.includes('?')
      ? new URLSearchParams(parsed.hash.slice(parsed.hash.indexOf('?') + 1))
      : null;
    return {
      ...empty,
      platform: 'netease',
      neteaseId: query.get('id') ?? hashQuery?.get('id') ?? '',
      neteaseKindHint: hint,
    };
  }
  // QQ 音乐：y.qq.com/n/ryqq/playlist/<id>、songDetail/<mid>、#type=playlist&id=…、url.cn 短链展开后落地
  if (host === 'qq.com' || host.endsWith('.qq.com')) {
    const hashQuery = hashQueryOf(parsed);
    const cleanPath = parsed.pathname.replace(/\.html$/i, '');
    const segments = cleanPath.split('/').filter(Boolean);
    const last = segments[segments.length - 1] ?? '';
    const isSongPath = /songDetail|playsong|\/song\b/i.test(cleanPath);
    const isPlaylistPath = /playlist|playsquare/i.test(cleanPath);
    const playlistCandidate =
      query.get('id') ??
      query.get('playlistid') ??
      hashQuery?.get('id') ??
      (isPlaylistPath ? last : '') ??
      '';
    const songCandidate =
      query.get('songmid') ??
      hashQuery?.get('songmid') ??
      (isSongPath ? last : '') ??
      '';
    const qqPlaylistId = /^\d+$/.test(playlistCandidate) ? playlistCandidate : '';
    const qqSongMid = /^[A-Za-z0-9]{10,}$/.test(songCandidate) ? songCandidate : '';
    let hint: 'song' | 'playlist' | '' = '';
    if (isSongPath || (qqSongMid && !qqPlaylistId)) {
      hint = 'song';
    } else if (isPlaylistPath || qqPlaylistId) {
      hint = 'playlist';
    }
    return {
      ...empty,
      platform: 'qq',
      qqPlaylistId,
      qqSongMid,
      qqKindHint: hint,
    };
  }
  // 酷我音乐：www.kuwo.cn/playlist_detail/<pid>、m.kuwo.cn/newh5app/playlist_detail/<pid>、?mid=<rid>
  if (host === 'kuwo.cn' || host.endsWith('.kuwo.cn')) {
    const cleanPath = parsed.pathname.replace(/\.html$/i, '');
    const segments = cleanPath.split('/').filter(Boolean);
    const last = segments[segments.length - 1] ?? '';
    const isPlaylistPath = /playlist|collection|bodian/i.test(cleanPath);
    const isSongPath = /song|music/i.test(cleanPath);
    const playlistCandidate =
      query.get('pid') ?? query.get('playlistId') ?? (isPlaylistPath ? last : '');
    const songCandidate =
      query.get('mid') ?? query.get('rid') ?? query.get('musicrid') ?? (isSongPath ? last : '');
    const kuwoPlaylistId = /^\d+$/.test(playlistCandidate ?? '') ? playlistCandidate ?? '' : '';
    const songDigits = /^(?:MUSIC_)?(\d+)$/i.exec(songCandidate ?? '')?.[1] ?? '';
    let hint: 'song' | 'playlist' | '' = '';
    if (isSongPath || (songDigits && !kuwoPlaylistId)) {
      hint = 'song';
    } else if (isPlaylistPath || kuwoPlaylistId) {
      hint = 'playlist';
    }
    return {
      ...empty,
      platform: 'kuwo',
      kuwoPlaylistId,
      kuwoSongId: songDigits,
      kuwoKindHint: hint,
    };
  }
  return null;
}

/** 展开短链：跟随重定向，取最终地址 */
export async function expandShareLink(
  url: string,
  fetchImpl: FetchLike = defaultFetch,
): Promise<string | null> {
  try {
    const response = await fetchImpl(url);
    const finalUrl = response.url || url;
    if (finalUrl !== url) {
      return finalUrl;
    }
    // 兜底：个别运行时拿不到 response.url 时，从落地页 HTML 里找跳转线索
    // （meta refresh / location.replace / 内联参数），避免短链直接判死。
    let body = '';
    try {
      body = await response.text();
    } catch {
      body = '';
    }
    const jump = body.match(
      /(?:https?:)?\/\/[A-Za-z0-9.-]*kugou\.com\/[^\s"'<>]+/,
    );
    if (jump && jump[0].includes('specialid=')) {
      return jump[0].startsWith('//') ? `https:${jump[0]}` : jump[0];
    }
    const special = body.match(/(?:^|[?&])specialid=(\d+)/);
    if (special) {
      const gid = body.match(/global_specialid=([A-Za-z0-9_]+)/);
      const params = [`specialid=${special[1]}`];
      if (gid) {
        params.push(`global_specialid=${gid[1]}`);
      }
      return `https://activity.kugou.com/share/index.html?${params.join('&')}`;
    }
    return finalUrl;
  } catch {
    return null;
  }
}

interface KugouSongItem {
  name?: string;
  singername?: string;
  author_name?: string;
  singerinfo?: { name?: string }[];
  timelen?: number;
  duration?: number;
  hash?: string;
  cover?: string;
}

/** 酷狗歌曲的歌手：优先 singername / singerinfo，取不到再从「歌手 - 歌名」里拆 */
function kugouArtistsOf(item: KugouSongItem): string {
  const direct = String(item.singername ?? item.author_name ?? '').trim();
  if (direct) {
    return direct;
  }
  if (Array.isArray(item.singerinfo)) {
    const joined = item.singerinfo
      .map(entry => String(entry?.name ?? '').trim())
      .filter(Boolean)
      .join(' / ');
    if (joined) {
      return joined;
    }
  }
  return '';
}

/** 酷狗列表接口的 name 常见为「歌手 - 歌名」，拆成标准的两栏 */
function splitKugouName(rawName: string): { title: string; artist: string } {
  const text = rawName.trim();
  const at = text.indexOf(' - ');
  if (at > 0) {
    const left = text.slice(0, at).trim();
    const right = text.slice(at + 3).trim();
    if (left && right) {
      return { title: right, artist: left };
    }
  }
  return { title: text, artist: '' };
}

/** 酷狗封面地址里带 {size} 占位符，替换成可用尺寸否则图片加载不出来 */
function normalizeKugouCover(cover: unknown): string | undefined {
  if (typeof cover !== 'string' || !cover) {
    return undefined;
  }
  return cover.replace('{size}', '400');
}

function toSharedSong(item: KugouSongItem): SharedSong | null {
  const rawName = String(item.name ?? '').trim();
  if (!rawName) {
    return null;
  }
  const knownArtist = kugouArtistsOf(item);
  const split = splitKugouName(rawName);
  const title = split.title || rawName;
  const artist = knownArtist || split.artist;
  const durationMs =
    typeof item.timelen === 'number' && item.timelen > 0
      ? item.timelen
      : typeof item.duration === 'number' && item.duration > 0
        ? item.duration
        : 0;
  const hash = item.hash ?? undefined;
  return {
    title,
    artist,
    durationMs,
    hash,
    cover: normalizeKugouCover(item.cover),
    platform: 'kugou',
    originId: hash,
    originalUri: hash
      ? `https://www.kugou.com/song/#hash=${encodeURIComponent(hash)}`
      : undefined,
  };
}

/** 拉取歌单歌曲列表（分页） */
async function fetchKugouPlaylistSongs(args: {
  globalCollectionId: string;
  specialId: string;
  mid: string;
  fetchImpl: FetchLike;
}): Promise<SharedSong[]> {
  const { globalCollectionId, specialId, mid, fetchImpl } = args;
  const songs: SharedSong[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const payload = await kugouGet({
      host: 'https://pubsongscdn.kugou.com',
      path: '/v2/get_other_list_file',
      params: {
        mid,
        uid: '0',
        appid: '1058',
        token: '',
        type: '0',
        module: 'playlist',
        page: String(page),
        pagesize: '30',
        ...(globalCollectionId
          ? { global_collection_id: globalCollectionId }
          : { specialid: specialId }),
      },
      mid,
      fetchImpl,
    });
    const data = (payload?.data ?? {}) as { info?: KugouSongItem[] };
    const list = Array.isArray(data.info) ? data.info : [];
    for (const item of list) {
      const song = toSharedSong(item);
      if (song) {
        songs.push(song);
      }
    }
    if (list.length < 30) {
      break;
    }
  }
  return songs;
}

/** 查询单曲 hash 信息 */
async function fetchKugouSongByHash(
  hash: string,
  mid: string,
  fetchImpl: FetchLike,
): Promise<SharedSong | null> {
  const payload = await kugouGet({
    host: 'https://m3ws.kugou.com',
    path: '/api/v1/song/get_by_hashs_album',
    params: {
      params: JSON.stringify([{ hash, albumid: 0 }]),
      format: 'jsonp',
    },
    mid,
    fetchImpl,
  });
  const data = payload?.data;
  if (!Array.isArray(data) || data.length === 0) {
    return null;
  }
  const item = data[0] as KugouSongItem & { fileName?: string };
  const song = toSharedSong({
    name: item.fileName ?? item.name,
    singername: item.author_name ?? item.singername,
    singerinfo: item.singerinfo,
    hash: item.hash,
    timelen: item.timelen,
    duration: item.duration,
    cover: item.cover,
  });
  return song;
}

/* ---------------- 网易云音乐 ---------------- */

/** 网易云公开 H5 接口（无需签名，需带 Referer） */
function neteaseGet(
  path: string,
  fetchImpl: FetchLike,
): Promise<Record<string, unknown> | null> {
  return publicH5Get(`https://music.163.com${path}`, 'https://music.163.com/', fetchImpl, 200);
}

/** 把网易云歌曲对象标准化；artists 可能是数组或单个对象 */
function normalizeNeteaseSong(raw: Record<string, unknown>): SharedSong | null {
  const title = String(raw.name ?? '').trim();
  if (!title) {
    return null;
  }
  const artists = Array.isArray(raw.artists)
    ? raw.artists
    : Array.isArray(raw.ar)
      ? raw.ar
      : [];
  const artist = artists
    .map(a => String((a as Record<string, unknown>)?.name ?? '').trim())
    .filter(Boolean)
    .join(' / ');
  const duration = Number(raw.duration ?? raw.dt ?? 0);
  const album = raw.album as Record<string, unknown> | undefined;
  const id = String(raw.id ?? '').trim();
  return {
    title,
    artist: artist || '未知歌手',
    durationMs: Number.isFinite(duration) && duration > 0 ? duration : 0,
    cover: typeof album?.picUrl === 'string' ? album.picUrl : undefined,
    platform: 'netease',
    originId: id || undefined,
    originalUri: id
      ? `https://music.163.com/#/song?id=${encodeURIComponent(id)}`
      : undefined,
  };
}

/** 用 trackIds 批量补拉歌曲（歌单详情 n=100 封顶时的兜底） */
async function fetchNeteaseByIds(
  ids: number[],
  fetchImpl: FetchLike,
): Promise<SharedSong[]> {
  const out: SharedSong[] = [];
  for (let i = 0; i < ids.length; i += 40) {
    const chunk = ids.slice(i, i + 40);
    const data = await neteaseGet(
      `/api/song/detail?ids=${encodeURIComponent('[' + chunk.join(',') + ']')}`,
      fetchImpl,
    );
    const songs = Array.isArray(data?.songs) ? (data.songs as Record<string, unknown>[]) : [];
    for (const raw of songs) {
      const song = normalizeNeteaseSong(raw);
      if (song) {
        out.push(song);
      }
    }
  }
  return out;
}

/** 解析网易云单曲 / 歌单分享链接 */
async function resolveNeteaseShare(
  share: ParsedShare,
  fetchImpl: FetchLike,
): Promise<LinkResolveResult> {
  const id = share.neteaseId;
  if (!/^\d+$/.test(id)) {
    return { kind: 'unsupported', reason: '链接里没有可识别的歌曲或歌单编号' };
  }
  const trySingle = async () => {
    const data = await neteaseGet(
      `/api/song/detail?ids=${encodeURIComponent('[' + id + ']')}`,
      fetchImpl,
    );
    const songs = Array.isArray(data?.songs) ? (data.songs as Record<string, unknown>[]) : [];
    const song = songs[0] ? normalizeNeteaseSong(songs[0]) : null;
    return song;
  };
  if (share.neteaseKindHint === 'song') {
    const song = await trySingle();
    if (song) {
      return { kind: 'single', name: song.title, creator: song.artist, songs: [song] };
    }
  }
  // 歌单详情：n=100 是风控安全上限，超出部分用 trackIds 批量补拉
  const data = await neteaseGet(`/api/v3/playlist/detail?id=${id}&n=100`, fetchImpl);
  const playlist = (data?.playlist ?? {}) as Record<string, unknown>;
  const rawTracks = Array.isArray(playlist.tracks)
    ? (playlist.tracks as Record<string, unknown>[])
    : [];
  let songs = rawTracks.map(normalizeNeteaseSong).filter((x): x is SharedSong => x !== null);
  const trackIds = Array.isArray(playlist.trackIds)
    ? (playlist.trackIds as Record<string, unknown>[])
        .map(item => Number((item as Record<string, unknown>)?.id))
        .filter(n => Number.isFinite(n) && n > 0)
    : [];
  if (trackIds.length > songs.length) {
    const loaded = new Set(rawTracks.map(t => Number(t.id)));
    const rest = trackIds.filter(tid => !loaded.has(tid));
    songs = songs.concat(await fetchNeteaseByIds(rest, fetchImpl));
  }
  if (songs.length > 0) {
    const creator = playlist.creator as Record<string, unknown> | undefined;
    return {
      kind: 'playlist',
      name: String(playlist.name ?? '导入的歌单').trim(),
      creator: String(creator?.nickname ?? '').trim(),
      cover: typeof playlist.coverImgUrl === 'string' ? playlist.coverImgUrl : undefined,
      songs,
    };
  }
  const song = await trySingle();
  if (song) {
    return { kind: 'single', name: song.title, creator: song.artist, songs: [song] };
  }
  return { kind: 'unsupported', reason: '没能读取到这个链接里的歌曲，请检查是否需要登录或重试' };
}

/* ---------------- QQ 音乐 ---------------- */

/** QQ / 酷我公开 H5 接口（无需签名，需带 Referer） */
async function publicH5Get(
  url: string,
  referer: string,
  fetchImpl: FetchLike,
  okCode: number,
): Promise<Record<string, unknown> | null> {
  try {
    const response = await fetchImpl(url, {
      headers: { 'User-Agent': H5_UA, Referer: referer },
    });
    if (!response.ok) {
      return null;
    }
    const parsed = JSON.parse(await response.text()) as Record<string, unknown>;
    return parsed && parsed.code === okCode ? parsed : null;
  } catch {
    return null;
  }
}

/** 把秒级时长转为毫秒（部分平台偶尔直接给毫秒） */
function toDurationMs(value: unknown): number {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n) || n <= 0) {
    return 0;
  }
  return n < 10000 ? Math.round(n * 1000) : Math.round(n);
}

/** 把歌手数组标准化为「歌手 A / 歌手 B」 */
function joinArtists(raw: unknown): string {
  if (Array.isArray(raw)) {
    return raw
      .map(item => String((item as Record<string, unknown>)?.name ?? '').trim())
      .filter(Boolean)
      .join(' / ');
  }
  return String(raw ?? '').trim();
}

/** QQ 音乐歌曲 → 标准歌曲 */
function normalizeQQSong(raw: Record<string, unknown>): SharedSong | null {
  const title = String(raw.title ?? raw.songname ?? '').trim();
  if (!title) {
    return null;
  }
  const album = raw.album as Record<string, unknown> | undefined;
  const mid = String(raw.mid ?? raw.songmid ?? '').trim();
  return {
    title,
    artist: joinArtists(raw.singer) || '未知歌手',
    durationMs: toDurationMs(raw.interval),
    cover: typeof album?.pic === 'string' ? album.pic : undefined,
    platform: 'qq',
    originId: mid || undefined,
    originalUri: mid
      ? `https://y.qq.com/n/ryqq/songDetail/${encodeURIComponent(mid)}`
      : undefined,
  };
}

/** 解析 QQ 音乐歌单 / 单曲分享链接 */
async function resolveQQShare(
  share: ParsedShare,
  fetchImpl: FetchLike,
): Promise<LinkResolveResult> {
  const referer = 'https://y.qq.com/';
  const preferSong = share.qqKindHint === 'song';
  if (preferSong && share.qqSongMid) {
    const data = await publicH5Get(
      `https://c.y.qq.com/v8/fcg-bin/fcg_play_single_song.fcg?songmid=${encodeURIComponent(share.qqSongMid)}&format=json&platform=yqq.json`,
      referer,
      fetchImpl,
      0,
    );
    const list = Array.isArray(data?.data) ? (data.data as Record<string, unknown>[]) : [];
    const song = list[0] ? normalizeQQSong(list[0]) : null;
    if (song) {
      return { kind: 'single', name: song.title, creator: song.artist, songs: [song] };
    }
  }
  if (share.qqPlaylistId) {
    const fetchPlaylist = (n: number) =>
      publicH5Get(
        `https://c.y.qq.com/v8/fcg-bin/fcg_v8_playlist_cp.fcg?id=${encodeURIComponent(share.qqPlaylistId)}&format=json&platform=yqq.json&n=${n}`,
        referer,
        fetchImpl,
        0,
      );
    let payload = await fetchPlaylist(100);
    const firstData = (payload?.data ?? {}) as Record<string, unknown>;
    const cdlist = Array.isArray(firstData.cdlist)
      ? (firstData.cdlist as Record<string, unknown>[])
      : [];
    let cd = cdlist[0];
    let rawSongs = Array.isArray(cd?.songlist)
      ? (cd.songlist as Record<string, unknown>[])
      : [];
    // 大歌单在 n=100 可能被截断，放宽一次上限补齐
    if (
      cd &&
      Number(cd.total_song_num ?? 0) > rawSongs.length &&
      rawSongs.length >= 100
    ) {
      payload = await fetchPlaylist(1000);
      const retryData = (payload?.data ?? {}) as Record<string, unknown>;
      const retryList = Array.isArray(retryData.cdlist)
        ? (retryData.cdlist as Record<string, unknown>[])
        : [];
      cd = retryList[0] ?? cd;
      rawSongs = Array.isArray(cd?.songlist)
        ? (cd.songlist as Record<string, unknown>[])
        : rawSongs;
    }
    const songs = rawSongs.map(normalizeQQSong).filter((x): x is SharedSong => x !== null);
    if (songs.length > 0) {
      return {
        kind: 'playlist',
        name: String(cd?.dissname ?? '导入的歌单').trim(),
        creator: String(cd?.nickname ?? '').trim(),
        cover: typeof cd?.logo === 'string' ? cd.logo : undefined,
        songs,
      };
    }
  }
  if (share.qqSongMid) {
    const data = await publicH5Get(
      `https://c.y.qq.com/v8/fcg-bin/fcg_play_single_song.fcg?songmid=${encodeURIComponent(share.qqSongMid)}&format=json&platform=yqq.json`,
      referer,
      fetchImpl,
      0,
    );
    const list = Array.isArray(data?.data) ? (data.data as Record<string, unknown>[]) : [];
    const song = list[0] ? normalizeQQSong(list[0]) : null;
    if (song) {
      return { kind: 'single', name: song.title, creator: song.artist, songs: [song] };
    }
  }
  return { kind: 'unsupported', reason: '没能读取到这个 QQ 音乐链接里的歌曲，请重试' };
}

/* ---------------- 酷我音乐 ---------------- */

/** 酷我歌曲 → 标准歌曲（duration 单位为秒） */
function normalizeKuwoSong(raw: Record<string, unknown>): SharedSong | null {
  const title = String(raw.name ?? '').trim();
  if (!title) {
    return null;
  }
  const rid = String(raw.rid ?? raw.mid ?? '')
    .trim()
    .replace(/^MUSIC_/i, '');
  return {
    title,
    artist: String(raw.artist ?? '').trim() || '未知歌手',
    durationMs: toDurationMs(raw.duration),
    cover: typeof raw.pic === 'string' ? raw.pic : undefined,
    platform: 'kuwo',
    originId: rid || undefined,
    originalUri: rid
      ? `https://www.kuwo.cn/play_detail/${encodeURIComponent(rid)}`
      : undefined,
  };
}

/** 解析酷我音乐歌单 / 单曲分享链接 */
async function resolveKuwoShare(
  share: ParsedShare,
  fetchImpl: FetchLike,
): Promise<LinkResolveResult> {
  const referer = 'https://www.kuwo.cn/';
  const get = (path: string) =>
    publicH5Get(`https://wapi.kuwo.cn${path}`, referer, fetchImpl, 200);
  if (share.kuwoKindHint === 'song' && share.kuwoSongId) {
    const payload = await get(`/api/www/music/musicInfo?mid=${encodeURIComponent(share.kuwoSongId)}`);
    const song = payload?.data
      ? normalizeKuwoSong(payload.data as Record<string, unknown>)
      : null;
    if (song) {
      return { kind: 'single', name: song.title, creator: song.artist, songs: [song] };
    }
  }
  if (share.kuwoPlaylistId) {
    const songs: SharedSong[] = [];
    const seen = new Set<string>();
    let meta: Record<string, unknown> = {};
    let total = 0;
    for (let page = 1; page <= MAX_PAGES; page++) {
      const payload = await get(
        `/api/www/playlist/playListInfo?pid=${encodeURIComponent(share.kuwoPlaylistId)}&pn=${page}&rn=100`,
      );
      const data = (payload?.data ?? {}) as Record<string, unknown>;
      if (page === 1) {
        meta = data;
        total = Number(data.total ?? 0);
      }
      const list = Array.isArray(data.musicList)
        ? (data.musicList as Record<string, unknown>[])
        : [];
      for (const item of list) {
        const song = normalizeKuwoSong(item);
        if (song) {
          const key = `${song.title}|${song.artist}|${song.durationMs}`;
          if (!seen.has(key)) {
            seen.add(key);
            songs.push(song);
          }
        }
      }
      if (list.length < 100 || (total > 0 && songs.length >= total)) {
        break;
      }
    }
    if (songs.length > 0) {
      return {
        kind: 'playlist',
        name: String(meta.name ?? '导入的歌单').trim(),
        creator: String(meta.uname ?? meta.userName ?? '').trim(),
        cover: typeof meta.img === 'string' ? meta.img : undefined,
        songs,
      };
    }
  }
  if (share.kuwoSongId) {
    const payload = await get(`/api/www/music/musicInfo?mid=${encodeURIComponent(share.kuwoSongId)}`);
    const song = payload?.data
      ? normalizeKuwoSong(payload.data as Record<string, unknown>)
      : null;
    if (song) {
      return { kind: 'single', name: song.title, creator: song.artist, songs: [song] };
    }
  }
  return { kind: 'unsupported', reason: '没能读取到这个酷我音乐链接里的歌曲，请重试' };
}

/**
 * 解析第三方分享链接：酷狗 / 网易云 / QQ 音乐 / 酷我音乐（歌单 / 单曲）。
 * 返回标准化结果；不支持的链接（非支持平台、缺参数）返回 kind:'unsupported'，
 * 由 UI 给出明确文案，绝不静默失败。
 */
export async function resolveShareLink(
  input: string,
  fetchImpl: FetchLike = defaultFetch,
  mid: string = randomKgMid(),
): Promise<LinkResolveResult> {
  const url = extractUrl(input);
  if (!url) {
    return { kind: 'unsupported', reason: '没有识别到链接，请粘贴包含网址的完整文本' };
  }
  const expanded = await expandShareLink(url, fetchImpl);
  if (!expanded) {
    return { kind: 'unsupported', reason: '链接无法访问，请检查网络后重试' };
  }
  const share = parseShareUrl(expanded);
  if (!share) {
    return { kind: 'unsupported', reason: '暂时只支持酷狗、网易云、QQ 音乐、酷我音乐分享链接' };
  }
  if (share.platform === 'netease') {
    return resolveNeteaseShare(share, fetchImpl);
  }
  if (share.platform === 'qq') {
    return resolveQQShare(share, fetchImpl);
  }
  if (share.platform === 'kuwo') {
    return resolveKuwoShare(share, fetchImpl);
  }

  if (share.specialId || share.globalCollectionId) {
    const meta = share.specialId
      ? await kugouGet({
          host: 'https://mobiles.kugou.com',
          path: '/v5/special/info_v2',
          params: {
            specialid: share.specialId,
            global_specialid: share.globalCollectionId,
            sign: 'h5',
          },
          mid,
          fetchImpl,
        })
      : null;
    const data = (meta?.data ?? {}) as Record<string, unknown>;
    const songs = await fetchKugouPlaylistSongs({
      globalCollectionId: share.globalCollectionId,
      specialId: share.specialId,
      mid,
      fetchImpl,
    });
    if (songs.length === 0) {
      return { kind: 'unsupported', reason: '这个链接里的歌单是空的，或暂时无法读取' };
    }
    return {
      kind: 'playlist',
      name: String(data.specialname ?? data.name ?? '导入的歌单').trim(),
      creator: String(data.nickname ?? '').trim(),
      cover: normalizeKugouCover(data.imgurl),
      songs,
    };
  }

  if (share.hash) {
    const song = await fetchKugouSongByHash(share.hash, mid, fetchImpl);
    if (!song) {
      return { kind: 'unsupported', reason: '没能读取这首歌的信息，请重试' };
    }
    return { kind: 'single', name: song.title, creator: song.artist, songs: [song] };
  }

  return { kind: 'unsupported', reason: '这个分享链接里没有可识别的歌曲或歌单' };
}

/* ---------------- 音源匹配评分 ---------------- */

/** 归一化标题 / 歌手：去括号附注（Live、现场、feat 等）、标点与空白，转小写 */
export function normalizeForMatch(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[（(【[].*?[）)】\]]/g, '')
    .replace(/feat\.?|ft\.?|live|现场版?|伴奏|remix|cover/g, '')
    .replace(/[\s:：·・\-—_/~,,，。.、'’"“”!？?]+/g, '')
    .trim();
}

/** 字符二元组 Jaccard 相似度，对中文友好且不依赖分词 */
function bigramSimilarity(a: string, b: string): number {
  if (!a || !b) {
    return 0;
  }
  if (a === b) {
    return 1;
  }
  const grams = (str: string) => {
    const set = new Set<string>();
    for (let i = 0; i < str.length - 1; i++) {
      set.add(str.slice(i, i + 2));
    }
    return set;
  };
  const setA = grams(a);
  const setB = grams(b);
  if (setA.size === 0 || setB.size === 0) {
    return a === b ? 1 : 0;
  }
  let inter = 0;
  setA.forEach(gram => {
    if (setB.has(gram)) {
      inter += 1;
    }
  });
  return (2 * inter) / (setA.size + setB.size);
}

/** 时长误差在 5 秒内视为同一版本 */
export const DURATION_TOLERANCE_MS = 5000;
/** 时长误差超过 15 秒视为不同版本（或含大段片头片尾），直接排除 */
export const DURATION_REJECT_MS = 15000;

/** 时长相似度：差 ≤5s 记满分，5~15s 线性递减，超过 15s 记 0 */
export function durationSimilarity(aMs: number, bMs: number): number {
  if (!aMs || !bMs) {
    return 0.4; // 有一方没有时长：给中性偏低的分，不直接判死
  }
  const diff = Math.abs(aMs - bMs);
  if (diff <= DURATION_TOLERANCE_MS) {
    return 1;
  }
  if (diff >= DURATION_REJECT_MS) {
    return 0;
  }
  return 1 - (diff - DURATION_TOLERANCE_MS) / (DURATION_REJECT_MS - DURATION_TOLERANCE_MS);
}

/**
 * 宽松归一化：只去掉空白与标点、转小写，保留括号里的内容。
 * 用于判断歌手名是否出现在候选的整段文本里（标题 / 标签 / 简介 / UP主名）。
 */
function normalizeLoose(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[\s:：·・\-—_/~,，。.、'’"“”!！?？|｜()（）【】[]《》]+/g, '');
}

/**
 * 候选可检索文本：标题、歌手、原始标题、UP 主名、标签、简介，以及详情页摊平的其它文字字段。
 * B 站音源的 artist 是 UP 主名而非演唱者，真正歌手往往写在标题/标签/简介里，
 * 这些字段在插件运行时被摊平进 track.raw，这里聚起来交给匹配评分与换源候选排序。
 */
const RAW_SKIP_KEYS = /^(id|bvid|aid|cid|_cid|artwork|cover|uri|url|headers|pluginRaw)$/i;

export function candidateExtra(track: Track): string {
  const raw = track.raw ?? {};
  const parts: string[] = [track.title, track.artist];
  for (const [key, value] of Object.entries(raw)) {
    if (RAW_SKIP_KEYS.test(key) || typeof value !== 'string' || !value) {
      continue;
    }
    parts.push(value.slice(0, 600));
  }
  return parts.join(' ').slice(0, 3000);
}

export interface MatchCandidateInfo {
  title: string;
  artist: string;
  durationMs?: number;
  /**
   * 候选的可检索文本：原始标题、标签、简介、UP主名等。
   * UGC 音源（如 B 站）的 artist 字段是 UP 主名而非演唱者，
   * 真实歌手通常写在标题、标签或简介里，需要靠这段文本兜底判断。
   */
  extra?: string;
}

export interface MatchScore<T extends MatchCandidateInfo = MatchCandidateInfo> {
  candidate: T;
  score: number;
  titleSim: number;
  artistSim: number;
  durationSim: number;
  /** 候选带有的「版本 / 翻唱 / 伴奏」等标记造成的扣分 */
  versionPenalty: number;
  /** 候选是翻唱 / 伴奏 / 纯音乐 / 变速等衍生版本，而查询本身并没有要求该版本 */
  derivative: boolean;
}

interface VersionTagRule {
  tag: string;
  pattern: RegExp;
  strong: boolean;
}

/**
 * 版本 / 衍生形态标记。只扫描标题，不扫描简介：
 * 简介里出现「翻唱」「原唱」等字样太常见（原唱信息、搬运说明），容易误伤；
 * 标题里的「翻唱 / 伴奏 / 钢琴版 / DJ版」则几乎可以确定视频版本。
 */
const VERSION_TAG_RULES: VersionTagRule[] = [
  { tag: 'cover', pattern: /翻唱|翻自|cover|改编版?|填词版?|歪唱/i, strong: true },
  {
    tag: 'accompaniment',
    pattern: /伴奏|消音|纯伴奏|卡拉\s*ok|ktv|去人声|无人声/i,
    strong: true,
  },
  {
    tag: 'instrumental',
    pattern:
      /纯音乐|钢琴|吉他|指弹|弹唱|尤克里里|古筝|二胡|小提琴|八音盒|口琴|萨克斯|笛子|架子鼓|remix\.?instrumental/i,
    strong: true,
  },
  {
    tag: 'voice',
    pattern: /女声|男声|童声|童音|合唱|对唱|烟嗓|戏腔|萝莉音|御姐音|少年音/i,
    strong: true,
  },
  { tag: 'remix', pattern: /\bdj\b|dj版|电音|remix|混音|串烧|舞曲/i, strong: true },
  {
    tag: 'speed',
    pattern: /加速|降调|升调|变速|slow(?:ed)?|sped\s*up|reverb|8d|(?:\d\.\d)x|倍速/i,
    strong: true,
  },
  {
    tag: 'snippet',
    pattern: /片段|试听|铃声|高潮版|副歌|教学|教程|曲谱|简谱/i,
    strong: true,
  },
  { tag: 'live', pattern: /\blive\b|现场|演唱会|音乐节|livehouse/i, strong: false },
  { tag: 'remaster', pattern: /remaster|重制|母带/i, strong: false },
];

export function extractVersionTags(title: string): string[] {
  const text = String(title || '');
  if (!text) {
    return [];
  }
  const tags: string[] = [];
  for (const rule of VERSION_TAG_RULES) {
    if (rule.pattern.test(text)) {
      tags.push(rule.tag);
    }
  }
  return tags;
}

export interface VersionTagAnalysis {
  /** 候选比查询多出来的强标记（翻唱 / 伴奏 / 钢琴 / 女声等） */
  strongExtra: string[];
  /** 候选比查询多出来的弱标记（Live / 重制） */
  weakExtra: string[];
  penalty: number;
  derivative: boolean;
}

/**
 * 比较查询标题与候选标题的版本标记：
 * 「时长一样 + 简介里有原唱名字」的翻唱视频过去会被判成原唱，这里把候选标题里
 * 多出来的翻唱 / 伴奏 / 纯音乐 / 变速等标记作为强制扣分项；查询本身就要翻唱
 * 或伴奏（查询标题里也带同样标记）时不扣分，保留用户主动找版本的能力。
 */
export function analyzeVersionTags(
  sharedTitle: string,
  candidateTitle: string,
): VersionTagAnalysis {
  const sharedTags = new Set(extractVersionTags(sharedTitle));
  const strongExtra = extractVersionTags(candidateTitle).filter(tag => {
    if (sharedTags.has(tag)) {
      return false;
    }
    const rule = VERSION_TAG_RULES.find(item => item.tag === tag);
    return Boolean(rule?.strong);
  });
  const weakExtra = extractVersionTags(candidateTitle).filter(tag => {
    if (sharedTags.has(tag)) {
      return false;
    }
    const rule = VERSION_TAG_RULES.find(item => item.tag === tag);
    return Boolean(rule && !rule.strong);
  });
  const penalty = Math.min(
    0.55,
    strongExtra.length * 0.32 + weakExtra.length * 0.12,
  );
  return {
    strongExtra,
    weakExtra,
    penalty,
    derivative: strongExtra.length > 0,
  };
}

/**
 * 标题相似度：二元组相似度之外，再看包含关系。
 * UGC 音源的标题常写成「歌手 歌名」「歌手 - 歌名 高音质」，归一化后歌名是候选标题的子串，
 * 纯二元组相似度会把这种正确结果压到 0.5 以下，因此包含时按长度余量给 0.84~0.97。
 */
export function titleSimilarity(sharedTitle: string, candTitle: string): number {
  if (!sharedTitle || !candTitle) {
    return 0;
  }
  if (sharedTitle === candTitle) {
    return 1;
  }
  const sim = bigramSimilarity(sharedTitle, candTitle);
  if (sharedTitle.length >= 2 && candTitle.includes(sharedTitle)) {
    const extra = candTitle.length - sharedTitle.length;
    return Math.max(sim, Math.min(0.97, 0.94 - extra * 0.025));
  }
  if (
    candTitle.length >= 2 &&
    sharedTitle.includes(candTitle) &&
    candTitle.length >= sharedTitle.length * 0.5
  ) {
    return Math.max(sim, 0.7);
  }
  return sim;
}

/**
 * 歌手相似度：候选的任意文本里出现查询歌手名即视为命中。
 * B 站等 UGC 音源的 artist 是 UP 主名（「音乐搬运工」），不能拿它和原唱比对；
 * 查不到歌手名时给中性偏低的 0.4，不因为「歌手对不上」直接否掉一个标题、时长都对的结果。
 */
export function artistSimilarity(
  sharedArtist: string,
  candArtist: string,
  extraText: string,
): number {
  if (!sharedArtist) {
    return 0.4;
  }
  const haystack = normalizeLoose(`${extraText} ${candArtist}`);
  if (sharedArtist.length >= 2 && haystack.includes(sharedArtist)) {
    return 1;
  }
  if (!candArtist) {
    return 0.4;
  }
  const sim = bigramSimilarity(sharedArtist, candArtist);
  return sim >= 0.6 ? sim : 0.4;
}

/** 对候选做加权评分：标题 0.45 / 歌手 0.25 / 时长 0.3（时长为关键项，5 秒内满分） */
export function scoreCandidate<T extends MatchCandidateInfo>(
  shared: MatchCandidateInfo,
  candidate: T,
): MatchScore<T> {
  const sharedTitle = normalizeForMatch(shared.title);
  const candTitle = normalizeForMatch(candidate.title);
  const titleSim = titleSimilarity(sharedTitle, candTitle);
  const sharedArtist = normalizeForMatch(shared.artist);
  const candArtist = normalizeForMatch(candidate.artist);
  const artistSim = artistSimilarity(
    sharedArtist,
    candArtist,
    candidate.extra ?? '',
  );
  const durationSim = durationSimilarity(shared.durationMs ?? 0, candidate.durationMs ?? 0);
  const tagInfo = analyzeVersionTags(shared.title, candidate.title);
  const rawScore = titleSim * 0.45 + artistSim * 0.25 + durationSim * 0.3;
  const score = Math.max(0, rawScore - tagInfo.penalty);
  return {
    candidate,
    score,
    titleSim,
    artistSim,
    durationSim,
    versionPenalty: tagInfo.penalty,
    derivative: tagInfo.derivative,
  };
}

export interface MatchResult<T extends MatchCandidateInfo> {
  best: T | null;
  score: number;
  /** auto：可直接导入；review：需用户确认；none：无候选 */
  status: 'auto' | 'review' | 'none';
  ranked: MatchScore[];
}

/**
 * 从候选里挑最佳匹配。
 * auto 门槛：总分 ≥0.82 且标题相似度 ≥0.82；否则标记为待定，
 * 宁可多让用户点一次，也不把《晴天》匹配成《晴天 (摇滚版)》。
 */
export function matchSharedSong<T extends MatchCandidateInfo>(
  shared: MatchCandidateInfo,
  candidates: T[],
): MatchResult<T> {
  // 红线规则：时长超出统一容差的候选概率上不是同一首歌，直接排除，
  // 不再进入「人工确认」让用户从一堆不相干的候选里挑。
  const eligible = candidates.filter(candidate =>
    isDurationCompatible(shared.durationMs, candidate.durationMs),
  );
  if (eligible.length === 0) {
    return { best: null, score: 0, status: 'none', ranked: [] };
  }
  const ranked = eligible
    .map(candidate => scoreCandidate(shared, candidate))
    .sort((a, b) => b.score - a.score);
  const top = ranked[0];
  const auto = top.score >= 0.82 && top.titleSim >= 0.82;
  return {
    best: top.candidate,
    score: top.score,
    status: auto ? 'auto' : 'review',
    ranked,
  };
}
