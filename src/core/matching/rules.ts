/**
 * 予音匹配规则中心 —— 全部匹配判定规则的唯一事实来源（Single Source of Truth）
 *
 * 设计原则：
 *   1. 所有阈值、词表、正则、权重、门槛只在本文件定义，其他模块一律 import 引用，
 *      禁止在业务代码里再写魔法数字。
 *   2. 规则分五类：时长红线、噪音红线、候选门槛、评分权重、版本标签。
 *   3. 修改任何规则必须同步更新 `MATCH_RULES_VERSION` 与仓库根目录 MATCHING_RULES.md，
 *      并在契约测试（__tests__/v086MatchingRulesCentral.test.ts）中体现。
 */

/** 规则集版本：规则文字口径变更时递增 */
export const MATCH_RULES_VERSION = '1.1.0';

// ─────────────────────────── 一、时长红线 ───────────────────────────

/**
 * 时长硬红线（±毫秒）：任意候选与参考歌曲时长差超过 5 秒一律排除。
 * 依据：正常翻唱 / 同版本歌曲与原唱时长基本一致（差 1~3 秒），
 * 差到十几秒已属明显不同版本（现场版、串烧、片段、错配）。
 * 现场版等大误差版本不靠放宽红线覆盖——需要时手动改关键词换源。
 */
export const DURATION_TOLERANCE_MS = 5000;

/** 时长差在该阈值内记满分（同版本几乎无误差） */
export const DURATION_SCORE_FULL_MS = 2000;

/** 任一方缺少时长时给的中性偏低分（不直接判死） */
export const DURATION_MISSING_SIM = 0.4;

// ─────────────────────────── 二、噪音红线 ───────────────────────────

/**
 * 有声内容来源词：命中（标题或歌手）即判定为非音乐体裁的噪音。
 * 依据：有声书 / 广播剧 / 播客 / 听书不是歌曲，用户搜歌时全是干扰项。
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

/** 分集编号模式：标题带「121集」「第47话」「第12章」即判定为连载内容 */
export const EPISODE_PATTERN = /第?\s*\d{1,4}\s*集|第\s*\d{1,4}\s*[章话回]/;

/** 超长音频阈值（毫秒）：30 分钟以上才进入「编号音频」噪音判定 */
export const LONG_AUDIO_MS = 30 * 60 * 1000;

/** 超长音频 + 编号（共X集 / 结尾(X)）判定为连载；不单凭时长过滤，串烧/组曲合法 */
export const LONG_AUDIO_EPISODE_PATTERN =
  /共\s*\d{1,4}\s*[集章话回]|（\d{1,4}）\s*$|\(\d{1,4}\)\s*$/;

// ─────────────────────────── 三、候选门槛 ───────────────────────────

/** 候选标题相似度下限：低于此值不进入换源候选 / 本地匹配 */
export const TITLE_SIM_FLOOR = 0.5;

/** 自动匹配门槛（分享链接 / 待匹配曲目）：总分与标题相似度同时达标才免人工确认 */
export const AUTO_MATCH_SCORE = 0.82;
export const AUTO_MATCH_TITLE_SIM = 0.82;

/** 本地曲库自动匹配最低分 */
export const LOCAL_MATCH_MIN_SCORE = 0.58;

/** 换源 / 重新匹配候选数量上限 */
export const MAX_SOURCE_CANDIDATES = 30;

/** 参考曲目缺少时长时，原始结果兜底条数 */
export const FALLBACK_SOURCE_CANDIDATES = 8;

// ─────────────────────────── 四、评分权重 ───────────────────────────

/** 公共评分（分享链接 / 待匹配曲目）权重：标题 45% + 歌手 25% + 时长 30% */
export const SHARED_SCORE_WEIGHTS = {
  title: 0.45,
  artist: 0.25,
  duration: 0.3,
} as const;

/** 本地曲库评分权重：标题 62% + 歌手 26% + 时长 12% */
export const LOCAL_SCORE_WEIGHTS = {
  title: 0.62,
  artist: 0.26,
  duration: 0.12,
} as const;

// ─────────────────────────── 五、版本 / 衍生形态标签 ───────────────────────────

export interface VersionTagRule {
  tag: string;
  pattern: RegExp;
  /** 强标记：翻唱 / 伴奏 / 变速等明显衍生形态，命中即扣分并标记 derivative */
  strong: boolean;
}

/**
 * 版本 / 衍生形态标记。只扫描标题，不扫描简介：
 * 简介里出现「翻唱」「原唱」等字样太常见（原唱信息、搬运说明），容易误伤；
 * 标题里的「翻唱 / 伴奏 / 钢琴版 / DJ版」则几乎可以确定视频版本。
 */
export const VERSION_TAG_RULES: VersionTagRule[] = [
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

/** 版本标签扣分权重：每个强标记 / 弱标记扣分，扣分封顶 */
export const VERSION_PENALTY = {
  strong: 0.32,
  weak: 0.12,
  max: 0.55,
} as const;
