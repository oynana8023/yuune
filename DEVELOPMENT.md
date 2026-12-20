# 予音 Yuune · 开发文档

> 版本：v0.30.0（2026-12-20）
> 项目版本：0.0.1（全新起点）
> 仓库：https://github.com/oynana8023/yuune （Public）

---

## 1. 项目概览

| 项目 | 内容 |
|---|---|
| 中文名 | 予音 |
| 英文名 | Yuune（予 + tune，首音藏着 you） |
| 口号 | 你喜欢音乐，我喜欢你~ |
| 产品形态 | 移动端音乐播放器：本地音乐 + 外接音源播放 |
| GitHub 仓库 | `oynana8023/yuune` |
| 起始版本 | 0.0.1 |
| 开发方式 | 本地只写代码，不本地编译；构建、打包、发布全部交给 GitHub 云端 |
| 历史关系 | 全新项目，与旧 FreeTune-Player / MusicFree 项目无关，不参考、不继承旧代码与旧版本 |

**一句话定位**：给年轻人用的高颜值本地播放器，也能通过插件接入外部音源——打开即听，轻、快、美、有趣。

---

## 2. 产品目标与原则

### 2.1 六个关键词

| 关键词 | 含义 | 衡量方式 |
|---|---|---|
| 高颜值 | 界面本身就要好看，能让人愿意截图分享 | 设计走查 + 用户第一眼评价 |
| 审美在线 | 克制的配色、留白、圆润几何、有呼吸感的动效 | 视觉规范统一，不堆砌特效 |
| 轻量级 | 不臃肿，没有用不上的功能和入口 | 包体、页面数量、设置项数量 |
| 响应快 | 启动快、切歌快、操作跟手 | 启动 < 1.5s；本地切歌 < 200ms；交互稳定 60fps |
| 简洁 | 默认即最佳，首屏只露核心入口 | 首屏到出声 ≤ 2 次点击 |
| 可玩性高 / 有趣 | 玩法集中在播放页、歌词页、主题等表达层 | 不新增一级入口、权限、网络请求 |

### 2.2 四条产品铁律

1. **审美是功能，不是装饰**：颜值靠界面本身承担，不靠增加页面和模块堆出来。
2. **轻量是底线**：不新增常驻后台服务，不引入臃肿依赖，不做用不上的入口。
3. **可玩性只做表达层**：所有玩法必须落在已有界面上，且满足"不联网也能玩、不新增权限、不新增一级入口、可一键关闭或减弱动效"。
4. **默认即最佳**：不靠引导页和复杂设置教会用户，首次打开几分钟内就能上手。
5. **增一删一**：每增加一个界面功能，必须同时删掉一个功能，或说明它不可替代。

### 2.3 明确不做（红线清单）

- 不做下载、不做下载管理
- 不做备份、恢复
- 不做音乐海报分享、不做 MV
- 不做评论 / 乐评
- 不做插件账号登录体系
- 不做推荐、榜单、新专辑首发等运营内容页
- 不做歌词编辑器、不做列表编辑器
- 不做音效 / 均衡器（0.0.1 阶段）
- 不做桌面小组件（0.0.1 阶段）
- 内置音源、VIP 破解、灰色下载一律不碰：App 是空壳，插件取到哪家就播哪家
- 不接云端 AI、不接统计与广告 SDK、不采集隐私数据
- 不为炫技牺牲性能，不做纯 iOS 仿制

---

## 3. 功能范围

### 3.1 保留的核心能力（共 9 项）

| # | 能力 | 说明 |
|---|---|---|
| 1 | 本地曲库 | 扫描本地音频、搜索、排序、标签、封面展示 |
| 2 | 插件音源 | 搜索、解析、同歌换源；App 本体不含任何内置音源 |
| 3 | 播放核心 | 队列、循环 / 随机、后台播放、通知 / 锁屏 / 线控、音频焦点 |
| 4 | 播放页双态 | 竖屏、横屏两套独立布局，互不干扰；含歌词、手势、封面取色、多套布局 |
| 5 | 歌单与收藏 | 本地歌单、收藏，操作走操作菜单而非独立编辑器 |
| 6 | 统一搜索 | 本地 + 插件一个入口 |
| 7 | 最近播放 → 听歌回顾 | 纯本地离线统计与轻量可视化，作为"有趣"担当 |
| 8 | 基础设置（四组） | 外观 / 播放 / 音源 / 隐私；睡眠定时仅做本地渐弱 |
| 9 | 桌面歌词 | 可选开关，默认关闭；悬浮窗展示当前歌词，可拖动位置 |

### 3.2 可玩性表达层（只在这些地方玩）

| 玩法 | 落点 | 约束 |
|---|---|---|
| 歌词舞台 | 歌词页全屏视觉：逐字高亮、呼吸感排版、氛围背景 | 本地取色与预设，不依赖网络；可关闭 |
| 封面取色主题 | 从当前封面提取主色，实时驱动整机主题 | 纯本地算法，支持明暗模式 |
| 播放页多布局 | 3 套：留白、封面、歌词剧场 | 不无限扩张，维护成本可控 |
| 手势与转场 | 下滑收起/展开、左右切歌、共享元素过渡 | 遵循统一动效令牌，可减弱 |
| 听歌回顾 | 最近播放的本地可视化回顾（轻量） | 可放到 0.0.x 后续里程碑，纯本地 |

### 3.3 量化红线（验收口径）

- 首屏到出声 ≤ 2 次点击
- 冷启动到首屏可交互 < 1.5s（中端机）
- 本地切歌 < 200ms
- 交互稳定 60fps，页面转场无明显掉帧
- 设置不超过 4 组，每组一屏可看完
- 首屏只露 3 个核心入口
- 权限仅保留：读取媒体音频、通知、网络（仅插件取源使用）
- 除播放前台服务外，不新增任何常驻后台服务
- arm64 单包体积目标 ≤ 30MB

---

## 4. 信息架构

### 4.1 底部导航（3 个 Tab）

| Tab | 内容 |
|---|---|
| 音乐 | 本地曲库入口、最近播放、继续听、歌单入口 |
| 搜索 | 本地 + 插件统一搜索框，结果聚合 |
| 我的 | 歌单、收藏、最近播放、设置入口 |

### 4.2 独立页面

- 播放页（全屏，含竖屏 / 横屏双态）
- 歌词舞台（播放页上滑或展开）
- 曲库详情（专辑 / 歌手 / 歌单）
- 设置（外观 / 播放 / 音源 / 隐私 四组）
- 插件管理（安装、启用、能力展示）

### 4.3 首屏三入口

`搜索`、`播放（继续听 / 迷你播放器）`、`本地曲库`。

---

## 5. UI 设计规范

### 5.1 设计语言方向

- 关键词：通透、柔和光感、圆润、留白、呼吸感
- 层次：中性底色 + 极浅层次 + 半透明面板 + 轻柔高光；避免厚重阴影与高饱和大色块
- 动态主题：默认主题 + 封面取色主题，明暗双模式自动跟随系统
- 自有识别度：不照搬任何现有播放器，保持"予音"的统一视觉语言

### 5.2 设计令牌（建议基线，落地时固化进代码）

| 类别 | 规范 |
|---|---|
| 间距 | 4 基准：4 / 8 / 12 / 16 / 20 / 24 / 32 |
| 圆角 | 8（控件）/ 16（卡片）/ 24（大面板或播放器）/ full（胶囊） |
| 字号 | 12 说明 / 14 正文 / 16 标题 / 20 页面标题 / 28 强调数字（仅播放页关键数字） |
| 色彩 | 中性色基底 + 语义色 + 动态主色（封面取色），不用彩虹色堆分类 |
| 动效 | 120ms（反馈）/ 200ms（常规转场）/ 320ms（页面或播放器展开）；统一缓动曲线 |
| 触感 | 关键操作轻触觉反馈，不滥用 |

### 5.3 布局规则

- 竖屏与横屏两套 UI 独立维护，互不共用布局逻辑；横屏按手机 / 平板断点自适应
- 触控热区不小于 44dp；列表与播放控制可单手操作
- 动效性能优先：玻璃与模糊效果在低端机自动降级，提供"减弱动效"开关
- 无障碍：关键按钮有语义标签，对比度达标，动态字体可用

### 5.4 视觉走查清单

- 首屏无多余入口、无解释性长文案
- 所有空态、加载态、错误态设计完整
- 深色模式与浅色模式同等对待
- 不能出现"像某个现有播放器"的整体观感

---

## 6. 技术方案（已确认）

> 以下方案已于 2026-12-19 拍板确认，作为 0.0.1 的正式技术基线。

### 6.1 技术栈

| 层 | 方案 |
|---|---|
| 应用框架 | React Native + TypeScript（New Architecture） |
| 版本基线 | React Native 0.89.1 / React 19.3.0 / TypeScript 6.0 |
| 目标平台 | Android 优先，iOS 后置 |
| 应用 ID | `com.yuune.app` |
| 最低系统 | Android 8.0（minSdk 26），targetSdk 跟随最新稳定版 |
| 音频引擎 | Android 原生 Media3 / ExoPlayer + 前台服务 |
| 动效 | Reanimated（worklet 规范严格约束） |
| 状态管理 | 轻量方案，禁止重型全家桶 |
| 本地存储 | 轻量本地数据库 / 键值存储，纯本地、可清空 |
| 插件运行时 | JS 沙箱，插件声明 `capabilities`，宿主按能力渲染或隐藏入口 |
| CI / 构建 | GitHub Actions 云端完成类型检查、Lint、单测、打包 Android APK |

### 6.2 分层架构（建议）

```
src/
  design/      设计令牌、主题、取色算法
  core/        业务核心（不含 React）：播放、队列、取源、插件、歌词、曲库
  features/    业务 UI：音乐、搜索、我的、播放页、设置
  native/      原生桥接：音频引擎、系统通知、媒体库扫描
  plugins/     插件类型定义与示例
android/       原生播放服务、通知栏、媒体库能力
.github/       GitHub Actions 工作流
```

关键约定：

