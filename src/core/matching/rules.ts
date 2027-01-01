/**
 * 予音匹配规则中心 —— 全部匹配判定规则的唯一事实来源（Single Source of Truth）
 *
 * 设计原则：
 *   1. 所有阈值、词表、正则、权重、门槛只在本文件定义，其他模块一律 import 引用，
 *      禁止在业务代码里再写魔法数字。
 *   2. 判定采用「硬闸门 + 证据票」，分数只用于排序，不再作为放行依据。
 *   3. 修改任何规则必须同步更新 `MATCH_RULES_VERSION` 与仓库根目录 MATCHING_RULES.md，
 *      并在契约测试（__tests__/v087Engine.test.ts）中体现。
 */

/** 规则集版本：规则文字口径变更时递增 */
export const MATCH_RULES_VERSION = '1.2.0';

// ─────────────────────────── 一、时长红线 ───────────────────────────

/**
 * 时长硬红线（±毫秒）：任意候选与参考歌曲时长差超过 5 秒一律排除。
 * 依据：正常翻唱 / 同版本歌曲与原唱时长基本一致（差 1~3 秒），
 * 差到十几秒已属明显不同版本（现场版、串烧、片段、错配）。
 * 现场版等大误差版本不靠放宽红线覆盖——需要时手动改关键词换源。
 */
export const DURATION_TOLERANCE_MS = 5000;

/** 时长差在该阈值内记满分（同版本几乎无误差），也是证据票「时长」的判据 */
export const DURATION_SCORE_FULL_MS = 2000;

/** 任一方缺少时长时给的中性偏低分（不直接判死） */
export const DURATION_MISSING_SIM = 0.4;

/**
 * 近失（near-miss）时长窗（±毫秒）：
 * 5~45 秒之间、歌名与歌手都成立的同曲不同版本（裁剪版 / 现场版 / 错标时长），
 * 不进自动播放，只在候选列表里带「时长偏差」标记置顶，由用户点选。
 * 超过 45 秒仍按错配直接拒绝。
 */
export const NEAR_MISS_TOLERANCE_MS = 45000;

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

// ─────────────────────────── 三、候选门槛与证据票 ───────────────────────────

/** 候选标题相似度下限：低于此值不进入换源候选 / 本地匹配 */
export const TITLE_SIM_FLOOR = 0.5;

/** 歌手无证据时的中性排序分（仅影响排序，不构成通过条件） */
export const ARTIST_NEUTRAL_SIM = 0.4;

/** 标题弱通过门槛：二元组相似度达到即可进入候选（不构成「标题强证据」） */
export const TITLE_WEAK_SIM = 0.5;
/** 标题强通过门槛：歌名核心完全相等，或二元组相似度达到该值 */
export const TITLE_STRONG_SIM = 0.82;

/** 换源 / 重新匹配候选数量上限 */
export const MAX_SOURCE_CANDIDATES = 30;

/** 参考曲目缺少时长时，原始结果兜底条数 */
export const FALLBACK_SOURCE_CANDIDATES = 8;

/**
 * 证据票：判定「是不是这首歌」由四张相互独立的票决定，不再相加成总分。
 *   title   歌名核心相等（强票）或 ≥ TITLE_STRONG_SIM（弱票通过，但不算强条件）
 *   artist  歌手证据命中（按音源类型取证，见 SOURCE_KIND_BY_PLUGIN）
 *   duration 时长差 ≤ DURATION_SCORE_FULL_MS
 *   clean   候选无任何版本 / 衍生标记，且不是衍生形态
 * auto 条件：无硬失败 且 标题为强票 且 歌手成立 且（时长票 或 干净票），即 ≥ autoMin 票。
 * 歌手不成立（UGC 取不到歌手证据）一律不进 auto——实测这类结果里同名不同人（恶搞、
 * 校庆翻跳、他人现场）占比过半，宁可降级 review 让用户点选。
 * review 条件：未达 auto 但未触发硬失败（含 only 弱标题、衍生形态、near-miss、缺歌手证据）。
 * reject 条件：噪音 / 标题不沾边 / 曲库歌手不符 / 时长超出 near-miss 窗。
 */
export const MATCH_VOTES = {
  title: 1,
  artist: 1,
  duration: 1,
  clean: 1,
  autoMin: 3,
} as const;

// ─────────────────────────── 四、评分权重（仅用于排序） ───────────────────────────

/** 公共排序权重：标题 45% + 歌手 25% + 时长 30%。只排序，不放行。 */
export const SHARED_SCORE_WEIGHTS = {
  title: 0.45,
  artist: 0.25,
  duration: 0.3,
} as const;

/** 本地曲库排序权重：标题 62% + 歌手 26% + 时长 12%。只排序，不放行。 */
export const LOCAL_SCORE_WEIGHTS = {
  title: 0.62,
  artist: 0.26,
  duration: 0.12,
} as const;

