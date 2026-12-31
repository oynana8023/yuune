/**
 * 第三方分享链接导入（酷狗 / 网易云音乐）。
 *
 * 流程：粘贴文本 → 提取 URL → 展开短链（t1.kugou.com / 163cn.tv 等）→ 从最终地址解析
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
) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

const defaultFetch: FetchLike = (url, options) =>
  fetch(url, options).then(response => ({
    ok: response.ok,
    status: response.status,
    text: () => response.text(),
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
  const query = new URLSearchParams();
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
  platform: 'kugou' | 'netease';
  specialId: string;
  globalCollectionId: string;
  hash: string;
  neteaseId: string;
  neteaseKindHint: 'song' | 'playlist' | '';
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
  };
  if (host.endsWith('kugou.com')) {
    return {
      ...empty,
      platform: 'kugou',
      specialId: query.get('specialid') ?? '',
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
  return null;
}

/** 展开短链：跟随重定向，取最终地址 */
export async function expandShareLink(
  url: string,
  fetchImpl: FetchLike = defaultFetch,
): Promise<string | null> {
  try {
    const response = await fetchImpl(url);
    const finalUrl =
      ((response as unknown as { url?: string }).url as string) || url;
    return finalUrl;
  } catch {
    return null;
  }
}

interface KugouSongItem {
  name?: string;
  singername?: string;
  author_name?: string;
  timelen?: number;
  duration?: number;
  hash?: string;
  cover?: string;
}

function toSharedSong(item: KugouSongItem): SharedSong | null {
  const title = String(item.name ?? '').trim();
  if (!title) {
    return null;
  }
  const artist = String(
    item.singername ?? item.author_name ?? '',
  ).trim();
  const durationMs =
    typeof item.timelen === 'number' && item.timelen > 0
      ? item.timelen
      : typeof item.duration === 'number' && item.duration > 0
        ? item.duration
        : 0;
  return {
    title,
    artist,
    durationMs,
    hash: item.hash ?? undefined,
    cover: item.cover ?? undefined,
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
    hash: item.hash,
    timelen: item.timelen,
    duration: item.duration,
  });
  return song;
}

/* ---------------- 网易云音乐 ---------------- */

/** 网易云公开 H5 接口（无需签名，需带 Referer） */
async function neteaseGet(
  path: string,
  fetchImpl: FetchLike,
): Promise<Record<string, unknown> | null> {
  try {
    const response = await fetchImpl(`https://music.163.com${path}`, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36',
        Referer: 'https://music.163.com/',
      },
    });
    if (!response.ok) {
      return null;
    }
    const parsed = JSON.parse(await response.text()) as Record<string, unknown>;
    return parsed && typeof parsed.code !== 'undefined' && parsed.code !== 200
      ? null
      : parsed;
  } catch {
    return null;
  }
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
  return {
    title,
    artist: artist || '未知歌手',
    durationMs: Number.isFinite(duration) && duration > 0 ? duration : 0,
    cover: typeof album?.picUrl === 'string' ? album.picUrl : undefined,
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

/**
 * 解析第三方分享链接：酷狗（歌单 / 单曲）与网易云音乐（歌单 / 单曲）。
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
    return { kind: 'unsupported', reason: '暂时只支持酷狗、网易云音乐分享链接' };
  }
  if (share.platform === 'netease') {
    return resolveNeteaseShare(share, fetchImpl);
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
      cover: typeof data.imgurl === 'string' ? data.imgurl : undefined,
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

/** 时长相似度：差 ≤2s 记满分，差距越大越低，超过 15s 记 0 */
export function durationSimilarity(aMs: number, bMs: number): number {
  if (!aMs || !bMs) {
    return 0.4; // 有一方没有时长：给中性偏低的分，不直接判死
  }
  const diff = Math.abs(aMs - bMs) / 1000;
  if (diff <= 2) {
    return 1;
  }
  if (diff >= 15) {
    return 0;
  }
  return 1 - (diff - 2) / 13;
}

export interface MatchCandidateInfo {
  title: string;
  artist: string;
  durationMs?: number;
}

export interface MatchScore<T extends MatchCandidateInfo = MatchCandidateInfo> {
  candidate: T;
  score: number;
  titleSim: number;
  artistSim: number;
  durationSim: number;
}

/** 对候选做加权评分：标题 0.55 / 歌手 0.25 / 时长 0.2 */
export function scoreCandidate<T extends MatchCandidateInfo>(
  shared: MatchCandidateInfo,
  candidate: T,
): MatchScore<T> {
  const sharedTitle = normalizeForMatch(shared.title);
  const candTitle = normalizeForMatch(candidate.title);
  const titleSim = bigramSimilarity(sharedTitle, candTitle);
  const sharedArtist = normalizeForMatch(shared.artist);
  const candArtist = normalizeForMatch(candidate.artist);
  let artistSim: number;
  if (!sharedArtist || !candArtist) {
    artistSim = 0.35;
  } else {
    artistSim = bigramSimilarity(sharedArtist, candArtist);
  }
  const durationSim = durationSimilarity(shared.durationMs ?? 0, candidate.durationMs ?? 0);
  const score = titleSim * 0.55 + artistSim * 0.25 + durationSim * 0.2;
  return { candidate, score, titleSim, artistSim, durationSim };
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
 * auto 门槛：总分 ≥0.78 且标题相似度 ≥0.82；否则进入人工确认，
 * 宁可多让用户点一次，也不把《晴天》匹配成《晴天 (摇滚版)》。
 */
export function matchSharedSong<T extends MatchCandidateInfo>(
  shared: MatchCandidateInfo,
  candidates: T[],
): MatchResult<T> {
  if (candidates.length === 0) {
    return { best: null, score: 0, status: 'none', ranked: [] };
  }
  const ranked = candidates
    .map(candidate => scoreCandidate(shared, candidate))
    .sort((a, b) => b.score - a.score);
  const top = ranked[0];
  const auto = top.score >= 0.78 && top.titleSim >= 0.82;
  return {
    best: top.candidate,
    score: top.score,
    status: auto ? 'auto' : 'review',
    ranked,
  };
}
