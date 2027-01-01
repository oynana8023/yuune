import type { PluginSearchGroup } from '../search/searchAll';
import type { Track } from '../types';
import { isNoiseCandidate } from '../search/relevanceFilter';
import {
  DURATION_REJECT_MS,
  candidateExtra,
  matchSharedSong,
} from './linkImport';

export interface PendingQuery {
  title: string;
  artist: string;
  /** 毫秒 */
  durationMs?: number;
}

export type SearchPlugins = (
  keyword: string,
  page?: number,
) => Promise<PluginSearchGroup[]>;

/** 待匹配失败原因：播放器据此决定是跳过这一首还是停下来提示 */
export type PendingResolveCode =
  | 'PENDING_NOT_FOUND'
  | 'PENDING_NO_SOURCE'
  | 'PENDING_SEARCH_FAILED';

/** 带错误码的待匹配异常（避免用中文文案做流程判断） */
export function pendingResolveError(
  code: PendingResolveCode,
  message: string,
): Error & { code: PendingResolveCode } {
  const error = new Error(message) as Error & { code: PendingResolveCode };
  error.code = code;
  return error;
}

export function pendingErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') {
    return undefined;
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}

/**
 * 待匹配曲目匹配成功后回填：沿用原 id，保留导入时的歌名/歌手/专辑，
 * 只取音源的播放地址与关联信息，避免歌单被 UGC 视频标题覆盖。
 */
export function applyPendingResolution(pending: Track, resolved: Track): Track {
  // 导入平台自带的封面是真实专辑/歌单封面，B 站等 UGC 音源搜索结果常不带封面，
  // 不能直接让 resolved 的空 artworkUri 把它抹掉；保留原始封面供展示层回退。
  const originCoverUri = pending.originCoverUri || pending.artworkUri;
  return {
    ...resolved,
    id: pending.id,
    title: pending.title || resolved.title,
    artist: pending.artist || resolved.artist,
    album: pending.album || resolved.album,
    artworkUri: resolved.artworkUri || originCoverUri,
    originCoverUri,
    resolved: true,
    resolvedAt: resolved.resolvedAt ?? Date.now(),
    // 保留导入来源：即使已匹配到应用内音源，用户仍可一键回原平台播放；
    // originalUri 是插件「解析前地址」，回填后清空以免污染后续重解析。
    originPlatform: pending.originPlatform,
    originId: pending.originId,
    originalUri: '',
  };
}

/** 时长误差 15 秒以上的候选直接排除；任一方没有时长则不排除 */
function withinDuration(query: PendingQuery, track: Track): boolean {
  if (!query.durationMs || track.duration <= 0) {
    return true;
  }
  return Math.abs(track.duration - query.durationMs) <= DURATION_REJECT_MS;
}

/**
 * 搜索前清理歌名里的版本词与括号内容：导入歌单的歌名常带
 * 「(Live)」「【无损】」「DJ版」等修饰，第三方音源未必收录同款写法，
 * 清理后再搜能显著提高命中概率。保留正文，只删修饰。
 */
export function cleanTitleForSearch(title: string): string {
  // 括号内容几乎都是版本 / 修饰说明，整段去掉
  const withoutBrackets = title
    .replace(/[【〔[][^】〕\]]*[】〕\]]/g, ' ')
    .replace(/[（(<][^）)>]*[）)>]/g, ' ');
  // 常见版本词（含组合形式）出现在结尾时删除
  const versionWords = [
    'live',
    'remix',
    'cover',
    '伴奏',
    '纯音乐',
    '现场版',
    'dj版',
    'dj',
    'remaster',
    'cover版',
    '翻唱',
    'cover自',
    '高音质',
    '无损',
    '完整版',
    '原版',
    'mv版',
  ];
  let cleaned = withoutBrackets;
  for (const word of versionWords) {
    const pattern = new RegExp(
      `[\\s·\\-–—_]*${word}[\\s·\\-–—_]*$`,
      'i',
    );
    cleaned = cleaned.replace(pattern, ' ');
  }
  return cleaned.replace(/\s+/g, ' ').trim();
}

/**
 * 匹配搜索的降级关键词序列：同一首歌换着关键词多搜几轮，
 * 每一轮都会在所有已启用音源里找，谁先命中就用谁。
 */
export function pendingKeywordVariants(query: PendingQuery): string[] {
  const title = query.title.trim();
  const artist = query.artist.trim();
  // 没有歌名就无法判定「是不是这首歌」，搜了也会被评分门槛挡掉，直接不搜
  if (!title) {
    return [];
  }
  const variants: string[] = [];
  const push = (keyword: string) => {
    const trimmed = keyword.replace(/\s+/g, ' ').trim();
    if (trimmed && !variants.includes(trimmed)) {
      variants.push(trimmed);
    }
  };
  // 1. 歌名 + 歌手：最精确
  push(`${title} ${artist}`);
  // 2. 只搜歌名：歌手名写法不同（音译 / 昵称）时靠时长与标题兜底
  push(title);
  // 3. 清理版本词后的歌名：导入歌名带 Live / DJ版 等修饰时
  push(cleanTitleForSearch(title));
  return variants;
}

/** 从一组候选里按评分挑出可直接播放的曲目；没有合格的就返回 null */
function pickBest(query: PendingQuery, tracks: Track[]): Track | null {
  // 红线规则：先剔除有声书 / 播客 / 分集连载等噪音，再按时长与评分筛选
  const playable = tracks.filter(
    track =>
      !isNoiseCandidate({
        title: track.title,
        artist: track.artist,
        durationSec: track.duration > 0 ? track.duration : undefined,
      }) && withinDuration(query, track),
  );
  if (playable.length === 0) {
    return null;
  }
  const candidates = playable.map(track => ({
    track,
    title: track.title,
    artist: track.artist,
    durationMs: track.duration > 0 ? track.duration : undefined,
    extra: candidateExtra(track),
  }));
  const match = matchSharedSong(
    {
      title: query.title,
      artist: query.artist,
      durationMs: query.durationMs,
    },
    candidates,
  );
  // 标题都不沾边或分数过低则宁可提示未找到也不播错歌；
  // 候选是翻唱 / 伴奏 / 纯音乐 / 变速等衍生版本（而查询本身不是）时也直接拒绝，
  // 避免「时长刚好一样、简介里提到原唱名」的翻唱被误判成原唱。
  const top = match.ranked[0];
  if (
    !match.best ||
    !top ||
    match.score < 0.45 ||
    top.titleSim < 0.5 ||
    top.derivative
  ) {
    return null;
  }
  return match.best.track;
}

/** 播放待匹配曲目时自动挑最佳音源：直接返回可播放曲目，不再要求用户逐首确认。 */
export async function matchPendingTrack(
  query: PendingQuery,
  searchPlugins: SearchPlugins,
): Promise<Track | null> {
  const search = async (kw: string, page: number): Promise<Track[]> => {
    try {
      const groups = await searchPlugins(kw, page);
      return groups.flatMap(group => group.tracks);
    } catch {
      return [];
    }
  };
  // 逐个关键词变体尝试：每个变体先看第一页，有结果但不合格再翻第二页；
  // 该变体毫无结果时直接换下一个变体，避免把搜索次数浪费在死词上
  for (const keyword of pendingKeywordVariants(query)) {
    const tracks = await search(keyword, 1);
    const first = pickBest(query, tracks);
    if (first) {
      return first;
    }
    if (tracks.length === 0) {
      continue;
    }
    const more = await search(keyword, 2);
    const found = pickBest(query, [...tracks, ...more]);
    if (found) {
      return found;
    }
  }
  return null;
}