- 本地文件与插件音源走统一的"解析阶梯"：本地文件 → 插件原平台 → 插件内同歌手同歌换源 → 无源
- 播放核心与 UI 解耦，UI 不直接操作原生通道
- 插件能力驱动 UI：不支持的能力对应入口自动隐藏

### 6.3 权限清单（只留必需）

- 读取媒体音频（Android 13+ 为 `READ_MEDIA_AUDIO`，低版本仅音频读取）
- 通知（Android 13+）
- 前台播放服务（媒体播放）
- 网络（仅插件取源使用；不用于任何统计或上报）

### 6.4 性能预算

| 指标 | 目标 |
|---|---|
| 冷启动 | 首屏可交互 < 1.5s |
| 切歌 | 本地 < 200ms |
| 帧率 | 60fps，转场不掉帧 |
| 包体 | arm64 单包 ≤ 30MB |
| 权限 | 不超过清单内 4 项 |

---

## 7. 开发协作规范

### 7.1 本地与云端分工

- **本地只做**：写代码、看代码、整理文档、代码审查
- **本地不做**：不安装移动端构建产物，不运行 Gradle / Xcode 打包，不本地编译 App
- **云端负责**：依赖安装、类型检查、Lint、单元测试、APK 打包、产物上传（全部在 GitHub Actions）
- 开发环境保留在 `E:\Dev-Env`，仅作环境兜底，不再用于本地编译

### 7.2 版本与分支

- 版本从 `0.0.1` 起步，遵循语义化版本；一个版本只做一个明确目标
- 分支：`main`（稳定）+ `feat/*`、`fix/*`
- 提交信息：`type(scope): summary`，例如 `feat(player): add queue sheet`
- 不提交任何密钥、签名文件、构建产物

### 7.3 质量门禁（在云端跑）

- TypeScript 类型检查零错误
- ESLint 零警告
- 核心模块单测覆盖（目标 ≥ 60%，核心 ≥ 80%）
- GitHub Actions 构建通过并产出可安装 APK
- 涉及 UI 的改动需附真机或模拟器截图
- 新增依赖需说明理由；禁止引入统计、广告、隐私采集类 SDK

### 7.4 文档与交接

- 每完成一个开发步骤，先停下做正确性检查与代码审查，再更新本文档
- 架构或范围变化必须同步写入本文档
- 新功能进入开发前先对照第 2.3 节红线清单

---

## 8. 0.0.1 里程碑

| 阶段 | 目标 | 验收 |
|---|---|---|
| M0 仓库地基（已完成） | 开源协议、README、GitHub Actions 最小工作流（检查 + 云端出包）、工程脚手架 | 云端能跑通并产出 APK 产物（CI 全绿；artifact `yuune-apk-1` 9 MB） |
| M1 设计系统与外壳（代码完成，待真机走查） | 设计令牌、主题与封面取色、3 Tab 导航、空态与加载态 | 视觉走查通过 |
| M2 本地曲库与播放（代码完成，待真机实测） | 权限引导、媒体库扫描、播放核心、队列、通知栏与锁屏控制、睡眠定时 | 本地曲库可播、可切、可后台 |
| M3 播放页与可玩性（代码完成，待真机实测） | 竖 / 横双态播放页、3 套布局、歌词舞台、手势与转场 | 首屏到出声 ≤ 2 次点击、60fps |
| M4 插件音源（代码完成，待真机实测） | 插件运行时、能力声明、统一搜索、换源链路 | 插件可装可用，缺省能力自动隐藏 |
| M5 打磨发布（持续） | 性能验收、无障碍、深浅色、安装包体积、发布说明 | 0.0.1 验收清单全过 |

---

## 9. 0.0.1 验收清单

- [ ] 云端 Actions 能完成检查并产出可安装 APK
- [ ] 首屏三入口清晰，无多余功能入口
- [ ] 本地音乐可扫描、搜索、播放、切歌、后台播放
- [ ] 播放页竖 / 横双态正常，布局切换与歌词展示可用
- [ ] 封面取色主题、深浅模式正常
- [ ] 插件音源可安装、搜索、播放、换源
- [ ] 设置仅四组，无下载、备份、海报、MV、评论等入口
- [ ] 权限仅清单内 4 项
- [ ] 启动 < 1.5s、本地切歌 < 200ms、arm64 包 ≤ 30MB
- [ ] 无统计、广告、云端 AI、隐私采集代码

---

## 10. 风险与决策记录

### 已识别的风险

| 风险 | 应对 |
|---|---|
| 范围膨胀（"可玩性"变成堆功能） | 严格执行红线清单与"增一删一" |
| RN 上玻璃 / 模糊动效在低端机掉帧 | 轻量实现 + 低端机降级 + 减弱动效开关 |
| 插件音源的合规与失效风险 | App 不内置音源、不破解 VIP、不碰灰色下载，只做解析框架 |
| 仅云端构建导致反馈变慢 | 云端正向检查前置，每次工作流都归档 APK 产物 |
| 只做安卓导致后续 iOS 返工 | 核心与 UI 分层，平台差异收敛到 native 层 |

### 已拍板决策（2026-12-19）

| 事项 | 决定 |
|---|---|
| 技术栈 | React Native + TypeScript（New Architecture） |
| 开源协议 | AGPL-3.0 |
| 平台范围 | Android 优先，iOS 后置 |
| Actions 触发 | PR 自动校验；发布构建手动触发（workflow_dispatch / tag） |
| 应用 ID / 最低系统 | `com.yuune.app` / Android 8.0（minSdk 26） |
| 听歌回顾 | 保留轻量版，纯本地、零权限、零网络 |

---

## 11. 变更记录

| 日期 | 版本 | 内容 |
|---|---|---|
| 2026-12-19 | v0.1 | 初版：确立予音 Yuune 0.0.1 定位、原则、范围、设计规范、开发流程与里程碑 |
| 2026-12-19 | v0.2 | 拍板技术栈、AGPL-3.0 协议、平台范围、Actions 触发策略、应用 ID 与最低系统、听歌回顾保留轻量版 |
| 2026-12-19 | v0.3 | M0 完成：RN 0.89.1 工程骨架、品牌启动屏、设计令牌雏形、CI 与 Android Build 云端工作流均验证通过（APK 9 MB） |
| 2026-12-19 | v0.4 | M1–M5 代码全部落地：完整设计系统与取色主题、三 Tab 外壳、本地曲库与 Media3 播放服务（通知栏 / 锁屏 / 音频焦点 / 睡眠定时）、竖横双态播放页（3 布局、歌词舞台、手势）、声明式插件运行时与统一搜索 / 换源、歌单收藏与听歌回顾、四组设置、单元测试与文档。待云端 CI 通过后手动触发 Android Build 真机实测 |
| 2026-12-19 | v0.5 | M5 打磨：曲库 / 专辑歌手 / 歌单 / 搜索 / 播放队列改为 FlatList 虚拟化；续听进度持久化（播放中每 5 秒及切歌、暂停、拖动时保存，重开应用恢复位置并在播放时续播）；播放页封面尺寸同时受屏幕高度约束适配小屏；进度条调整无障碍角色与步进操作、搜索框补无障碍标签 |
| 2026-12-19 | v0.6 | 播放链路真机健壮性修复：续播起点随 `playQueue` 一次性下发给播放服务，消除首次播放时「配置 / seek 早于服务创建被丢弃」的竞态；服务未创建时的循环 / 随机 / 音量配置暂存并在队列加载后补应用；换源保留当前播放位置；清空本地数据时同步清空原生播放队列与通知；退到后台立即落盘续听进度；权限被永久拒绝时补充系统设置引导文案 |
| 2026-12-19 | v0.7 | 视觉与可玩性大改（纯 JS/TS，不新增依赖、权限、入口）：新增氛围柔光背景、纯 View 线性图标集、跳动均衡器、可切换黑胶唱片的大封面、播放动作栏；统一玻璃胶囊 Tab / 迷你播放器 / 底部弹层 / 输入框 / 卡片圆角与阴影层次；首页、播放页三布局、歌词舞台与全部子页同步重做视觉，全部动效尊重减弱动效开关 |
| 2026-12-19 | v0.8 | 融合 Folia 风格歌词舞台与 UI 特效：新增舞台光束 + 漂浮粒子、封面氛围底图缓慢缩放、歌词当前行光晕 + 上浮淡入 + 主色短线动画、舞台底部声波 + 进度 + 播放控制条；播放键播放中双扩散声波环、封面光晕呼吸、播放页整体叠加柔光束；设计稿同步补充歌词舞台特效屏 |
| 2026-12-19 | v0.9 | 音源适配改进：新增本地插件文件导入（系统文件选择器，无需新增存储权限），网络链接安装支持直接清单地址，并可输入 GitHub / Gitee 仓库、tree 目录、blob 文件链接自动查找并校验插件清单；插件卡片展示安装来源，安装弹窗补充输入提示，新增插件源解析单元测试 |
| 2026-12-19 | v0.10 | 音源适配 MusicFree 兼容 + 图标补齐：新增 Android 隔离 WebView JS 插件沙箱与同步 HTTP 代理，内置 axios / cheerio / crypto-js / qs / he / dayjs 等兼容层，可直接导入 MusicFree `.js` 音源（本地 / 直链 / GitHub / Gitee blob 与单音源仓库自动发现），接入搜索、播放解析与歌词；替换默认启动图标为予音品牌自适应图标（含全密度方形 / 圆形 PNG），补齐 `play`、`file`、`link`、`repo`、`folder`、`trash`、`info`、`lock` 图标并用于插件入口与曲目菜单 |

---

## 12. 0.0.1 实现落地记录（v0.4）

### 12.1 新增依赖与理由

| 依赖 | 用途 | 说明 |
|---|---|---|
| `androidx.media3:media3-exoplayer:1.5.1` | 音频播放引擎 | Android 原生层唯一新增播放依赖，替代自研播放器 |
| `androidx.media3:media3-session:1.5.1` | 媒体会话 / 通知栏 / 锁屏控制 | 前台服务 `PlaybackService` 驱动通知与媒体按键 |
| `androidx.media3:media3-common:1.5.1` | 媒体公共模型 | MediaItem / MediaMetadata 等 |

