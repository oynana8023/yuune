/**
 * 歌名 / 歌手文本归一化与相似度（纯函数，无 I/O）
 *
 * 身份判定分两步：
 *   1. 抽取「核心歌名」（去括号、去装饰词、去歌手名），得到若干候选写法；
 *   2. 核心歌名之间做相等 / 高相似比较，得到 strong（完全相等）与 sim。
 * 版本语义不在这里判断，由 gate.ts 的版本标签规则单独负责。
 */
import {
  ARTIST_SPLIT_PATTERN,
  CORE_TITLE_DECORATIONS,
  UNKNOWN_ARTIST_PATTERN,
} from './rules';

/** 括号及其内容（中英文 / 方头括号 / 书名号内不删，书名号仅去符号） */
const BRACKET_CONTENT_PATTERN = /[【〔[（(][^】〕\]）)]*[】〕\]）)]/g;

/** 标点、空白、书名号等符号（仅保留字母数字与中日韩字符） */
const NON_WORD_PATTERN = /[^\u3040-\u30ff\uac00-\ud7af\u4e00-\u9fff\uf900-\ufaffa-z0-9]/g;

/**
 * 宽松归一化（匹配评分用）：去括号附注、去 feat/live/伴奏 等词、去标点，转小写。
 */
export function normalizeForMatch(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[（(【[].*?[）)】\]]/g, '')
    .replace(/feat\.?|ft\.?|live|现场版?|伴奏|remix|cover/g, '')
    .replace(/[\s:：·・\-—_/~,,，。.、'’"“”!？?]+/g, '')
    .trim();
}

/** 核心文本归一化：去括号整段、去所有非文字字符、转小写，保留歌名本义 */
export function normalizeCoreText(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(BRACKET_CONTENT_PATTERN, ' ')
    .replace(NON_WORD_PATTERN, '')
    .trim();
}

/** 去掉平台装饰词（官方 / 高清 / 完整版 / MV / 4K 等） */
export function stripDecorations(text: string): string {
  let out = String(text || '');
  for (const word of CORE_TITLE_DECORATIONS) {
    const token = normalizeCoreText(word);
    // 单字母 / 双字母英文装饰词（hd / mv）不做全局替换，避免误伤歌名里的正常字母
    if (!token || token.length < 2) {
      continue;
    }
    if (out.includes(token)) {
      out = out.split(token).join('');
    }
  }
  return out;
}

/**
 * 歌名核心候选：同一首歌在标题里可能有多种写法
 * （「歌手 - 歌名」「歌名 歌手」「《歌名》歌手」「【无损】歌手《歌名》」），
 * 逐一去掉歌手名与装饰词，返回全部可能的核心写法，供身份比对取最大匹配。
 */
export function titleCoreVariants(
  title: string,
  artistHints: string[] = [],
): string[] {
  const raw = String(title || '');
  if (!raw.trim()) {
    return [];
  }
  const hints = artistHints
    .map(hint => normalizeCoreText(hint))
    .filter(hint => hint.length >= 1);
  const seeds = [raw, ...raw.split(/[-–—|｜:：]/)];
  const out = new Set<string>();
  for (const seed of seeds) {
    const base = stripDecorations(normalizeCoreText(seed));
    if (!base) {
      continue;
    }
    const pool = [base];
    for (const hint of hints) {
      for (const current of [...pool]) {
        if (current.length > hint.length && current.includes(hint)) {
          pool.push(stripDecorations(current.split(hint).join('')));
        }
      }
    }
    for (const item of pool) {
      if (item) {
        out.add(item);
      }
    }
  }
  return [...out];
}

/** 字符二元组相似度（Dice 系数），对中文友好且不依赖分词 */
export function bigramSimilarity(a: string, b: string): number {
  if (!a || !b) {
    return 0;
  }
  if (a === b) {
    return 1;
  }
  const grams = (value: string) => {
    const set = new Set<string>();
    for (let i = 0; i < value.length - 1; i++) {
      set.add(value.slice(i, i + 2));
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

/**
 * 标题相似度（输入应为归一化后的歌名核心）：
 * 相等 1；包含关系按长度余量给 0.84~0.97（UGC 标题常见「歌手 歌名 高音质」）；
 * 单字歌名只认完全相等，不做包含放宽（否则「环」会命中「环游记」）。
 */
export function titleSimilarity(sharedTitle: string, candTitle: string): number {
  if (!sharedTitle || !candTitle) {
    return 0;
  }
  if (sharedTitle === candTitle) {
    return 1;
  }
  if (sharedTitle.length < 2 || candTitle.length < 2) {
    return 0;
  }
  const sim = bigramSimilarity(sharedTitle, candTitle);
  if (candTitle.includes(sharedTitle)) {
    const extra = candTitle.length - sharedTitle.length;
    return Math.max(sim, Math.min(0.97, 0.94 - extra * 0.025));
  }
  if (
    sharedTitle.includes(candTitle) &&
    candTitle.length >= sharedTitle.length * 0.5
  ) {
    return Math.max(sim, 0.7);
  }
  return sim;
}

export interface TitleIdentity {
  /** 核心歌名完全相等：唯一的「标题强证据」 */
  strong: boolean;
  /** 所有写法组合里的最高相似度 */
  sim: number;
}

/** 两首歌的核心写法集合做比对，取最高相似度，并记录是否存在完全相等 */
export function titleIdentity(
  queryCores: string[],
  candidateCores: string[],
): TitleIdentity {
  let sim = 0;
  let strong = false;
  for (const query of queryCores) {
    for (const candidate of candidateCores) {
      if (query === candidate) {
        strong = true;
        sim = 1;
        continue;
      }
      if (sim < 1) {
        sim = Math.max(sim, titleSimilarity(query, candidate));
      }
    }
  }
  return { strong, sim };
}

/** 歌手名是否为空 / 占位词（未知歌手、群星等） */
export function isUnknownArtist(artist: string): boolean {
  const text = String(artist || '').trim();
  if (!text) {
    return true;
  }
  return UNKNOWN_ARTIST_PATTERN.test(text.replace(/[.\s_-]/g, ''));
}

/** 歌手串拆成独立歌手名（多歌手 / 合唱 / feat 逐 token 比对） */
export function artistTokens(artist: string): string[] {
  const raw = String(artist || '').trim();
  if (!raw) {
    return [];
  }
  return raw
    .split(ARTIST_SPLIT_PATTERN)
    .map(token => normalizeForMatch(token))
    .filter(token => token.length >= 1);
}
