/**
 * 匹配闸门 —— 把 rules.ts 的规则实现为确定性纯函数。
 * 所有匹配路径（换源候选 / 手动兜底 / 待匹配自动匹配 / 本地曲库匹配 / 分享链接评分）
 * 只允许通过本文件判定，禁止各自实现一份。
 *
 * 判定结构：硬闸门（体裁 / 身份 / 歌手 / 时长）+ 证据票 → verdict（auto / review / reject），
 * 数值分只用于同一 verdict 内排序。
 */
import {
  ARTIST_NEUTRAL_SIM,
  DEFAULT_SOURCE_KIND,
  DURATION_MISSING_SIM,
  DURATION_SCORE_FULL_MS,
  DURATION_TOLERANCE_MS,
  EPISODE_PATTERN,
  LONG_AUDIO_EPISODE_PATTERN,
  LONG_AUDIO_MS,
  MATCH_VOTES,
  NEAR_MISS_TOLERANCE_MS,
  NOISE_SOURCE_KEYWORDS,
  SHARED_SCORE_WEIGHTS,
  SOURCE_KIND_BY_PLUGIN,
  TITLE_STRONG_SIM,
  TITLE_WEAK_SIM,
  VERSION_PENALTY,
  VERSION_TAG_RULES,
  type SourceKind,
} from './rules';
import {
  artistTokens,
  isUnknownArtist,
  titleCoreVariants,
  titleIdentity,
} from './title';

// ─────────────────────────── 音源类型 ───────────────────────────

/** 音源属于曲库还是 UGC：优先用候选自带声明，否则查登记表，未登记按 UGC 处理 */
export function sourceKindOf(
  pluginId?: string,
  declared?: SourceKind,
): SourceKind {
  if (declared) {
    return declared;
  }
  if (pluginId && SOURCE_KIND_BY_PLUGIN[pluginId]) {
    return SOURCE_KIND_BY_PLUGIN[pluginId];
  }
  return DEFAULT_SOURCE_KIND;
}

// ─────────────────────────── 时长红线 ───────────────────────────

export interface NoiseCandidateInput {
  title: string;
  artist?: string;
  /** 时长（秒），与 NoiseCandidateInput 字段语义一致 */
  durationSec?: number;
}

/** 候选时长红线（毫秒）：参考时长未知时为 0 */
export function durationToleranceMs(referenceMs: number): number {
  if (!Number.isFinite(referenceMs) || referenceMs <= 0) {
    return 0;
  }
  return DURATION_TOLERANCE_MS;
}

/** 候选时长是否在红线内；任一方缺时长时放行（不硬判死，交给评分中性处理） */
export function isDurationCompatible(
  referenceMs: number | undefined,
  candidateMs: number | undefined,
): boolean {
  if (
    typeof referenceMs !== 'number' ||
    !Number.isFinite(referenceMs) ||
    referenceMs <= 0 ||
    typeof candidateMs !== 'number' ||
    !Number.isFinite(candidateMs) ||
    candidateMs <= 0
  ) {
    return true;
  }
  return Math.abs(candidateMs - referenceMs) <= durationToleranceMs(referenceMs);
}

/**
 * 时长相似度（仅用于排序）：
 *   - 差 ≤2s 记满分 1；
 *   - 2s~5s 线性递减到 0.4；
 *   - 差 >5s 记 0（红线外本已被排除）；
 *   - 任一方缺时长记 0.4（中性偏低）。
 */
export function durationSimilarity(aMs: number, bMs: number): number {
  if (!aMs || !bMs) {
    return DURATION_MISSING_SIM;
  }
  const diff = Math.abs(aMs - bMs);
  if (diff <= DURATION_SCORE_FULL_MS) {
    return 1;
  }
  if (diff > DURATION_TOLERANCE_MS) {
    return 0;
  }
  return (
    1 -
    ((diff - DURATION_SCORE_FULL_MS) / (DURATION_TOLERANCE_MS - DURATION_SCORE_FULL_MS)) *
      (1 - DURATION_MISSING_SIM)
  );
}

// ─────────────────────────── 噪音红线 ───────────────────────────

/** 是否属于有声书 / 播客 / 分集连载等噪音候选 */
export function isNoiseCandidate(item: NoiseCandidateInput): boolean {
  const title = String(item.title || '').toLowerCase();
  const artist = String(item.artist || '').toLowerCase();
  if (!title && !artist) {
    return false;
  }
  for (const keyword of NOISE_SOURCE_KEYWORDS) {
    const lowered = keyword.toLowerCase();
    if (title.includes(lowered) || artist.includes(lowered)) {
      return true;
    }
  }
  if (EPISODE_PATTERN.test(title)) {
    return true;
  }
  // 超长音频（>30 分钟）且带明显「共 X 集 / (X)」编号：连载特征。
  // 不单凭长时长过滤——组曲 / 串烧 / 演唱会实录是合法音乐。
  if (
    (item.durationSec ?? 0) * 1000 > LONG_AUDIO_MS &&
    LONG_AUDIO_EPISODE_PATTERN.test(title)
  ) {
    return true;
  }
  return false;
}