JS 侧未新增任何第三方依赖：导航、底部弹层、进度条、手势、图标（基础图形绘制）均为自研，保持包体轻量与可控。

### 12.2 原生桥接（`YuuneNative`）

- 权限：`checkAudioPermission` / `requestAudioPermission`（Android 13+ `READ_MEDIA_AUDIO`，低版本 `READ_EXTERNAL_STORAGE`）/ `requestNotificationPermission`
- 曲库：`scanAudio` 通过 MediaStore 扫描本机音乐（标题 / 歌手 / 专辑 / 封面 / 时长 / 添加时间）
- 播放：`playQueue` 启动前台服务播放；`pause` / `resume` / `seekTo` / `skipNext` / `skipPrevious` / `setRepeatMode` / `setShuffle` / `setVolume` / `insertNext` / `removeAt` / `seekToIndex` / `getPlaybackState`；事件 `YuunePlaybackState` 推送状态与进度
- 取色：`getDominantColor` 纯本地解码封面缩略图并分桶取主色（失败时由 JS 按曲目标识生成稳定种子色）
- 存储：`storageGet` / `storageSet` / `storageRemove` 使用 SharedPreferences（`yuune_store`）
- 歌词：`setLyricLine` 通过独立的低优先级静音通知展示当前歌词行（不修改播放器元数据、不打断播放）
- 插件文件：`pickPluginFile` 通过系统 SAF 文件选择器（`ACTION_OPEN_DOCUMENT`）读取本地插件文本，返回文件名与内容（上限 1 MB），取消返回 `null`，无需新增存储权限
- MusicFree 沙箱：`musicFreeLoad` / `musicFreeInvoke` 驱动 `MusicFreeSandbox`（不可见隔离 WebView，仅挂载 `YuuneHost.request` 同步 HTTP 代理与结果回调），`assets/musicfree/runtime.js` 提供 CommonJS 装载、axios / cheerio / crypto-js / dayjs / qs / he / big-integer / webdav(占位) 兼容层与 MusicFree 方法调用

### 12.3 关键设计决策

| 事项 | 决策 |
|---|---|
| 插件沙箱 | 声明式 JSON 清单（HTTP 请求模板 + JSON 路径映射）仍在宿主内安全解析执行；MusicFree JS 插件改为在隔离 WebView 沙箱中运行，仅开放网络请求桥接（无文件 / 设备权限），能力 `search` / `resolve` / `lyrics` 缺失或未启用时入口自动隐藏；清单与脚本可通过本地文件、网络直链、GitHub / Gitee 仓库链接导入 |
| 播放核心与 UI 解耦 | `PlayerProvider` 统一封装解析阶梯（本地文件 → 插件直接地址 → 插件 resolve → 无源）与原生通道，UI 不直接调用桥接 |
| 竖横双态 | `PlayerPortrait` 与 `PlayerLandscape` 为两个独立布局文件，互不共用布局逻辑，仅共享数据 props |
| 睡眠定时 | JS 计时 + 原生 `setVolume` 末 30 秒渐弱后暂停，不新增常驻服务 |
| 桌面歌词 | 默认关闭；移除原通知栏歌词，改为可选悬浮窗（SYSTEM_ALERT_WINDOW），由原生 `DesktopLyricService` 展示并支持拖动，权限在开启开关时按需申请 |
| 权限红线 | INTERNET、READ_MEDIA_AUDIO（含低版本 READ_EXTERNAL_STORAGE）、POST_NOTIFICATIONS、FOREGROUND_SERVICE(_MEDIA_PLAYBACK)；仅桌面歌词开关需要 SYSTEM_ALERT_WINDOW |

### 12.4 目录落点

- `src/design/`：`tokens.ts`、`color.ts`（色值 / 取色 / 明暗可读性）、`theme.tsx`、`components/`（Cover、TrackRow、BottomSheet、PageHeader、TransportIcon 等）
- `src/core/`：`player/`（`PlayerProvider`、`queue`）、`library/`（`LibraryProvider`、`grouping`）、`plugins/`（`pluginRuntime`、`pluginSource`、`musicFreeRuntime`、`PluginProvider`）、`search/searchAll`、`lyrics`、`stats/recap`、`settings/SettingsProvider`、`storage`
- `src/features/`：`navigation/`、`music/`、`search/`、`me/`、`library/`、`playlist/`、`track/`、`player/`、`settings/`、`plugins/`、`recap/`
- `android/.../yuune/app/`：`YuuneNativeModule.kt`、`YuunePackage.kt`、`MusicFreeSandbox.kt`、`media/ColorExtractor.kt`、`playback/PlaybackService.kt`、`playback/DesktopLyricService.kt`、`playback/PlaybackBus.kt`；通知栏布局 `res/layout/notification_player.xml` 与配套 drawable
- `android/app/src/main/assets/musicfree/`：`runtime.js`（MusicFree 兼容运行时）、`crypto-js.min.js`（MIT 协议，沙箱内置）

### 12.5 质量门禁

- 单测：`__tests__/` 覆盖 LRC 解析、颜色工具、队列规则、听歌回顾聚合、插件运行时（校验 / 搜索 / 解析 / 歌词）、插件来源解析（本地 / 直链 / GitHub / Gitee 仓库与 blob 链接 / MusicFree JS 发现）、MusicFree 兼容映射（清单构建 / 曲目映射 / 歌词提取）、统一搜索与换源候选、App 外壳渲染
- 本地网络不可用，类型检查 / Lint / 单测与 APK 打包统一由 GitHub Actions 验证；全部开发完成后才手动触发 `Android Build` 出包真机实测

### 12.6 M5 打磨记录（v0.5）

- 列表虚拟化：`LibraryScreen`（歌曲 / 专辑 / 歌手三种数据源）、`CollectionScreen`、`PlaylistScreen`、`SearchScreen`（本地与插件结果扁平化为统一列表）与播放队列弹层均改用 `FlatList`；`BottomSheet` 新增 `scrollable` 开关，队列弹层关闭内置 `ScrollView` 避免嵌套滚动，睡眠定时等短内容仍沿用内置滚动
- 续听进度：`yuune.player.v1` 会话数据新增 `position` 字段；恢复时暂停且不自动出声，位置按曲目时长裁剪（距结尾 1 秒内不恢复），点击播放后从上次位置续播；播放中每 5 秒、切歌、暂停 / 恢复与拖动进度时写入
- 小屏适配：竖屏封面尺寸取「屏宽 - 72、屏高 34%、320」三者最小值并设下限；横屏封面尺寸扣除顶部栏与曲目信息高度后设下限，小屏横屏不再溢出
- 无障碍：进度条标记为 `adjustable`，提供当前值播报与快进 / 快退 5 秒无障碍动作；搜索输入框补充「搜索歌曲」标签

### 12.7 播放链路健壮性修复（v0.6）

- 续播起点原子化：`playQueue` 原生参数新增 `startPositionMs`，通过 `EXTRA_START_POSITION` 随播放队列一起下发，`PlaybackService` 使用 `setMediaItems(items, startIndex, startPosition)` 直接定位，不再依赖「先 playQueue 再 seekTo」的时序；JS 侧按曲目时长裁剪起点，换源（`replaceCurrentTrack`）同样保留当前进度
- 配置动作暂存：`PlaybackService.runWhenReady` 暂存服务尚未创建时的循环模式、随机、音量设置，队列加载完成（`handlePlayQueue`）后按顺序补应用，修复首次播放后设置不生效的问题；`seekTo` 等依赖队列的动作仍只在服务存活时执行
- 清空队列：新增原生 `clearQueue` 与 JS `playerClearQueue`，清空本地数据时停止播放并清空原生队列，避免通知栏残留旧曲目
- 续听落盘：监听 `AppState` 切到后台时立即保存队列与进度
- 权限引导：永久拒绝读取音频权限时，曲库与首页空态补充前往系统设置的提示文案

### 12.8 视觉与可玩性升级（v0.7）

- 设计基础：`tokens.ts` 扩展完整间距 / 圆角刻度，新增 `surfaceGlass`、`accentGlow`、`borderStrong`、`highlight`、`shadow` 等主题色；`theme.tsx` 在封面取色时同步重算 `accentGlow`；新增 `motion.ts` 统一判断减弱动效与测试环境（测试中不启动循环动画）
- 新组件（全部纯 View / RN 自带 Animated 实现，零新增依赖）：
  - `AmbientBackdrop`：三枚缓慢漂移的大柔光斑，跟随封面取色主色与明暗模式
  - `Icon`：24 个线性图标（搜索 / 音乐 / 我的 / 心形 / 队列 / 歌词 / 定时 / 循环 / 随机 / 换源 / 书架 / 星光 / 唱片 / 统计等），替代界面里的文本符号
  - `EqualizerBars`：播放中跳动的迷你均衡器，暂停或减弱动效时保持静止
  - `VinylCover`：大封面带双层主色光晕；轻点封面在方圆封面与旋转黑胶唱片间切换（暂停或减弱动效停止旋转），右下角唱片徽章提示可玩入口
  - `PlayerActions`：竖横屏共用的底部动作栏（歌词 / 队列 / 定时 / 换源，图标 + 文字）
