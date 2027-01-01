# 予音匹配规则手册（MATCHING_RULES）

> 规则集版本：**1.2.0**（硬闸门 + 证据票）· 代码唯一事实来源：`src/core/matching/`
> 本文档与 `src/core/matching/rules.ts` 中的 `MATCH_RULES_VERSION` 同步维护，
> 任何阈值改动必须同时更新代码、版本号、本文档与 `__tests__/v086MatchingRulesCentral.test.ts`。

## 一、适用范围

所有「找歌 / 换源 / 自动匹配 / 分享链接导入」场景的候选筛选与判定，**与音源无关**：
B站、酷我、网易云等所有已启用音源统一执行同一套规则，不允许单点特例。

| 路径 | 入口 | 判定 |
|---|---|---|
| 换源 / 重新匹配 / 网易云手动兜底 | `searchAll.pickSourceCandidates` | 统一判定，保留 auto / review（含 near-miss） |
| 分享链接导入评分 | `linkImport.matchSharedSong` | 统一判定，auto 才自动导入 |
| 已匹配本地曲库自动匹配 | `enrichment.pickBestLocalMatch` | 统一判定，仅 auto 采用 |
| 待匹配曲目自动匹配 | `pendingMatch.pickBest` | 统一判定，仅 auto 播放 |

所有路径共用 `evaluateCandidate(query, candidate)`，**判定与排序分离**：
`verdict`（auto / review / reject）决定能不能用，数值分只决定同档内谁排前面。

## 二、判定结构：硬闸门 + 证据票

```
候选
 → G0 体裁闸门   噪音红线（有声书 / 分集 / 超长编号音频）         → 硬失败
 → G1 身份闸门   核心歌名相等 or 相似度 ≥0.5                      → 硬失败 / 弱通过
 → G2 歌手证据   曲库硬校验（不符即硬失败）；UGC 从 extra 取证     → 硬失败 / 无票
 → G3 形态闸门   版本标签（原始标题 + 清洗标题）强标记即拦自动      → 降级 review
 → G4 时长闸门   ±5 秒；5~45 秒 near-miss；>45 秒硬失败            → 硬失败 / review
 → 证据票        标题 1 + 歌手 1 + 时长 1 + 干净 1，≥3 票且标题为强票 → auto
```

### 1. 时长

| 规则 | 取值 | 说明 |
|---|---|---|
| 时长红线 `DURATION_TOLERANCE_MS` | **±5 秒** | 自动播放（auto）的硬边界 |
| 满分票 `DURATION_SCORE_FULL_MS` | ±2 秒 | 差 ≤2 秒取得「时长票」 |
| 近失窗 `NEAR_MISS_TOLERANCE_MS` | **±45 秒** | 5~45 秒且歌名强相等、歌手成立：标 near-miss，进 review 候选，不自动播放 |
| 超近失窗 | >45 秒 | 硬失败，直接排除 |
| 缺失时长 | 任一方无时长 | 不硬判死，不投时长票 |

依据：正常翻唱与原唱时长差 1~3 秒；差十几秒多为裁剪版 / 现场版，属于同曲不同版本，
既不放宽红线静默播放，也不直接丢掉——降级给用户点选。

### 2. 体裁噪音（不变）

| 规则 | 取值 |
|---|---|
| 来源词 `NOISE_SOURCE_KEYWORDS` | 喜马拉雅 / 有声书 / 广播剧 / 播客 / 听书 / 评书 / 小说 / 电台 / 懒人畅听 / 蜻蜓fm / 演播 |
| 分集编号 `EPISODE_PATTERN` | `121集` / `第47话` / `第12章`（不要求「第」字） |
| 超长编号音频 | >30 分钟且带「共X集」/「(X)」结尾 |

### 3. 歌名核心（身份）

- 核心抽取：去括号整段、去装饰词（官方 / 高清 / 无损 / 完整版 / MV / 4K 等）、按分隔符拆段、去歌手名；
- 强证据：两侧任一核心写法**完全相等** → 标题票，且是 auto 的必要条件；
- 弱通过：二元组相似度 ≥ `TITLE_STRONG_SIM` 0.82 可进 review 候选，但不构成强证据、不能 auto；
- 单字歌名只认完全相等（不做包含放宽，避免「环」命中「环游记」）；
- 装饰词见 `CORE_TITLE_DECORATIONS`，**只用于身份比对**，不替代版本判定。

### 4. 歌手证据（按音源类型分派）