/** 批量过滤噪音候选 */
export function filterNoiseCandidates<T extends NoiseCandidateInput>(
  items: readonly T[],
): T[] {
  return items.filter(item => !isNoiseCandidate(item));
}

export interface MatchEligibleInput extends NoiseCandidateInput {
  /** 候选时长（毫秒） */
  durationMs?: number;
}

/**
 * 统一候选闸门：噪音红线 + 时长红线，两者都过才允许进入候选列表。
 * 换源候选列表仍使用本闸门（±5 秒）；near-miss（5~45 秒）由 evaluateCandidate 单独标注。
 */
export function isMatchEligible(
  item: MatchEligibleInput,
  referenceMs?: number,
): boolean {
  return (
    !isNoiseCandidate(item) &&
    isDurationCompatible(referenceMs, item.durationMs)
  );
}

/** 批量执行统一候选闸门 */
export function filterMatchEligible<T extends MatchEligibleInput>(
  items: readonly T[],
  referenceMs?: number,
): T[] {
  return items.filter(item => isMatchEligible(item, referenceMs));
}

// ─────────────────────────── 版本 / 衍生形态判定 ───────────────────────────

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
  /** 候选比查询多出来的强标记（翻唱 / 伴奏 / 钢琴 / 谱例等） */
  strongExtra: string[];
  /** 候选比查询多出来的弱标记（Live / 重制） */
  weakExtra: string[];
  penalty: number;
  derivative: boolean;
}

/**
 * 比较查询标题与候选标题的版本标记。
 * candidateTitle 可传数组：同时扫描清洗标题与原始标题（rawTitle）——
 * B 站等信源的清洗标题会删掉括号修饰，只看它会让「翻唱 / 伴奏 / 鼓谱」永远检测不到。
 * 查询本身就要翻唱或伴奏（查询标题里也带同样标记）时不扣分，保留用户主动找版本的能力。
 */
export function analyzeVersionTags(
  sharedTitle: string,
  candidateTitle: string | string[],
): VersionTagAnalysis {
  const candidateText = Array.isArray(candidateTitle)
    ? candidateTitle.filter(Boolean).join(' ')
    : candidateTitle;
  const sharedTags = new Set(extractVersionTags(sharedTitle));
  const candidateTags = new Set(extractVersionTags(candidateText));
  const strongExtra = [...candidateTags].filter(tag => {
    if (sharedTags.has(tag)) {
      return false;
    }
    const rule = VERSION_TAG_RULES.find(item => item.tag === tag);
    return Boolean(rule?.strong);
  });
  const weakExtra = [...candidateTags].filter(tag => {
    if (sharedTags.has(tag)) {
      return false;
    }
    const rule = VERSION_TAG_RULES.find(item => item.tag === tag);
    return Boolean(rule && !rule.strong);
  });
  const penalty = Math.min(
    VERSION_PENALTY.max,
    strongExtra.length * VERSION_PENALTY.strong +
      weakExtra.length * VERSION_PENALTY.weak,
  );
  return {
    strongExtra,
    weakExtra,
    penalty,
    derivative: strongExtra.length > 0,
  };
}

// ─────────────────────────── 证据票判定 ───────────────────────────

export interface MatchQueryInput {
  title: string;
  artist: string;
  durationMs?: number;
  /**
   * 查询方歌手是否可信：导入歌单 / 本地标签为 true；
   * 查询方本身来自 UGC 音源（artist 是 UP 主名）时为 false，此时歌手证据只加分、不作要求。
   */
  artistTrusted?: boolean;
}

export interface MatchCandidateInput {
  /** 清洗后的展示标题 */
  title: string;
  /** 原始标题（UGC 音源的 rawTitle），用于版本标签与歌名核对 */
  sourceTitle?: string;
  artist: string;
  durationMs?: number;
  /** 候选可检索全文（标题 / 标签 / 简介 / UP 主名） */
  extra?: string;
  pluginId?: string;
  sourceKind?: SourceKind;
}

export type MatchVerdict = 'auto' | 'review' | 'reject';
export type HardFailReason = 'noise' | 'title' | 'artist' | 'duration';