- 组件升级：`Cover` 无图时用装饰色块、半透明斜光、圆环与大字首字母组成艺术封面，有图时叠加斜向高光与内描边；`TrackRow` 默认展示封面、选中行主色胶囊底 + 跳动均衡器、更多按钮改图标；`TransportControls` 大号主色播放键带光晕与投影、循环 / 随机图标化并带激活底色；`PrimaryButton`、`PageHeader`、`EmptyState`、`Toast`、`BottomSheet`、`ActionSheet`、`PromptModal`、`Slider` 统一更大圆角、阴影层次、按压反馈与拖动光晕
- 页面重做：
  - `RootNavigator`：启动屏加柔光与 Logo 圆徽；底部三 Tab 改浮动玻璃胶囊，图标 + 文案，选中项主色胶囊底
  - `MusicScreen`：柔光背景 + 品牌头 + 圆形搜索按钮；「继续听」大卡带装饰光斑、投影封面与带阴影播放键；本地曲库入口图标徽章卡；最近播放 / 歌单卡重做（当前播放带均衡器角标）
  - 播放页竖屏 / 横屏：全屏柔光；玻璃圆形返回 / 布局胶囊；封面 / 留白 / 歌词剧场三布局同步升级（留白布局歌词进玻璃卡、剧场布局歌名玻璃胶囊）；收藏按钮图标化；大号播放键、图标化动作栏
  - `LyricsView` / `LyricsStage`：当前行更大更粗并带主色下划短线，其余行渐隐；歌词舞台加柔光、图标化收起按钮、同心光环空态与提示胶囊
  - `SearchScreen` / `MeScreen` / `LibraryScreen` / `CollectionScreen` / `PlaylistScreen` / `RecapScreen` / `SettingsScreen` / `PluginsScreen`：统一柔光背景、玻璃搜索框、图标徽章入口、歌单 / 收藏 / 专辑大封面卡片、分段胶囊、排行徽章、统计卡与插件卡阴影层次
- 保持约束：三 Tab 与首屏三入口不变，未新增权限、依赖、网络请求、一级入口；保留全部既有文案与无障碍标签，App 外壳测试断言不变；所有循环动效在减弱动效或测试环境静止

### 12.9 Folia 风格歌词舞台与 UI 特效融合（v0.8）

- `StageFx`（新组件）：纯 View + 原生驱动 Animated 实现三道缓慢摆动的主色 / 暖橙 / 淡紫光束，以及最多 10 枚上浮渐隐的漂浮粒子；减弱动效或测试环境静止在固定构图
- `LyricsStage` 全场升级：
  - 背景：超大当前封面以 -8° 倾斜、缓慢缩放漂移作氛围底图，叠加柔光遮罩、氛围柔光与舞台光束粒子
  - 歌词：`LyricsView` 重写为独立逐行动画组件，当前行切换时上浮淡入、缩放聚焦，下方主色短线展开，背后主色柔和光晕；其余行按距离渐隐；减弱动效时直接切换
  - 页脚：五柱声波可视化 + 播放 / 暂停按钮 + 可拖动进度条与时间，保留点歌词跳转与「收起」按钮；空歌词态同心光环不变
  - 进入动画：整屏淡入并自下向上滑入
- 播放页 UI 特效：
  - `TransportControls`：播放中主播放键外圈两道错峰扩散的声波环（2s 循环，暂停 / 减弱动效隐藏）
  - `VinylCover`：封面与黑胶两层主色光晕随播放呼吸缩放
  - `PlayerPortrait` / `PlayerLandscape`：在氛围柔光之上叠加低强度光束，统一 Folia 风格的流动光感
- 设计稿 `design/mockup-v0.7.html` 的歌词舞台屏同步更新为：封面氛围底图、光束粒子、当前行光晕与底部声波控制条
- 保持约束：不新增依赖 / 权限 / 入口，所有新增动画继续复用 `motionEnabled` 尊重减弱动效与测试环境；原有播放控制、手势、队列与睡眠定时逻辑不变

### 12.10 音源插件导入适配改进（v0.9）

- 本地插件导入：`YuuneNativeModule.pickPluginFile` 用系统文件选择器读取 JSON / 文本 / JS 文件（`ACTION_OPEN_DOCUMENT`，最多 1 MB，取消返回 `null`），`PluginProvider.installFromFile` 解析校验后安装；无需任何存储权限
- 网络链接：`installFromUrl` 改为 `pluginSource.fetchPluginSource`，保留清单直链安装；自动补全缺失的 `https://`，统一网络失败与状态码错误提示
- GitHub / Gitee 仓库自动获取：
  - 支持仓库主页、`tree/{分支}/{目录}`、`blob/{分支}/{文件}`、`raw` 链接
  - `blob` 链接直接转换为 raw 地址下载；仓库 / 目录链接优先通过 GitHub API 或 Gitee API v5 获取默认分支与递归文件树，按优先级（`yuune-plugin.json`、`plugin.json`、`manifest.json` 等）筛选 JSON 候选，跳过 `package.json` 等无关文件并逐个校验清单；API 不可用时回退到 `main` / `master` 常见文件名探测
  - 仓库链接自动解析失败时给出明确提示（未找到清单 / 找到 JSON 但清单无效）
- `PluginsScreen`：新增「导入本地文件」「网络链接」「GitHub / Gitee 仓库」入口组成导入操作区，保留粘贴 JSON 与示例模板；安装弹窗支持提示文案，插件卡片展示安装来源（如 `本地文件 · plugin.json`、`GitHub · owner/repo`）
- 单测：新增 `__tests__/pluginSource.test.ts` 覆盖直链、GitHub / Gitee 仓库发现、blob 转换、子目录有效清单筛选与错误提示
- 保持约束：仍不内置任何音源、不新增权限 / 一级入口；声明式 JSON 格式与运行时能力不变

### 12.11 MusicFree 音源兼容与图标补齐（v0.10）

- MusicFree 兼容沙箱（Android）：
  - `MusicFreeSandbox.kt` 在不可见 1×1 WebView 中加载本地打包的运行时，通过 `YuuneHost.request` 同步 HTTP 代理完成插件网络请求（支持重定向、gzip、字符集、4 MB 上限、15s 超时），结果通过 `onResult` 回调到 RN Promise；WebView 禁用文件访问、内容访问、新窗口与外部导航
  - `assets/musicfree/runtime.js`：CommonJS 包装执行插件脚本，按 `module.exports.default ?? module.exports` 取定义；提供 axios 兼容层（get/post/put/delete/patch/request/create/interceptors/params/headers/timeout）、基于 DOMParser 的 cheerio 兼容层、crypto-js（随包内置 4.2.0，MIT）、dayjs / qs / he / big-integer 轻量兼容与 webdav 占位；同时覆盖 `fetch` 为原生代理实现，绕开 WebView CORS
  - 支持 MusicFree 常见方法：`search`、`getMediaSource`、`getLyric`（其余方法记录在 meta 中，后续可扩展）
- JS / TS 接入：
  - `pluginSource.ts`：仓库 / 目录自动发现除 JSON 清单外，支持单音源 `.js` 自动下载（跳过 webpack 等配置脚本）；多音源仓库提示用户打开具体 `.js` 文件复制 blob / raw 链接；`blob` 链接已天然转换为 raw 直链
  - `musicFreeRuntime.ts`：检测 MusicFree 脚本、通过沙箱加载并生成稳定的 `mf-*` 插件 id 与合成 manifest（按方法映射 search / resolve / lyrics 能力）；`search` 结果映射为 `Track` 并把原始曲目 JSON 存入 `Track.pluginRaw`，换源 / 播放解析时把原始对象传回 `getMediaSource`，歌词提取兼容字符串与 `{ rawLrc | lyric | data }`
  - `PluginProvider`：`installFromText` 自动区分声明式 JSON 与 MusicFree JS；搜索、`resolveTrack`、歌词获取按 `engine === 'musicfree'` 分流；本地文件上限提升到 1 MB
  - `PluginsScreen`：按钮改「导入本地插件 / 网络链接 / GitHub / Gitee 仓库 / 粘贴 JSON / JS 清单 / 示例模板」并配图标，插件卡片显示 `MusicFree · v版本` 与「MusicFree 沙箱 · 来源」
- 图标补齐：
  - 启动图标：替换默认图标为「奶油唱片 + 主色音符 + 星芒」品牌图标；生成 mdpi–xxxhdpi 方形 / 圆形 PNG，新增 `mipmap-anydpi-v26` 自适应图标（背景渐变 Vector + 前景 Vector）
  - UI 图标：`Icon` 增至 32 个，新增 `play` / `file` / `link` / `repo` / `folder` / `trash` / `info` / `lock`；`PrimaryButton` 支持可选图标；曲目操作菜单（下一首播放 / 收藏 / 添加到歌单 / 同歌换源 / 查看歌手专辑 / 移除）与插件导入按钮全部配图标
- 测试：`pluginSource.test.ts` 增加 MusicFree blob / 单音源仓库 / 多音源提示用例；新增 `musicFreeRuntime.test.ts` 覆盖脚本识别、manifest、曲目映射、原始数据回传与歌词提取；Node 本地校验了运行时对真实社区 `5sing.js` 插件（webpack/Parcel 产物，依赖 axios / cheerio / crypto-js）的装载
- 安全边界与限制：MusicFree 插件属于第三方 JS，仅在隔离 WebView 中运行，桥接只提供 HTTP 请求与结果回传，不暴露文件系统、设备信息或执行任意原生方法；`usesCleartextTraffic` 开启以兼容部分 HTTP 音源接口；WebDAV / Navidrome 等依赖 webdav 库的高级音源暂仅提供占位，不支持时会返回明确错误

### 12.12 本地音乐自动识别与信息补齐（v0.11）

- 本地标签清洗（`src/core/library/enrichment.ts`）：扫描到本地曲目后，自动去掉扩展名与序号前缀，识别「歌手 - 歌名」「【歌手】歌名」结构，补全缺失的歌手 / 标题 / 专辑，并清理标题里重复的歌手前缀；新增 `fileName` 字段保留原始文件名用于识别兜底
- 真实封面探测：Android 端 `scanAudio` 读取 `DISPLAY_NAME` 作为 `fileName`，按 `albumId` 缓存探测 `content://media/external/audio/albumart/<id>` 是否可打开，只有确实存在专辑封面时才写入 `albumArtUri`，避免无封面曲目显示破图或误判为已补齐
- 在线自动补齐：
  - `PluginProvider.findBestMatch`：用本地曲目的「歌名 歌手 / 歌名」关键词搜索已启用的搜索插件，按标题、歌手与时长综合评分选出最佳候选并缓存；插件安装 / 删除 / 启停 / 重置时清空匹配缓存
  - `PluginProvider.fetchLyrics`：本地曲目先匹配候选，再用候选曲目（含 MusicFree 原始 `pluginRaw`）向具备歌词能力的插件请求歌词，缓存按本地曲目 id 存取；匹配失败时仍回退原插件循环
  - `LibraryProvider` 调换到 `PluginProvider` 内层，后台以并发 2 自动补齐缺失封面 / 歌手 / 专辑 / 标题，同步更新曲库、收藏、最近播放与歌单；按 12 首预算预取歌词；补齐结果写入 `yuune.metadata.v1` 缓存，同一插件组合 7 天内不重复尝试，换源或安装新插件后自动重试
  - `LibraryScreen` 在排序栏上方显示「正在自动识别本地音乐 · 已补齐 N 首」进度提示
