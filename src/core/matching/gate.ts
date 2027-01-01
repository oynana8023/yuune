/**
 * 匹配闸门 —— 把 rules.ts 的规则实现为确定性纯函数。
 * 所有匹配路径（换源候选 / 手动兜底 / 待匹配自动匹配 / 本地曲库匹配 / 分享链接评分）
 * 只允许通过本文件判定，禁止各自实现一份。
 */
import {
  DURATION_MISSING_SIM,
  DURATION_SCORE_FULL_MS,
  DURATION_TOLERANCE_MS,
  EPISODE_PATTERN,
  LONG_AUDIO_EPISODE_PATTERN,
  LONG_AUDIO_MS,
  NOISE_SOURCE_KEYWORDS,
  VERSION_PENALTY,
  VERSION_TAG_RULES,
} from './rules';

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
 * 时长相似度：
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
 * 统一候选闸门：噪音红线 + 时长红线，两者都过才允许进入匹配/候选。
 * 四条匹配路径统一调用本函数，避免某条路径漏掉某一类规则。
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