export interface MatchVoteBreakdown {
  title: number;
  artist: number;
  duration: number;
  clean: number;
}

export interface CandidateEvaluation {
  verdict: MatchVerdict;
  hardFails: HardFailReason[];
  /** 歌名与歌手成立，但时长差落在 5~45 秒窗（同曲不同版本，仅作候选展示） */
  nearMiss: boolean;
  votes: MatchVoteBreakdown;
  voteCount: number;
  /** 歌名核心完全相等 */
  titleStrong: boolean;
  titleSim: number;
  artistHit: boolean;
  artistSim: number;
  durationSim: number;
  durationDeltaMs: number | null;
  versionPenalty: number;
  derivative: boolean;
  sourceKind: SourceKind;
  /** 排序分：只用于同一 verdict 内排序，不用于放行 */
  score: number;
}

const VERDICT_RANK: Record<MatchVerdict, number> = {
  auto: 2,
  review: 1,
  reject: 0,
};

export function verdictRank(verdict: MatchVerdict): number {
  return VERDICT_RANK[verdict];
}

function positive(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : null;
}

function normalizeLooseText(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[\s:：·・\-—_/~,，。.、'’"“”!！?？|｜()（）【】[\]《》]+/g, '');
}

/**
 * 歌手证据：按音源类型取证。
 *   catalog —— 只认候选 artist 字段（官方歌手），多歌手拆 token 任一命中即算；
 *              完全不符即属不同艺人的同名曲，由调用方判为硬失败。
 *   ugc     —— 候选 artist 是 UP 主名，歌手只能从 extra（标题 / 标签 / 简介）取证；
 *              取不到只记无票，不据此判死。
 */
export function hasArtistEvidence(
  queryArtist: string,
  candidate: { artist: string; extra?: string },
  sourceKind: SourceKind,
): boolean {
  const queryTokens = artistTokens(queryArtist);
  if (queryTokens.length === 0) {
    return false;
  }
  const pool: string[] = [];
  for (const token of artistTokens(candidate.artist)) {
    if (token) {
      pool.push(token);
    }
  }
  if (sourceKind === 'ugc' && candidate.extra) {
    pool.push(normalizeLooseText(candidate.extra));
  }
  return queryTokens.some(queryToken =>
    pool.some(token => {
      if (!token) {
        return false;
      }
      return (
        token === queryToken ||
        token.includes(queryToken) ||
        queryToken.includes(token)
      );
    }),
  );
}

/**
 * 候选统一判定：四道硬闸门（体裁 / 歌名身份 / 歌手证据 / 时长）+ 四张证据票。
 *   reject  ← 命中任一硬失败：噪音、歌名不沾边、曲库歌手不符、时长超出 near-miss 窗
 *   auto    ← 无硬失败 且 歌名完全相等 且 歌手成立 且（时长 ≤2s 或 形态干净）
 *   review  ← 其余（弱相似歌名、衍生形态、5~45 秒近失）
 */
export function evaluateCandidate(
  query: MatchQueryInput,
  candidate: MatchCandidateInput,
): CandidateEvaluation {
  const kind = sourceKindOf(candidate.pluginId, candidate.sourceKind);
  const queryArtist = String(query.artist || '').trim();
  const artistRequired =
    query.artistTrusted !== false && !isUnknownArtist(queryArtist);

  // 1) 体裁闸门：清洗标题与原始标题一起查（原始标题可能带分集编号）
  const noise = isNoiseCandidate({
    title: [candidate.title, candidate.sourceTitle].filter(Boolean).join(' '),
    artist: candidate.artist,
    durationSec:
      candidate.durationMs && candidate.durationMs > 0
        ? candidate.durationMs / 1000
        : undefined,
  });

  // 2) 身份闸门：核心歌名比对（候选标题与原始标题各自抽核心写法）
  const artistHints = artistRequired
    ? [queryArtist, ...(isUnknownArtist(candidate.artist) ? [] : [candidate.artist])]
    : isUnknownArtist(candidate.artist)
      ? []
      : [candidate.artist];
  const candidateCores = Array.from(
    new Set([
      ...titleCoreVariants(candidate.title, artistHints),
      ...(candidate.sourceTitle
        ? titleCoreVariants(candidate.sourceTitle, artistHints)
        : []),
    ]),
  );
  const queryCores = titleCoreVariants(query.title, []);
  const identity = titleIdentity(queryCores, candidateCores);

  // 3) 歌手证据
  // UGC 取证文本 = 候选自带全文 + 原始标题（App 侧 extra 已含 rawTitle，这里兜底同一语义）
  const evidenceText = [candidate.extra, candidate.sourceTitle]
    .filter(Boolean)
    .join(' ');
  const artistHit = artistRequired
    ? hasArtistEvidence(
        queryArtist,
        { artist: candidate.artist, extra: evidenceText },
        kind,
      )
    : false;
  const artistOk = !artistRequired || artistHit;

  // 4) 时长
  const refMs = positive(query.durationMs);
  const candMs = positive(candidate.durationMs);
  const delta =
    refMs !== null && candMs !== null ? Math.abs(candMs - refMs) : null;
  const durationFull = delta !== null && delta <= DURATION_SCORE_FULL_MS;
  const durationCompatible =
    delta === null || delta <= DURATION_TOLERANCE_MS;
  const durationTooFar = delta !== null && delta > NEAR_MISS_TOLERANCE_MS;

  // 5) 形态：版本标签同时扫清洗标题与原始标题
  const tagInfo = analyzeVersionTags(query.title, [
    candidate.title,
    candidate.sourceTitle || '',
  ]);

  const hardFails: HardFailReason[] = [];
  if (noise) {
    hardFails.push('noise');
  }
  if (!identity.strong && identity.sim < TITLE_WEAK_SIM) {
    hardFails.push('title');
  }
  // 曲库歌手字段本身是占位词（群星 / 未知）时没有可比对信息，不据此判死，降级为 review
  const candidateArtistKnown = !isUnknownArtist(candidate.artist);
  if (artistRequired && kind === 'catalog' && candidateArtistKnown && !artistHit) {
    hardFails.push('artist');
  }
  if (durationTooFar) {
    hardFails.push('duration');
  }

  const cleanVote =
    tagInfo.strongExtra.length === 0 && tagInfo.weakExtra.length === 0;
  // 歌手证据缺失时不自动放行（实测：UGC 里同名的「假如xx唱」「校庆舞蹈」等
  // 靠歌名+时长凑巧一致，替代证据会放进错歌手），一律降级 review 由用户点选。
  const artistSatisfied = artistOk;

  const titlesPass = identity.strong || identity.sim >= TITLE_STRONG_SIM;
  const nearMiss =
    hardFails.length === 0 &&
    delta !== null &&
    delta > DURATION_TOLERANCE_MS &&
    identity.strong &&
    artistSatisfied;

  const votes: MatchVoteBreakdown = {
    title: titlesPass ? MATCH_VOTES.title : 0,
    artist: artistSatisfied ? MATCH_VOTES.artist : 0,
    duration: durationFull ? MATCH_VOTES.duration : 0,
    clean: cleanVote ? MATCH_VOTES.clean : 0,
  };
  const voteCount = votes.title + votes.artist + votes.duration + votes.clean;

  const canAuto =
    hardFails.length === 0 &&
    identity.strong &&
    artistSatisfied &&
    durationCompatible &&
    !tagInfo.derivative &&
    (votes.duration > 0 || votes.clean > 0) &&
    voteCount >= MATCH_VOTES.autoMin;

  let verdict: MatchVerdict;
  if (hardFails.length > 0) {
    verdict = 'reject';
  } else if (canAuto) {
    verdict = 'auto';
  } else {
    verdict = 'review';
  }

  const artistSim = artistHit
    ? 1
    : artistRequired
      ? kind === 'catalog'
        ? 0
        : ARTIST_NEUTRAL_SIM
      : ARTIST_NEUTRAL_SIM;
  const rawScore =
    identity.sim * SHARED_SCORE_WEIGHTS.title +
    artistSim * SHARED_SCORE_WEIGHTS.artist +
    durationSimilarity(refMs ?? 0, candMs ?? 0) * SHARED_SCORE_WEIGHTS.duration;
  const score = Math.max(0, rawScore - tagInfo.penalty);

  return {
    verdict,
    hardFails,
    nearMiss,
    votes,
    voteCount,
    titleStrong: identity.strong,
    titleSim: identity.sim,
    artistHit,
    artistSim,
    durationSim: durationSimilarity(refMs ?? 0, candMs ?? 0),
    durationDeltaMs: delta,
    versionPenalty: tagInfo.penalty,
    derivative: tagInfo.derivative,
    sourceKind: kind,
    score,
  };
}

/** 一组合法候选里按 verdict 再按排序分取最优（auto 永远压过 review） */
export function compareEvaluations(
  a: CandidateEvaluation,
  b: CandidateEvaluation,
): number {
  const rank = VERDICT_RANK[b.verdict] - VERDICT_RANK[a.verdict];
  if (rank !== 0) {
    return rank;
  }
  if (b.score !== a.score) {
    return b.score - a.score;
  }
  return 0;
}