- 测试：新增 `__tests__/enrichment.test.ts` 覆盖标签清洗、文件名兜底、候选评分、补丁应用、缓存序列化与重试策略；重置用户数据会同时清空识别缓存

### 12.13 全应用自检优化（v0.12）

- 播放性能：将播放进度从主 `PlayerContext` 拆出为 `PlayerProgressContext` / `usePlayerProgress()`，只有播放页、迷你播放器与歌词增强订阅 500ms 进度刷新，曲库、搜索、导航等页面不再随进度整树重渲染；播放器原生报错时主动弹出提示
- 本地识别可靠性：音源整体请求失败时 `findBestMatch` 返回 `undefined` 并中止本轮补齐，不再把失败误记为「已尝试」而 7 天不重试；重置本地数据时立即取消后台补齐任务并递增扫描版本
- 歌词缓存一致性：`PluginProvider` 增加 `cacheRevision`，安装 / 卸载 / 启停 / 重置插件时失效解析后的歌词缓存；请求异常不再写入空歌词缓存
- 请求超时：声明式插件请求（搜索 / 解析 / 歌词 / 仓库导入）统一加 15 秒超时，避免网络异常时一直转圈
- 动态取色增强：原生 `ColorExtractor` 支持在线 http(s) 封面下载与 64 条内存缓存，失败自动回退；JS 侧增加 120 条取色缓存，减少重复解码；播放启动页的「继续听」队列补齐当前曲目，避免最近播放不含当前曲时误播第一首
- 播放细节：状态栏歌词通知渠道只创建一次，清空队列时同步清除歌词通知；MusicFree 沙箱重定向遵循 301/302/303 方法转换并更新环境版本号
- 测试：`pluginRuntime.test.ts` 增加 `withTimeout` 超时用例

### 12.14 播放地址刷新、队列解析限流与权限回扫（v0.13）

- 过期播放地址处理：`Track` 新增 `resolved / resolvedAt / originalUri`，插件解析出的临时地址标记来源并保留原始 uri；超过 10 分钟后再次播放会重新解析，原生返回播放错误时自动重新解析当前曲目并原地替换一次（15 秒内不重复重试，避免死循环）
- 队列解析限流：`prepareQueue` 改为有界并发（4 并发）并优先解析当前曲目，再按顺序补齐队列，避免大歌单一次性发起大量插件请求
- 权限体验：音频权限被拒绝时按钮改为「去系统设置授权」并打开系统设置页；从后台返回前台且尚未授权时自动重新检查并扫描，无需手动再点
- 通知权限：首次成功开始播放时主动申请 Android 13+ 通知权限，保证媒体通知与状态栏歌词能正常显示
- 测试：`queue.test.ts` 增加播放地址解析与过期刷新判断、有界并发映射用例

### 12.15 进度实时刷新、真实收听时长与歌词舞台重设计（v0.14）

- 修复进度条 / 歌词不跟随播放：原生 `getPlaybackState` 不再返回播放开始时的旧快照，改为在主线程实时读取 `PlaybackService.snapshotState()`（ExoPlayer 当前进度、时长、状态），JS 500ms 轮询拿到真实进度，歌词高亮与进度条随播放实时推进
- 修复听歌分钟数暴涨：`PlayEvent` 新增 `listenedMs`，`LibraryProvider.recordPlay` 只记 0 起始值并返回事件时间戳；`PlayerProvider` 仅在 `status === 'playing'` 时按真实时间累计（每 10 秒落盘一次，暂停 / 切歌时立即结算），听歌回顾按 `listenedMs` 计算累计分钟；旧版缺少真实时长的历史记录按 0 计，不再把整首歌时长算进去
- 重新设计歌词舞台：移除旋转放大的封面底、光斑圆角块、粒子 / 声波装饰与所有解释文字；改为干净底 + 左上角小封面与歌名歌手 + 右上角圆形收起按钮；歌词采用居中窗口式排版，当前行按宽度自适应字号、加粗高亮，上下行按距离渐隐，去掉突兀的圆角高亮框和下划线；底部提供进度条、时间、上一首 / 播放 / 下一首完整控制
- 歌词通用视图同步重做：`LyricsView` 统一「当前行放大 + 上下行渐隐」的干净层次，自动按屏幕宽度适配长句字号，减少两行换行的拥挤感；透明度和缩放随激活状态平滑过渡
- 全应用文案减法：设置页移除各开关下的解释小字、隐私说明段与清空数据提示；音乐页移除口号、空态说明与曲库状态解释；曲库 / 搜索 / 收藏 / 歌单 / 插件 / 听歌回顾 / 播放器移除全部描述性副文案与提示小字，仅保留必要标签与数据计数
- 测试：`recap.test.ts` 增加按真实收听时长统计、旧记录缺省按 0 计算的用例

### 12.16 三套高颜值播放版本与沉浸歌词重做（v0.15）

参考 Apple Music、Spotify、小红书热门概念播放器等优秀设计，重做竖屏播放页与沉浸歌词模式，不再使用杂乱的旋转封面、光斑和胶囊高亮框：

- **极简（minimal）**：干净留白底，左上小封面 + 歌名歌手 + 收藏，左对齐大字歌词当前行使用主题强调色加粗、其余行按距离渐隐；底部细进度条 + 简洁播控 + 悬浮圆角操作坞。对应清爽歌词页风格
- **封面（cover）**：满幅封面顶部沉浸展示，底部柔化过渡到页面底色；下方杂志式标题 + 左对齐大号歌词（当前行加粗，后续行渐隐），底部细进度条、播控与操作坞。封面底部采用多段渐变带柔化，不再生硬切边
- **液态玻璃（theater）**：全屏模糊封面 + 深色蒙层，顶部玻璃封面 / 歌名 / 收藏，中间大圆角毛玻璃歌词面板配上下律动波形（`EqualizerBars`），底部白色细进度条与玻璃质感播控；无封面时使用主题色艺术封面
- **沉浸歌词模式**：点击「歌词」或上滑进入当前风格的沉浸歌词态（隐藏操作坞、扩大歌词区域），点收起或下滑退出；支持左右滑切歌与上下滑手势，不再维护单独的旧版歌词舞台页面
- 布局切换胶囊同步更名为「极简 / 封面 / 液态玻璃」，设置页默认布局选项自动同步；三种风格共用统一数据与进度，歌词随实时进度滚动
- 清理旧版 `LyricsStage.tsx` 与 `PlayerPortrait` 中旧留白 / 黑胶 / 歌词剧场布局代码，新增 `PlayerThemes.tsx` 承载三套主题

### 12.17 全应用横屏适配（v0.16）

- 播放页横屏三套主题各自适配，不再回退到旧横屏布局：
  - 极简横屏：左侧方形封面 + 标题收藏，右侧左对齐歌词、细进度条与紧凑播控
  - 封面横屏：左侧满幅封面卡片（底部与右侧渐隐过渡），右侧杂志式歌词与播控
  - 液态玻璃横屏：全屏模糊封面 + 左侧玻璃封面信息 + 右侧毛玻璃歌词面板（波形按高度自适应显隐）与玻璃播控
- 横屏顶部精简栏：关闭 / 沉浸歌词收起、歌词 / 队列 / 定时 / 换源四个图标入口、风格切换胶囊；横屏沉浸歌词模式隐藏封面列，歌词区域全宽居中并保留播控
- 横屏手势继续支持：左右滑切歌、下滑退出沉浸歌词、上滑进入沉浸歌词
- 其他页面横屏适配：主 Tab 内容、播放器外的详情 / 设置 / 插件 / 回顾 / 歌单页面在横屏下限制为居中 760 宽阅读列，迷你播放器限宽 640，底部 Tab 栏限宽 480，避免宽屏拉伸
- 播控组件支持紧凑尺寸（`compact`），横屏与矮屏自动缩放播放按钮与图标

### 12.18 四套歌词播放页高保真重制与全量图标升级（v0.17）

- 新增 `PlayerStageThemes.tsx`，按四张参考图重制四套歌词播放页（竖屏 / 横屏自适应），移除旧版 `PlayerThemes.tsx`：
  - **清透（minimal）**：纯白到薄荷渐变底、顶部圆点胶囊与线性功能图标、小封面 + 歌名歌手 + 无底心形收藏、左对齐青绿歌词（当前行深青加粗、其他行浅青按距离渐隐）、底部悬浮半透明胶囊操作坞 + 独立青绿圆形播放键，另配上一首 / 下一首
  - **液态玻璃（theater）**：模糊专辑封面 + 紫 / 橙 / 粉 / 青多层柔光球（`GlowOrb` 同心圆渐变模拟柔焦）、玻璃边框与顶部高光、彩色律动频谱 `SpectrumBars`、大圆角毛玻璃歌词面板、底部霓虹呼吸声波 `NeonWave`（SVG 渐变双曲线 + 动画呼吸）、玻璃质感播控与圆形图标入口
  - **封面（cover）**：满幅封面顶部展示并随播放缓慢呼吸缩放（`Animated`），底部与底色多段渐隐；底色由封面主色推导并压暗保证白色文字可读，小号标题 / 歌手与紧凑播控叠在封面渐隐处，大号白色粗体歌词当前行带柔光、后续行透明渐隐
  - **圆盘（disc）**：绯粉留白渐变底 + 柔光球；左上角溢出裁切的旋转大唱片 `RotatingDisc`（封面圆裁、黑胶纹理同心圆、高光弧线、播放时慢速旋转）；错落缩进与大小交替的绯色动感歌词（粗体 / 斜体 / 深浅层次）；深玫红进度条与播控、圆角「词」切换胶囊
