/**
 * 搜索候选匹配红线（噪音 + 时长，所有音源全路径同步）
 *
 * 背景：搜「读心」时 B站结果被喜马拉雅有声书片段（如「读心：七喜临门旺农家 121集」）
 * 淹没；同时短歌被时长差一两分钟的其他歌曲 / 音频片段污染。本模块是显式规则的纯函数，
 * 在换源候选、手动兜底、本地歌匹配、待匹配曲目四条路径统一应用；
 * 音源插件内部也做源头过滤（如 B站），但公共层兜底保证任何音源漏网都拦得住。
 * 时长红线与音源无关：B站 / 酷我 / 网易云一视同仁，只保留与导入歌曲时长接近的版本，
 * 从而保留翻唱、排除片段与张冠李戴的结果。
 */
export interface NoiseCandidateInput {
  title: string;
  artist?: string;
  /** 秒 */
  durationSec?: number;
}

/**
 * 确定性噪音来源词：命中（标题或歌手）即判定为有声内容，不是歌曲。
 * 依据：有声书 / 广播剧 / 播客 / 听书 / 评书 / 电台节目不是音乐体裁，
 * 用户搜索歌曲时它们全是干扰项。
 */
export const NOISE_SOURCE_KEYWORDS = [
  '喜马拉雅',
  '有声书',
  '广播剧',
  '播客',
  '听书',
  '评书',
  '小说',
  '电台',
  '懒人畅听',
  '蜻蜓fm',
  '演播',
] as const;

/**
 * 集数模式：标题带「121集」「第47话」「第12章」等分集编号，
 * 是连载有声内容 / 动画分集的特征，歌曲标题不会这样写。
 */
export const EPISODE_PATTERN = /第?\s*\d{1,4}\s*集|第\s*\d{1,4}\s*[章话回]/;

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
  // 超长音频（>30 分钟）且带明显的「第 X / 共 X / (X)」编号：连载内容特征。
  // 不单凭长时长过滤——组曲 / 串烧 / 演唱会实录是合法音乐。
  if (
    (item.durationSec ?? 0) > 30 * 60 &&
    /共\s*\d{1,4}\s*[集章话回]|（\d{1,4}）\s*$|\(\d{1,4}\)\s*$/.test(title)
  ) {
    return true;
  }
  return false;
}

/** 批量过滤噪音候选，返回非噪音部分 */
export function filterNoiseCandidates<T extends NoiseCandidateInput>(
  items: readonly T[],
): T[] {
  return items.filter(item => !isNoiseCandidate(item));
}

/**
 * 时长红线：误差下限 15 秒、相对比例 6%、相对上限 20%、绝对封顶 45 秒。
 * 公式：min(max(15s, 参考时长 × 6%), 参考时长 × 20%, 45s)
 *   - 3 分钟歌 → ±15s：1/2/4/6 分钟的候选全部排除，翻唱版本时长基本不变故保留；
 *   - 短歌（<60s）由 20% 相对上限收紧，片段（短一截）必被排除；
 *   - 长歌由 6% 放宽但封顶 45s，避免超长音频误差无限放大。
 * 任一方时长缺失（<=0）时不做硬判死，避免元数据不全的音源被误杀，交给评分中性处理。
 */
export const DURATION_MIN_TOLERANCE_MS = 15_000;
export const DURATION_MAX_TOLERANCE_MS = 45_000;
export const DURATION_RELATIVE_TOLERANCE = 0.06;
export const DURATION_MAX_RELATIVE_TOLERANCE = 0.2;

export function durationToleranceMs(referenceMs: number): number {
  if (!Number.isFinite(referenceMs) || referenceMs <= 0) {
    return 0;
  }
  const byRelative = referenceMs * DURATION_RELATIVE_TOLERANCE;
  const byAbsolute = Math.max(DURATION_MIN_TOLERANCE_MS, byRelative);
  return Math.min(
    byAbsolute,
    DURATION_MAX_TOLERANCE_MS,
    referenceMs * DURATION_MAX_RELATIVE_TOLERANCE,
  );
}

/** 候选时长是否与参考歌曲接近；任一方缺失时长时放行（不硬判死） */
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
