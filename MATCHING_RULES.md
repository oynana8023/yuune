# 予音匹配规则手册（MATCHING_RULES）

> 规则集版本：**1.1.0** · 代码唯一事实来源：`src/core/matching/`
> 本文档与 `src/core/matching/rules.ts` 中的 `MATCH_RULES_VERSION` 同步维护，
> 任何阈值改动必须同时更新代码、版本号、本文档与 `__tests__/v086MatchingRulesCentral.test.ts`。

## 一、适用范围

所有「找歌 / 换源 / 自动匹配 / 分享链接导入」场景的候选筛选与评分，**与音源无关**：
B站、酷我、网易云等所有已启用音源统一执行同一套规则，不允许单点特例。

| 路径 | 入口 | 闸门 |
|---|---|---|
| 换源 / 重新匹配 / 网易云手动兜底 | `searchAll.pickSourceCandidates` | 噪音 + 时长 |
| 分享链接导入评分 | `linkImport.matchSharedSong` | 时长（红线）+ 评分 |
| 已匹配本地曲库自动匹配 | `enrichment.pickBestLocalMatch` | 噪音 + 时长 |
| 待匹配曲目自动匹配 | `pendingMatch.pickBest` | 噪音 + 时长 |

## 二、规则总表

### 1. 时长红线（硬性，最先执行）

| 规则 | 取值 | 说明 |
|---|---|---|
| 时长容差 `DURATION_TOLERANCE_MS` | **±5 秒** | 任意候选与参考歌曲时长差 > 5 秒直接排除，不进候选、不评分 |
| 满分区间 `DURATION_SCORE_FULL_MS` | ±2 秒 | 差 ≤2 秒记满分 1 |
| 扣分区间 | 2~5 秒 | 线性递减 1 → 0.4 |
| 超红线 | >5 秒 | 时长相似度记 0（且已被闸门排除） |
| 缺失时长 | 任一方无时长 | 不硬判死，评分记中性 0.4 |

依据：正常翻唱与原唱时长基本一致（差 1~3 秒）；差到十几秒已属明显不同版本
（现场版、串烧、片段、错配）。**现场版等大误差版本不靠放宽红线覆盖**——
需要时由用户改关键词手动换源；标题里的版本词由规则 5 降权处理，不突破时长红线。

### 2. 噪音红线（硬性）

| 规则 | 取值 | 说明 |
|---|---|---|
| 来源词 `NOISE_SOURCE_KEYWORDS` | 喜马拉雅 / 有声书 / 广播剧 / 播客 / 听书 / 评书 / 小说 / 电台 / 懒人畅听 / 蜻蜓fm / 演播 | 标题或歌手命中即排除 |
| 分集编号 `EPISODE_PATTERN` | `121集` / `第47话` / `第12章` | 不要求「第」字，命中即排除 |
| 超长编号音频 | >30 分钟且带「共X集」/「(X)」结尾 | 连载内容特征；串烧 / 组曲 / 演唱会实录不误杀 |

### 3. 候选门槛

| 常量 | 取值 | 用途 |
|---|---|---|
| `TITLE_SIM_FLOOR` | 0.5 | 标题相似度低于此值不进候选 |
| `AUTO_MATCH_SCORE` | 0.82 | 自动匹配总分门槛 |
| `AUTO_MATCH_TITLE_SIM` | 0.82 | 自动匹配标题相似度门槛 |
| `LOCAL_MATCH_MIN_SCORE` | 0.58 | 本地曲库自动匹配最低分 |
| `MAX_SOURCE_CANDIDATES` | 30 | 换源候选上限 |
| `FALLBACK_SOURCE_CANDIDATES` | 8 | 参考曲目缺时长时的原始结果兜底条数 |

### 4. 评分权重

| 场景 | 标题 | 歌手 | 时长 |
|---|---|---|---|
| 公共评分（分享链接 / 待匹配） | 0.45 | 0.25 | 0.30 |
| 本地曲库评分 | 0.62 | 0.26 | 0.12 |

### 5. 版本 / 衍生形态标签

- 强标记（翻唱 / 伴奏 / 纯音乐 / 女声版 / DJ·Remix / 变速 / 片段）：每个扣 0.32；
- 弱标记（Live / 重制）：每个扣 0.12；扣分封顶 0.55；
- 查询标题本身带同类标记时不扣分（保留用户主动找版本的能力）；
- 标签降权 **不替代** 时长红线：时长超差的衍生版本仍被直接排除。

## 三、统一闸门执行顺序

```
候选池
  → 1. 噪音红线   isNoiseCandidate()    —— 有声书 / 分集 / 超长编号音频
  → 2. 时长红线   isDurationCompatible() —— ±5 秒（缺时长放行）
  → 3. 评分排序   scoreCandidate() / scoreLocalCandidate()
  → 4. 门槛截断   TITLE_SIM_FLOOR / AUTO_MATCH_* / MAX_SOURCE_CANDIDATES
```

实现：`isMatchEligible(item, referenceMs)` 组合第 1、2 步，四路径统一调用。

## 四、变更流程（规则治理）

1. 修改 `src/core/matching/rules.ts`（唯一改阈值入口，禁止业务文件内写魔法数字）；
2. 同步递增 `MATCH_RULES_VERSION`；
3. 更新本文档对应表格与版本号；
4. 在 `__tests__/v086MatchingRulesCentral.test.ts` 增加/调整契约断言；
5. 全量 `npx jest` 与 `npx tsc --noEmit` 通过后才可提交。