- 布局选择扩展为 4 套：清透 / 液态玻璃 / 封面 / 圆盘；设置页四个默认布局选项、播放页风格胶囊循环顺序同步更新，`PlayerLayout` 与测试同步
- 全量图标重绘：引入 `react-native-svg`，重写 `Icon.tsx` 共 32 个图标为统一 24 网格、1.8 线宽、圆角端点的线性 SVG 图标；重写 `TransportIcon.tsx` 为同语言圆角填充播控图标（播放 / 暂停 / 上一首 / 下一首）；收藏心形支持轮廓 / 填充两种状态；`Slider` 支持自定义滑块描边以适配不同主题
- 测试：`jest.setup.js` 增加 `react-native-svg` 测试 mock；`queue.test.ts` 更新四套布局循环与标签数量断言

### 12.19 圆盘 / 封面两套主题按真机反馈修正（v0.18）

- **圆盘主题**：
  - 圆盘缩小并移到左上角外，仅露出约 1/3 圆弧（`left = -0.67 * size`、`top = insetTop + 122`），不再遮挡歌名与歌词，层级降到歌词 / 顶栏之下
  - 背景改为当前歌曲封面全屏高斯朦胧层 + 绯粉半透明柔化蒙层，无封面时回退甜美渐变；底部增加 `AlphaFade` 渐深衔接
  - 歌词区域右移并收窄缩进，给错落排版预留安全宽度，避免左侧被圆盘遮挡或右侧裁切；歌词容器加入 `perspective + rotateZ(-4°) + rotateY(-6°)` 形成斜向 3D 歌词效果
  - 保持封面唱片持续慢速旋转、黑胶纹理与高光弧线
- **封面主题**：
  - 修复底色过渡黑条：原先把半透明 `rgba` 颜色传入 hex 插值函数导致插值成黑色并出现横向黑条；新增 `AlphaFade` 使用同色透明渐变实现封面 → 底色的平滑接口
  - 封面改为满幅容器 + 显式 100% 填充 `resizeMode="cover"`，并叠加 1.06→1.12 的缓慢呼吸放大，窄封面自动放大铺满、不再出现两边留白
  - 背景色不再依赖全局主题色：直接调用原生 `getDominantColor(track.artworkUri)` 读取当前封面主色，按亮度自动压暗 / 提亮后生成背景渐变，并做合法 hex 校验与异步竞态保护
  - 封面高度提高到约 58% 屏高，底部 62% 区域柔化过渡到封面颜色，顶部仅保留轻量关闭 / 风格按钮

### 12.20 多音源仓库选择弹框（v0.19）

- `pluginSource.ts` 新增 `resolvePluginSource()`：仓库未找到合法 JSON 清单且发现多个 `.js` 音源脚本时，不再直接抛错，而是返回 `{ kind: 'candidates', candidates, source }`，包含每个脚本的展示名（去 `.js`）、仓库内相对路径、raw 下载地址与来源文案；`fetchPluginSource()` 保留原有单结果行为与错误文案
- 新增 `SourcePickerModal.tsx`：弹窗展示「检测到 N 个音源」、仓库来源以及可点选列表（图标 + 音源名 + 路径）；点击任意一行即拉取该 raw 脚本并自动识别为 MusicFree 或声明式插件完成安装，安装中显示加载指示，完成后关闭弹窗并提示「已安装」
- `PluginsScreen`：仓库 / 网络链接安装先走 `resolvePluginSource`，识别到多个候选自动弹出选择框；`PluginProvider.installFromUrl` 支持传入来源文案，候选安装后来源显示为「GitHub · owner/repo · 文件名」
- 仓库内若存在 `plugin.json` 等合法清单仍优先安装清单；仅单个脚本直接安装；多个脚本始终弹出选择器（不再跳过列表）
- 测试：`pluginSource.test.ts` 增加四音源仓库返回候选列表、排序与 raw 地址断言

### 12.21 播放页控制收拢、液态玻璃重制、多源搜词与独立横屏系统（v0.20）

- **控制收拢**：顶栏只保留收起与一个 `stage` 图标按钮用于循环切换舞台，去掉原先散落的队列 / 定时 / 换源按钮和“清透 / 封面 / 液态玻璃 / 圆盘”文字胶囊；舞台在设置与无障碍文案中统一改称「舞台 1 ~ 舞台 4」。底部统一控制区只保留收藏、上一首、播放 / 暂停、下一首、三点「更多」。
- **三点功能面板**：
  - 歌词：搜索歌词、颜色（自动 / 白 / 樱粉 / 青蓝 / 暖金 / 雾蓝）、字号（A- / A+，80%~150%）、延迟（提前 / 延后 ±0.5s / 归零）、上一句 / 下一句跳转
  - 歌曲：收藏、加入歌单（直达歌单子页）、播放队列、随机播放、循环模式、定时关闭、换源
- **无歌词搜索**：各舞台无歌词占位新增「搜索歌词」按钮。`PluginProvider.searchLyrics` 按已启用且支持歌词的音源顺序逐个搜索匹配取词，当前音源取不到自动换下一个，成功后写回缓存并关联本地匹配；`useCurrentLyrics` 增加搜索中状态、切歌防串曲与手动重搜。
- **歌词行数与空间利用**：清透最多 9 行、封面 6 行、液态玻璃常态 9 行 / 矮屏 7 行、圆盘 8 行；移除圆盘歌词区 70 的上边距，歌词窗口居中铺满，解决“只显示几句、上方大片空白”。
- **液态玻璃重制**：全屏高斯模糊封面 + 紫 / 粉 / 橙 / 青多层柔光球 + 斜向光束 + 双层毛玻璃歌词卡（外描边、内描边、顶部高光、底部反射、半透明底与阴影）+ 顶部彩色频谱 + 底部霓虹呼吸波 + 玻璃圆形顶栏与半透明圆形播控，对齐参考图。
- **独立横屏系统**：重写 `PlayerLandscape.tsx`，不再调用竖屏主题布局；按屏宽响应式切换：手机横屏（< 720）两栏、小平板（720~1079）放大封面与字号、大平板（>= 1080）三栏（封面信息 / 歌词 / 播控面板）。横屏四套舞台各自拥有独立背景材质、封面 / 唱片造型与排布，只复用渐变 / 柔光 / 频谱 / 声波 / 歌词行等视觉原子。
- **测试**：`queue.test.ts` 更新四舞台循环与中性标签断言。

### 12.22 全项目审查、入口精简与 MusicFree 兼容增强（v0.21）

- **清理死文件与死代码**：删除未被任何页面引用的 `StageFx.tsx`、`VinylCover.tsx`、`LyricsView.tsx`、`PlayerActions.tsx`、`TransportControls.tsx`；移除 `PluginProvider` 中从未被调用的 `getCapabilityPlugins` 接口与实现。
- **入口收拢与去重**：
  - 「我的」：统计卡内新增「听歌回顾」标题与箭头，移除列表里重复的「听歌回顾」入口
  - 「设置」：移除与「我的 → 音源插件」重复的「插件管理」分组，设置页只保留外观 / 播放 / 数据；同步移除对应未用样式
  - 「音源插件」：移除页头重复的「安装」按钮与空态重复的「安装插件」按钮，安装入口统一收拢到「添加音源」卡片；移除曲目卡片底部无用的内部插件 ID
  - 「收藏 / 最近播放 / 专辑 / 歌手」与「歌单」：hero 卡片移除与页头重复的标题 / 分类小字 / 数量描述，只保留封面与「播放全部」；歌单空态增加「去曲库添加」按钮
  - 「搜索」：无插件提示只统计真正支持 `search` 能力的插件
  - 播放页「更多」面板：移除与底部控制区重复的收藏入口，保留 6 个歌曲操作；「换源」直达「同歌换源」子页并自动加载候选，不再绕到主菜单
- **字号与可读性**：全项目 10 / 11 / 11.5 号小字提到 12 及以上（曲目时长、时间轴、图表计数与标签、来源路径、插件版本 / 能力标签、迷你播放器歌手、启动页英文等），删除未使用样式（`slogan`、`emptyDesc`、`loadingText`、`pluginHintText`、`bannerText`、`description`、`sub` 等）
- **MusicFree 兼容增强**：
  - 搜索类型按 `supportedSearchType` 选择（优先 `music`，否则取第一项），结果提取兼容数组、`{ data: [] }`、`{ data: { list: [] } }`、`{ songs: [] }` 等结构
  - 播放解析按 `standard / high / low / super / 320k / 128k / flac` 依次尝试音质，兼容 `{ url, cover }`、`{ data: { url } }` 与字符串返回，封面字段并支持 `pic / img / picUrl / coverUrl` 及协议相对地址
  - 曲目映射兼容 `artist` 为数组或对象（`{ name }`）、`album` 为对象、名称字段 `name`、播放地址 `playUrl / src`
  - 沙箱运行时 `runtime.js`：axios 兼容层支持 `baseURL` 拼接与 `getUri`；cheerio 兼容层支持 `cheerio.load(html, { xmlMode: true })`，补齐 `next / prev / siblings / parents / contents / is / not / has / slice / css / remove / empty / append / prepend / addClass / removeClass / toggleClass / clone / removeAttr` 及 `attr / html / text` 的赋值写法
- **测试**：`musicFreeRuntime.test.ts` 增加搜索类型选择、嵌套结果提取、解析结果 / 封面提取与对象字段归一化用例。

### 12.23 封面切割线修复、原封面圆盘与横屏左侧导航重设计（v0.22）

