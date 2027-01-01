/**
 * 搜索候选噪音过滤（红线规则，所有音源全路径同步）
 *
 * 背景：搜「读心」时 B站结果被喜马拉雅有声书片段（如「读心：七喜临门旺农家 121集」）
 * 淹没，换源候选与自动匹配都受干扰。本模块是显式规则的纯函数过滤器，
 * 在换源候选、手动兜底、本地歌匹配、待匹配曲目四条路径统一应用；
 * 音源插件内部也做源头过滤（如 B站），但公共层兜底保证任何音源漏网都拦得住。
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