// ─────────────────────────── 五、音源能力（歌手证据可信度） ───────────────────────────

/**
 * 音源类型：
 *   catalog —— 正式曲库（酷我 / 网易云）：artist 是官方歌手、duration 是官方时长，
 *              歌手不符即视为不同艺人的同名曲，直接拒绝。
 *   ugc     —— 用户上传（B 站）：artist 是 UP 主名，歌手只能从标题 / 标签 / 简介取证，
 *              取不到证据只记无票，不据此判死。
 */
export type SourceKind = 'catalog' | 'ugc';

/** 未登记的音源按 UGC 处理（宽松，不轻易判死） */
export const DEFAULT_SOURCE_KIND: SourceKind = 'ugc';

/** 内置音源类型登记表：新增第一方音源时必须在此登记 */
export const SOURCE_KIND_BY_PLUGIN: Record<string, SourceKind> = {
  'yuune.bilibili': 'ugc',
  'yuune.kuwo': 'catalog',
  'yuune.netease': 'catalog',
};

// ─────────────────────────── 六、版本 / 衍生形态标签 ───────────────────────────

export interface VersionTagRule {
  tag: string;
  pattern: RegExp;
  /** 强标记：翻唱 / 伴奏 / 变速 / 谱例等明显衍生形态，命中即拦截自动匹配 */
  strong: boolean;
}

/**
 * 版本 / 衍生形态标记。只扫描标题（原始标题 + 清洗标题），不扫描简介：
 * 简介里出现「翻唱」「原唱」等字样太常见（原唱信息、搬运说明），容易误伤；
 * 标题里的「翻唱 / 伴奏 / 钢琴版 / DJ版」则几乎可以确定视频版本。
 * 注意：B 站等信源的清洗标题会把括号修饰整段删掉，检测必须同时看原始标题（rawTitle）。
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
      /纯音乐|钢琴|吉他|指弹|弹唱|尤克里里|古筝|二胡|小提琴|八音盒|口琴|萨克斯|笛子|箫|古琴|琵琶|葫芦丝|架子鼓|翻弹|翻奏|清唱|教唱|remix\.?instrumental/i,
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
    pattern:
      /片段|试听|铃声|高潮版|副歌|教学|教程|曲谱|简谱|五线谱|鼓谱|吉他谱|总谱|贝斯谱|乐队谱|gtp谱|谱例/i,
    strong: true,
  },
  {
    tag: 'gear',
    pattern: /音箱|耳返|声卡|卡座|开箱|器材|试听评测|设备测评/i,
    strong: true,
  },
  { tag: 'live', pattern: /\blive\b|现场|演唱会|音乐节|livehouse/i, strong: false },
  { tag: 'remaster', pattern: /remaster|重制|母带/i, strong: false },
];

/** 版本标签扣分权重：每个强标记 / 弱标记扣分，扣分封顶（只影响排序，拦截靠 derivative） */
export const VERSION_PENALTY = {
  strong: 0.32,
  weak: 0.12,
  max: 0.55,
} as const;

// ─────────────────────────── 七、歌名核心抽取 ───────────────────────────

/**
 * 核心歌名抽取时剥掉的装饰词（按出现即删）：
 * 官方 / 高清 / 无损 / 完整版 / MV / 4K 等平台标题常见后缀，不构成歌名的一部分。
 * 注意：这里只用于「判断是不是同一首歌」的身份比对，
 * 版本语义由 VERSION_TAG_RULES 单独判定，两者互不替代。
 */
export const CORE_TITLE_DECORATIONS = [
  '官方',
  '高清',
  '超清',
  '完整版',
  '完整',
  '无损',
  '高音质',
  '高品',
  '高品质',
  '超品质',
  '原版',
  '重制版',
  '重制',
  '修复版',
  '修复',
  'mv',
  'musicvideo',
  '1080p',
  '720p',
  '4k',
  'hd',
  '动态歌词',
  '歌词版',
  '歌词',
  '纯享',
  '试听',
  '现场版',
  'live',
  '伴奏',
  'remastered',
  'remaster',
  'audio',
] as const;

/** 歌手名占位词：命中即视为「没有歌手信息」，不据此判死也不计票 */
export const UNKNOWN_ARTIST_PATTERN =
  /^(未知歌手|未知艺人?|未知|群星|various\s*artists?|va|unknown|佚名|anonymous|网络歌手|歌手)$/i;

/** 歌手串分隔符：多歌手按此拆分后任一命中即算命中 */
export const ARTIST_SPLIT_PATTERN = /[、,，&/／]|feat\.?|ft\.?|\bvs\.?\b|×|\bx\b/i;