- **封面横向白线修复**：`VerticalGradient` 与 `AlphaFade` 由原先 28~30 层 `flex: 1` 色块堆叠改为 SVG `LinearGradient` 渐变渲染，彻底消除因像素取整缝隙产生的“一根根白线 / 切割痕”；清透、封面、液态玻璃、圆盘四套竖屏舞台与横屏舞台同步受益。
- **圆盘恢复原始封面**：`RotatingDisc` 移除黑胶同心圆、光泽弧线、中心圆点与玻璃高光覆盖层，只保留圆形裁切并缓慢旋转的原始封面；`Cover` 组件去掉真实封面上的斜向高光与描边覆盖，并显式 `resizeMode="cover"` 等比铺满，避免窄封面出现白边。
- **横屏独立布局重设计**：非播放页在横屏下不再沿用竖屏底部 Tab 栏，改为全新「左侧固定导航栏 + 右侧页面展示区」双栏壳层：
  - 左侧栏：品牌标识（予音 / YUUNE）+ 纵向排列的「音乐 / 搜索 / 我的」导航项，按屏宽自适应 176 / 208 / 236 宽度，适配左右安全区
  - 右侧区：当前页面内容 + 底部迷你播放器；进入二级页面（曲库、设置、音源插件、歌单、收藏、听歌回顾等）时左侧栏保持常驻，点击任意导航项直接回到对应主页
  - 播放页继续由独立横屏系统全屏接管，不受双栏壳层影响
- **文档**：同步更新版本与说明。

### 12.24 手机横屏播放页重新设计（v0.23）

- **判定修正**：横屏播放页改为以屏幕高度区分设备，`height < 520dp` 统一判定为手机横屏，不再用 `width < 720`（常见手机横屏逻辑宽度 780~900dp 之前会误落入平板档，导致封面、字号与留白失控）。
- **手机横屏独立双栏布局**：
  - 顶栏收紧：仅保留左上收起按钮与右上舞台切换按钮，高度约 42dp，去掉多余文案
  - 左侧：居中展示封面 / 玻璃封面 / 圆盘，尺寸按可用高度与屏宽自动收敛（上限 252dp），不再在封面下方堆叠歌名歌手
  - 右侧：顶部一行歌名 + 歌手，中部歌词自适应填满，底部紧凑播控
- **紧凑播控**：`StageFooter` 新增 `dense` 模式，进度时间与进度条合并到同一行（`0:11 —— 4:51`），播放键 48dp，大幅压缩纵向占用，为歌词留出空间；收藏、上一首、播放、下一首、更多保持统一一排
- **液态玻璃降噪**：手机横屏的玻璃舞台改为极简玻璃歌词卡，隐藏频谱柱与霓虹声波，只保留卡片高光与边框，避免小屏拥挤
- **沉浸歌词模式**：手机横屏进入沉浸歌词时隐藏左侧封面列，右侧标题 + 歌词 + 播控铺满全宽
- **平板档保留**：高度 ≥ 520dp 的平板横屏继续使用原有的两栏（小平板）/ 三栏（宽平板）布局。

### 12.25 音源导入统一、搜索历史、桌面歌词与通知栏重设计（v0.24）

- **音源导入收拢**：`PluginsScreen` 只保留「本地导入 / 网络导入」两个入口，移除 GitHub / Gitee、JSON 清单、示例模板等分散按钮；网络导入支持粘贴直链、仓库 / 目录链接或直接粘贴 JSON / JS 内容，多行粘贴时自动取第一行有效链接；同时删除不再使用的 `examplePlugin.ts`。
- **搜索历史与状态保留**：
  - 新增 `storage.searchHistory`（最多 12 条，去重后最近优先），搜索完成 / 键盘提交 / 点击结果播放时写入；空查询状态展示「最近搜索」标签，支持点击回填与一键清空
  - 新增模块级搜索缓存，保存最近一次搜索词与结果；进入播放页或切换 Tab 再返回时恢复输入与结果，不再重新打字
  - 搜索框增加清除按钮
- **横屏歌词溢出修复**：`lyricColumn` 增加 `overflow: hidden`；手机横屏紧凑歌词改为「当前行 + 上下各 1 行」（圆盘 3 行），新增更紧凑行间距样式，彻底避免歌词与标题 / 进度条重叠；同步适配 `PageHeader`、`BottomSheet`、`PromptModal`、`SourcePickerModal` 在矮横屏下的高度与内边距。
- **桌面歌词（替代状态栏歌词）**：
  - 移除 `PlaybackService` 的通知栏歌词渠道与 `setLyricLine` 桥接；设置项改为「桌面歌词」，默认关闭
  - 新增原生 `DesktopLyricService`：使用 `TYPE_APPLICATION_OVERLAY` 悬浮窗展示当前歌词（无歌词时展示 `♪ 歌名`），支持触摸拖动并记住位置，暂停时降低透明度
  - `YuuneNativeModule` 新增 `checkOverlayPermission / requestOverlayPermission / setDesktopLyric`，通过 `Settings.ACTION_MANAGE_OVERLAY_PERMISSION` 申请悬浮窗权限，并兼容部分系统不回调 `onActivityResult` 的情况（`LifecycleEventListener` 回前台复核）
  - `PlayerEnhancements` 根据播放行变化节流更新悬浮歌词，关闭设置 / 无歌曲 / 清空数据时自动隐藏
- **通知栏重设计**：`PlaybackService` 接管 `onUpdateNotification`，使用自定义 `RemoteViews` 通知卡片（奶油圆角卡片 + 圆角封面 + 歌名歌手 + 上一首 / 圆形播放暂停 / 下一首），并保留 `MediaStyle` 与 `MediaSession` 以兼容系统媒体控制与锁屏；新增 `notification_player.xml` 与配套圆角背景、播放按钮圆形背景、播放 / 暂停 / 上一首 / 下一首矢量图标；封面异步下载缩放并缓存，播放状态切换与队列清空时同步刷新 / 移除通知。

### 12.26 全方位复查与细节打磨（v0.25）

- **网络导入防呆**：`fetchPluginSource` 检测到返回内容为 HTML 网页时直接抛出「该链接返回的是网页而非插件文件，请粘贴仓库链接或 raw / 直链地址」，避免把仓库网页误当插件解析；补充对应单元测试。
- **通知栏交互收尾**：通知增加 `deleteIntent`（`ACTION_STOP`），暂停状态下划掉通知会清空队列并停止服务，不留后台空服务；播放通知的自定义布局点击逻辑保持不变。
- **桌面歌词边界处理**：
  - 悬浮窗拖动与显示刷新时按屏幕尺寸限制坐标，横竖屏切换后不会跑出屏幕外
  - 设置页进入时校验悬浮窗权限，若用户在系统设置中撤销权限则自动关闭开关并隐藏歌词
- **清空数据一致性**：抽出 `searchSession` 模块，清空本地数据时同步清理搜索会话缓存，避免清空后仍残留旧搜索词与结果。
- **横屏输入体验**：`PromptModal` 增加 `KeyboardAvoidingView` 与内部滚动，横屏弹出键盘时仍可滚动查看输入框与按钮；同时把提示文案改为可滚动区域内容，避免卡片被顶出屏幕。
- **代码清洁**：移除 `PlayerScreen` 中未使用的 `queueRemoveText` 样式；重新扫描确认 `src` 下无未引用文件、无 12 号以下小字、无未使用样式键与遗留调试语句。

### 12.27 品牌 Logo 定稿「声晕 · Orbit」与全量替换（v0.26 探索 → v0.27 定稿）

- **品牌定位**：予音 Yuune 是「把喜欢留给耳朵」的温柔个人音乐播放器。
- **设计过程**：v0.26 先上线声波 Y 徽章并完成全链路替换；随后输出两批共 8 款方案供用户选择，最终用户选定第二辑方案 1「声晕 · Orbit」，v0.27 覆盖全部位置。
- **最终 Logo「声晕 · Orbit」**：
  - 深梅子色夜空渐变徽章（`#1F141C → #3A1F2A → #582C3A`），中心一团暖珊瑚光晕（`#F6A27E`）
  - 暖珊瑚色渐层光球（`#FFF4E4 → #FBC29B → #EE8D78 → #C46068 → #8E3E52`），带两道淡淡唱片细纹与高光弧线
  - 一道 `-26°` 倾斜的奶油玫瑰轨道（`#FFD9B8` / `#FFE7D0`）、小卫星（`#FFE7CD`）与星芒；既是声晕、唱片，也像落日与行星环
  - 通知栏单色版为实心光球 + 轨道弧 + 卫星点，24dp 轮廓清晰
- **应用内替换**：`src/design/components/BrandLogo.tsx`（`react-native-svg`，`LinearGradient` + `RadialGradient`）覆盖启动页、横屏侧栏、音乐页页头、设置页底部品牌区。
- **系统与原生替换**：
  - 自适应图标：`ic_launcher_background.xml`（夜空渐变 + 径向暖光）、`ic_launcher_foreground.xml`（轨道 / 光球 / 细纹 / 高光 / 卫星 / 星芒）、`ic_launcher_monochrome.xml`（单色主题图标）
  - 旧版密度图标：用 Edge 渲染 `design/app-icon.html` 1024 透明底稿后重采样生成 mdpi / hdpi / xhdpi / xxhdpi / xxxhdpi 的 `ic_launcher.png` 与 `ic_launcher_round.png`
  - 通知栏：`ic_stat_yuune.xml` 单色小图标、`ic_brand_badge.xml` 通知大图兜底徽章，`PlaybackService` 使用两者；旧 `ic_stat_note.xml` 已删除
  - `design/app-icon.html` 更新为 Orbit 徽章预览；`ic_launcher_colors.xml` 主题色更新为 `#1F141C`

### 12.28 Logo 收尾与系统图标缓存刷新（v0.28）