| 音源类型 | 登记表 `SOURCE_KIND_BY_PLUGIN` | 取证方式 | 证据缺失时 |
|---|---|---|---|
| catalog 曲库 | `yuune.kuwo` / `yuune.netease` | 只认候选 `artist` 字段，多歌手拆 token 任一命中 | **硬失败**（同名不同艺人）；候选歌手为占位词时降级 review |
| ugc 用户上传 | `yuune.bilibili` | `artist` + `extra`（标题 / 标签 / 简介）取证 | 无票，不判死 |

- 多歌手拆分 `ARTIST_SPLIT_PATTERN`：`、 , ， & / ／ feat. ft. vs × x`，任一 token 命中即算命中；
- 占位词 `UNKNOWN_ARTIST_PATTERN`：未知歌手 / 群星 / Various Artists / V.A. / 网络歌手 等视为无歌手信息；
- 查询方歌手不可信（换源对象本身是 UGC 曲目，`artistTrusted=false`）时，不作歌手要求；
- **缺歌手证据不 auto**：UGC 取不到歌手证据时一律降级 review（实测该情形下同名不同人——
  恶搞改编、校庆翻跳、他人现场——占比过半）；宁可由用户点选，也不静默播放。

### 5. 版本 / 衍生形态标签

- 扫描范围：**原始标题 `sourceTitle`（rawTitle）+ 清洗标题**（B 站清洗会删掉括号，必须看原始标题）；
- 强标记：翻唱 / 伴奏 / 纯音乐 / 器乐改编（含翻弹翻奏、古筝二胡等）/ 女声男声 / DJ·Remix / 变速 /
  片段试听 / 教学 / 曲谱·简谱·五线谱·**鼓谱·吉他谱·总谱·贝斯谱·乐队谱·gtp谱** / 器材（音箱·耳返·声卡·卡座·开箱）；
- 弱标记：Live / 重制；查询标题本身带同类标记时不拦截（保留主动找版本的能力）；
- 命中强标记 → 禁止 auto（`derivative=true`，降级 review）；扣分 `VERSION_PENALTY` 仅用于排序。

### 6. 证据票与门槛

| 票 | 判据 |
|---|---|
| 标题票 `MATCH_VOTES.title` | 核心歌名相等（强）或 ≥0.82 |
| 歌手票 `MATCH_VOTES.artist` | 歌手证据成立（缺证据不投此票，也不进 auto） |
| 时长票 `MATCH_VOTES.duration` | 时长差 ≤2 秒 |
| 干净票 `MATCH_VOTES.clean` | 无任何强 / 弱版本标记 |
| auto 门槛 `MATCH_VOTES.autoMin` | 3 票 + 标题为强证据 + 歌手成立 + 时长在 ±5 秒内 + 非衍生态 |
| `TITLE_SIM_FLOOR` | 0.5，低于此值不进候选（与 `TITLE_WEAK_SIM` 同值） |
| `MAX_SOURCE_CANDIDATES` | 30 |
| `FALLBACK_SOURCE_CANDIDATES` | 8（参考曲目缺时长时的原始结果兜底） |

### 7. 排序权重（仅排序，不再放行）

| 场景 | 标题 | 歌手 | 时长 |
|---|---|---|---|
| 公共排序（分享链接 / 待匹配 / 换源） | 0.45 | 0.25 | 0.30 |
| 本地曲库排序 | 0.62 | 0.26 | 0.12 |

排序键：`verdict`（auto > review > reject）优先，其次 `score`。

## 三、结果三态

| verdict | 含义 | 各路径处理 |
|---|---|---|
| `auto` | 硬闸门全过 + 证据票达标 | 自动播放 / 自动导入 / 自动采用 |
| `review` | 未达标但未触发硬失败（弱标题 / 衍生态 / near-miss） | 进候选列表由用户点选，**绝不自动使用** |
| `reject` | 命中任一硬失败 | 直接排除 |

## 四、变更流程（规则治理）

1. 修改 `src/core/matching/rules.ts`（唯一改阈值入口，禁止业务文件内写魔法数字）；
2. 同步递增 `MATCH_RULES_VERSION`；
3. 更新本文档对应表格与版本号；
4. 在 `__tests__/v086MatchingRulesCentral.test.ts` 与 `__tests__/v087Engine.test.ts` 调整契约断言；
5. 全量 `npx jest` 与 `npx tsc --noEmit` 通过后才可提交。