- **刷新系统图标缓存**：`android/app/build.gradle` 的 `versionCode` 由 `1` 提升为 `2`、`versionName` 为 `0.28.0`。此前所有版本 `versionCode` 恒为 1，部分系统（MIUI / HyperOS 等）会沿用首次安装时的默认占位图标，导致桌面与通知栏仍显示旧机器人图标；提升版本号后安装更新会触发系统重新加载 Orbit 图标。
- **通知栏兜底统一**：`notification_player.xml` 占位封面由 `@mipmap/ic_launcher` 改为 `@drawable/ic_brand_badge`；`PlaybackService` 在无封面时同时把 `largeIcon` 设为品牌徽章，避免系统媒体样式回退到应用旧图标或默认占位图。
- **排查结论**：已确认 `android/app/src/main` 下无其他旧图标或默认占位图资源；应用内仅剩空状态装饰性音符图标（非品牌 Logo）。

### 12.29 插件引擎兼容性优化（v0.29）

按《引擎兼容性优化方案》完成 P0 / P1 / P2 主要项：

- **P0 播放请求头全链路**：`Track.headers` → `musicFreeRuntime.resolveMusicFreeTrack` 提取 `url/headers`（兼容字符串、`{url,cover,headers}`、`{data:{url,headers}}`、键值对数组头）→ `toNativeQueueItem` → `YuuneNativeModule.playQueue/insertNext` → `PlaybackService` 为每首歌创建独立 `DefaultHttpDataSource.Factory` + `DefaultMediaSourceFactory`，把 `Referer` / `User-Agent` 等逐曲注入 ExoPlayer，解决 B 站 / 抖音等 CDN 返回 403 无声音；`RequestMetadata.extras` 同步保留 `httpHeaders`。
- **P0 沙箱不再串行卡死**：`MusicFreeSandbox` 新增 `@JavascriptInterface requestAsync`，4 线程池并发执行 HTTP，完成后主线程回调 `window.__mfHttpResponse(id, raw)`；JS 端 `nativeRequestAsync` 优先走异步桥，保留同步 `request` 兜底。整体超时提升到 load 45s / invoke 60s，单请求超时上限 60s。
- **P1 axios / fetch 兼容**：
  - `normalizeHeaders` 支持原生 `Headers` / `Map` / `AxiosHeaders` / 键值对数组，并自动展开 `common/get/post` 等嵌套 headers
  - 支持 `validateStatus`、`CancelToken` / `isCancel`、`paramsSerializer`、`responseType: arraybuffer / blob`（原生返回 Base64，JS 解码）
  - `fetch` 返回带 `headers.forEach/get/has/entries`、`text/json/arrayBuffer/blob/clone/bodyUsed/url` 的完整 Response
- **P1 沙箱网络与编码**：自动 `Accept-Encoding: gzip, deflate` 并解压 gzip/deflate，剔除不支持的 `br`；响应上限 4MB → 12MB；`Content-Type` 缺省时嗅探 HTML/XML `meta charset`，兼容 GBK / GB2312 / GB18030。
- **P1 运行环境与模块**：`env` 增加 `language/get/set/delete/setUserVariables` 并经 `localStorage` 持久化；`process` 增加 `argv/versions/cwd/nextTick/browser`；`require` 新增 `crypto`（CryptoJS 实现的 createHash/createHmac/randomBytes）、`lodash` 常用函数、`url`、`fs` / AsyncStorage 软桩、`moment → dayjs`，未知模块返回空对象避免插件加载崩溃；`console` 转发到 WebView 控制台；`window.global` 兜底。
- **P1 插件识别**：方法列表改为动态收集对象与原型上的全部函数（不再依赖固定名单），`platform` 兼容 `name/title` 回退；搜索列表递归兼容 `results/tracks/items/records/rows/playlist/audios` 等嵌套；时长解析支持 `HH:MM:SS`、`duration/interval`。
- **测试与文档**：补请求头提取（嵌套 / 数组）、深层搜索结果、时长解析用例；版本升至 `0.29.0`（versionCode 3）。

### 12.30 插件引擎审查遗留问题修复（v0.29.2）

针对 v0.29.1 复核发现的次生兼容问题逐项修复：

- **fetch 二进制保真**：`nativeFetch` 统一按 `responseType: 'arraybuffer'`（原生返回 Base64）取回字节，再按需提供 `text/json/arrayBuffer/blob/clone`；`arrayBuffer()` 与 `blob()` 不再经过文本重编码，图片 / 音频等二进制响应无损；同时 `fetch` 对 4xx/5xx 正常 resolve（`ok: false`）符合标准语义。
- **crypto 字节输入**：`crypto.createHash/createHmac` 改为 WordArray 累积，`update` 支持 `Uint8Array` / `ArrayBuffer` / TypedArray / CryptoJS WordArray 与字符串，哈希结果与 Node 一致；`randomBytes` 优先使用 `crypto.getRandomValues`。
- **异步回调兜底**：`MusicFreeSandbox.requestAsync` 对线程池内异常与任务拒绝均回调错误；JS 端为每次异步请求增加超时兜底清理，防止 Promise 永久挂起。
- **raw deflate**：原生按 zlib 头判断 deflate 是否带 zlib 包裹，必要时使用 `Inflater(true)` 解 raw deflate。
- **fetch 全局对象与 FormData**：缺失时补 `Headers` / `FormData` / `Response` 垫片；`fetch` 提交 `FormData` 自动编码为 multipart/form-data。
- **方法收集过滤**：动态收集插件方法时排除 `Object.prototype` 通用方法，避免跨 realm 时把 `hasOwnProperty/toString` 等误当插件方法。
- **验证**：用 Node 沙箱加载真实 `runtime.js` + `crypto-js` 验证通过：Uint8Array MD5 与 Node 一致、fetch 二进制 `[0,1,2,255,128]` 无损、404 返回 `ok:false`、Headers 请求头归一化、env 持久化；版本升至 `0.29.2`（versionCode 4）。

### 12.31 修复 x86_64 模拟器启动闪退（v0.29.3）

- **崩溃现象**：MuMu 模拟器（x86_64）安装后启动即闪退，日志为 `SoLoaderDSONotFoundError: couldn't find DSO to load: libreactnative.so`。
- **根因**：`android/gradle.properties` 的 `reactNativeArchitectures` 只配置了 `arm64-v8a`，APK 未打包 x86_64 原生库；模拟器无法加载 React Native 核心 so。
- **修复**：`reactNativeArchitectures=arm64-v8a,x86_64`，同一 APK 同时兼容真实 arm64 手机与 MuMu / x86_64 模拟器；版本升至 `0.29.3`（versionCode 5）。

### 12.32 插件引擎残余兼容问题修复与沙箱回归测试（v0.29.4）

针对 v0.29.2 复核发现的 6 个次级问题逐项补齐，并沉淀自动化回归测试：

- **crypto 编码参数**：`createHash/createHmac` 的 `update(str, encoding)` 不再忽略编码参数，按 `hex / base64 / base64url / latin1(binary) / utf16le / utf16be / utf8` 解析字符串为 CryptoJS `WordArray`；HMAC key 与链式 update 同样生效。
- **Response 视图偏移**：`new Response(body)` 支持 `Uint8Array / DataView` 等 TypedArray 视图，只读取 `byteOffset + byteLength` 范围内的字节，不再把整个底层 `ArrayBuffer` 当响应体；`arrayBuffer()/blob()/clone()` 同步复用统一切片逻辑。
- **FormData 真实文件上传**：`serializeFormData` 改为异步组装 multipart 字节流，支持 `Blob / File`（`arrayBuffer()` 优先、`FileReader` 兜底）、`{ name, data/content/bytes/buffer/base64/arrayBuffer/uri }` 与 `data:` URI 文件对象，保留自定义 `filename` 与 `Content-Type`；原生 `FormData` 与垫片实现均可序列化，`fetch` / `axios` 共用 `prepareRequestBody`，二进制 body 统一以 Base64 经桥接传输，原生 Java/Kotlin 侧 `MusicFreeSandbox` 新增 `bodyBase64` 解码（含 301/302/303 跳转降级 GET 时清理 body）。
- **fetch 文本编码嗅探**：`Response.text()/json()` 增加 BOM 识别、`Content-Type` charset 解析、HTML `<meta charset>` / XML `encoding` 嗅探、`gb2312/gbk → gb18030` 映射；无声明时先严格 UTF-8 解码，遇到非法 UTF-8 序列再以 GB18030 兜底，与 axios 路径的原生解码能力对齐。
- **randomBytes 大尺寸随机**：`crypto.getRandomValues` 改为按 65536 字节分块填充，超过 64KB 不再整段退回 `Math.random`，仅在某块失败时对剩余字节兜底。
- **回归测试**：新增 `__tests__/musicFreeSandboxRuntime.test.js`，用 Node `vm` 加载真实 `crypto-js.min.js` + `runtime.js` 并模拟 `YuuneHost` 桥接，覆盖 hex/latin1/base64 哈希、Response 视图偏移、GBK header/meta/无声明嗅探、fetch + axios FormData 二进制上传、70000 字节 randomBytes 分块 5 组用例；版本升至 `0.29.4`（versionCode 6）。

### 12.33 横屏四舞台布局重设计（v0.30.0）

仅调整横屏播放页，竖屏仍由 `PlayerStageThemes` 的 `MintTheme / GlassTheme / DiscTheme / EditorialTheme` 独立渲染，不受影响：

- **统一结构**：`PlayerLandscape` 不再区分手机双栏 / 平板三栏，清透、玻璃、唱片、封面四个舞台统一为左侧 1/3 封面 + 封面下方播控按钮，右侧 2/3 整块为歌词区，歌名与歌手居中显示在歌词区上方。
- **尺寸自适应**：根据横屏可用高度动态计算封面尺寸，保证封面 + 播控不溢出；左侧栏过窄时 `StageFooter` 启用 `narrow` 紧凑按钮与图标（默认关闭，竖屏调用保持原样）。
- **舞台差异保留**：四舞台的背景材质、配色、封面样式（圆盘 / 玻璃封面 / 普通封面）与歌词组件（`MintLyrics / GlassLyrics / KineticLyrics / EditorialLyrics`）继续保留各自风格；歌词专注模式（上滑）下隐藏左侧栏，歌词与歌名占满全宽，底部保留播控。
- **版本**：升至 `0.30.0`（versionCode 7）。
