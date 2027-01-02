# 予音 Yuune · 开发文档

> 当前版本：v0.86.0（versionCode 86）· 匹配规则中心· 时长红线（全音源）· 音源 B站 v4.6.2（噪音过滤红线）· 手动兜底音源 网易云 v1.0.0 · 音源 B站 v4.6.x / 酷我 v1.0.0（默认关闭，需确认免责声明后启用）· 仓库 https://github.com/oynana8023/yuune
>
> 本文按迭代时间线记录架构决策与实现细节（§1 ~ §17，由旧到新）。**快速了解现状请读 §17（最新一轮）**；日常开发查 §2 架构与 §5 播放窗口；交付流程与质量门禁见各节「回归测试」小节。README.md 面向用户，不在此展开。

## 1. 项目概览

| 项目 | 内容 |
|---|---|
| 包名 | `com.yuune.app`（minSdk 26 / Android 12 ~ 16） |
| 技术栈 | React Native 0.89 + React 19 + TypeScript（New Architecture） |
| 原生层 | Kotlin + Media3 1.5.1（ExoPlayer / MediaSessionService）+ MediaStore + SharedPreferences + AlarmManager |
| 音源体系 | YSP v1（自有协议），内置 B站音源随 App 同步；兼容声明式 JSON 与 MusicFree 插件导入 |
| 质量门禁 | `npm run typecheck` · `npm run lint` · `npm test`（CI 自动执行） |
| 构建发布 | 推送 `v*` tag 触发 GitHub Actions 打包并发布 Release（完整版 + 精简版） |

## 2. 目录结构

```
src/
  design/      设计令牌、主题、场景背景、封面取色算法、通用组件
  core/
    player/    PlayerProvider（队列/播放窗口/状态同步）、queue.ts
    plugins/   PluginProvider、yuuneRuntime(YSP)、musicFreeRuntime、pluginRuntime、builtinSources
    search/    searchAll（聚合本地 + 各音源）
    lyrics*    歌词解析、平台匹配与绑定
    diagnostics/logger.ts  JS 侧运行日志
  features/    搜索、播放页、曲库、歌单、我的、设置、音源插件等界面
  native/      bridge.ts（原生模块封装：播放、存储、日志、事件订阅）
plugins/       yuune-bilibili-source.js（内置音源源码，改动后同步生成 builtinSources.ts）
android/       原生工程（PlaybackService、MusicFreeSandbox、YuuneNativeModule、AppLog 等）
docs/          展示素材
```

## 3. 播放引擎（JS + 原生）

### 3.1 状态模型

- JS 侧 `PlayerProvider` 持有全量队列 `queue` 与 `currentIndex`；持久化最近 200 首与进度。
- 原生 `PlaybackService` 只持有**从起始曲开始的一段连续已解析窗口**（`nativeBase = 起始下标` 到 `nativeBase + nativeCount - 1`），避免把未解析（空 `uri`）曲目交给 ExoPlayer 而被跳过导致下标错位。
- 原生状态事件携带 `index` 与 `mediaId`；JS 的 `syncNativeIndex` 只在当前窗口内按 `mediaId` 校准，窗口外事件视为上一轮迟到事件直接丢弃。

### 3.2 点歌即播

1. `playTracks(tracks, startIndex)`：立刻把界面切到所点曲目、`status=loading`，`await playerPause()` 停掉旧音频。
2. 只解析起始曲目（已解析则零等待），把**单曲**提交原生并播放（`playerPlayQueue([startTrack], 0, true, startPos)`）。
3. 后台 `extendNativeQueue` 依次预解析并追加后 3 首：先等 750ms 让首响完成，每首间隔 500ms，标注风控/限流即停止。
4. 原生只启用单曲循环（`repeatMode=one`）；列表循环、随机播放由 JS 在全量队列上决定目标下标，目标落在窗口外时重建窗口。

### 3.3 错误与降级

- 解析失败：停留在用户点的曲目并 `status=error`，通知栏文案直接给出原因。
- 原生播放错误：非风控类错误先重解析原曲（处理地址过期），再尝试同歌候选音源；风控/限流类错误（`412/429/风控/暂时繁忙`）跳过换源搜索，直接提示，避免放大请求。
- 卡顿看门狗：`loading/buffering` 超过 12 秒记录 `Play/stall`（含原生状态与 URL 探测状态码），便于定位。

### 3.4 横屏布局

- `PlayerLandscape` 与竖屏 `PlayerStageView` 完全独立，四个舞台只负责材质与配色，共用一套骨架。
- 横向布局由 `settings.appearance.landscapeLayout` 决定：`split`（双栏）、`drawer`（双栏 + 抽屉，默认）、`threepane`（三栏：手机横屏按紧凑间距 12/10dp，宽屏 32/28dp）、`immersive`（沉浸歌词，控件覆盖层播放 3.5 秒后淡出，点画面或歌词行唤出）。
- 黄金分割：双栏 38.2% / 61.8%；三栏 38.2% / 38.2% / 23.6%。歌词块按可用列宽算宽并整体居中（普通模式行内左对齐），行宽上限 460dp，不再贴列左缘。
- 详情与待播面板集中在 `LandscapePanels.tsx`：专辑、歌手（点击 `startSearch` 压栈搜索页，返回回播放页）、来源、时长与接下来播放列表，三栏与抽屉复用。
- 歌名位置由 `landscapeTitleOnCover` 控制：叠在封面底部渐变上，或放在封面下方；圆盘舞台为圆形，始终放在封面下方。抽屉展开时 `PlayerScreen` 禁用横滑切歌手势，系统返回键先收起抽屉。
- 横屏左右安全区来自 `PlayerLayoutProps.insetLeft/insetRight`（刘海与侧边导航栏），顶栏、正文、沉浸歌词、抽屉与底部弹层全部避开；全屏搜索页同样加左右安全区。
- 详情面板不再重复展示歌手行（标题下的歌手链接即入口）；`countUpcoming` 统一计算待播数量，列表循环时绕回队头。

### 3.5 歌词排版（黄金比例与圆盘倾斜）

- 四个舞台的竖版、普通横版、沉浸模式共用 `src/features/player/lyricLayout.ts`：字号按 1 / .618 / .382 / .236 递减，行距 .382A / .236A，行高 1.28 / 1.45 / 1.5，透明度 1 / .55 / .28 / .14。
- 沉浸模式：以安全区高度反推当前行字号 A（`computeImmersiveLyrics`，按高度分 3 / 5 / 7 行，字号上限手机 46dp、平板 72dp，上下呼吸区为可用高的 6% 并限制在 14~40dp），文本块宽为可用宽 72%（上限 760dp），逐行居中；当前行始终落在安全区中心，首尾越界时补空行；玻璃舞台沉浸下不再套玻璃面板。
- 圆盘舞台：去掉逐行 4% / 9% 的横向错位，改为整块绕竖轴向左倾斜 60°（`perspective 900` + `rotateY(-60deg)`），并用 `scaleX(1 / cos60°)` 反补偿投影压缩，倾斜后视觉字号不变小；竖版、普通横版与沉浸模式一致。

### 3.6 设置页规范（v0.45.0）

- 所有持久化配置只在 `SettingsScreen` 写入，播放页「功能」面板只保留操作（搜索歌词、更换歌词版本、跳转歌词），不再就地修改 `playerDisplay`。
- 设置页分四组：应用 Logo（白底黑猫 / 暗夜白猫 / 樱粉 / 薄荷 / 暖金 / 暮蓝 / 自定义图片）、外观（背景主题、主题模式、播放页布局、横屏播放布局、横屏歌名叠在封面上、封面取色主题、减弱动效）、播放（默认播放模式、随机播放、桌面歌词）、数据（清空本地数据）；歌词外观与歌词延迟在播放页「三个点 · 歌词外观」浮层中调节（v0.51.0 起延迟按曲目独立）。
- 四组改为手风琴折叠（`SettingsGroup`，同一时间只展开一组），四组默认全部收起（v0.56.0 起），只显示标题 + 当前配置摘要（`logoSummary` / `appearanceSummary` / `playbackSummary`），首屏不再是长表单。
- 统一行结构：单行设置「标题左、控件右」（`renderInlineRow`），分段与多控件设置「标题上、控件占满下方」（`renderStackRow`），行间统一 hairline 分隔线；分段胶囊按列数分行、末行补占位保持等宽整齐。
- 设置页与各功能页不再显示辅助说明小字（hint / description），仅保留错误与状态反馈（如睡眠定时输入校验、空状态）。

### 3.7 应用 Logo 统一与自定义（v0.46.0）

- 品牌标志换为「黑猫扑蝶」：六套内置图（`src/assets/branding/logo-*.jpg`，512 方图），**默认暮蓝**（v0.62.0 起，其余为白底黑猫 / 暗夜白猫 / 樱粉 / 薄荷 / 暖金）。
- 设置页顶部「应用 Logo」分组：实时预览 + 分段选择（六套内置 + 自定义），选中自定义会拉起系统图片选择器；`settings.branding.logo` 与 `customLogoPath` 是唯一事实来源，无自定义图时自动回退暮蓝。
- 应用内所有 Logo 统一走 `BrandLogo`（`Image` + 23% 圆角，读取 `settings.branding`）：启动页、宽屏侧栏、音乐页顶栏、设置页预览与页脚；启动页在设置加载后立即反映当前选择。
- `RootNavigator` 在设置加载与切换时调用 `applyBrandLogo(kind, path)` 同步原生 `Branding`：State 存在同名 SharedPreferences；读取内置图或自定义图（裁方 512 PNG，存 `filesDir/brand/custom-logo.png`），生成通知栏小图标剪影（内置用预生成的猫蝶剪影，自定义按透明底 alpha / 背景色差提取）、圆角徽章（192px）；切换后 `PlaybackService.refreshBranding()` 刷新通知。
- 通知栏小图标改为 `Icon.createWithBitmap(smallBitmap)`，大图标 / 空封面占位 / 封面右下角标（新增 `notif_brand_badge`）改用徽章位图；布局里的静态兜底也换成新 Logo 资源。
- Android 图标资源全部重生成：`mipmap-*` 桌面圆角/圆形图标、`mipmap-anydpi-v26` 自适应图标前景（108dp 画布中 76dp 图片）与 monochrome 剪影、`drawable-*` 通知小图标剪影；删除旧「雨中的猫」矢量与 `BrandLogo` SVG；系统启动画面同步使用该图标。

### 3.8 通知栏崩溃修复与 Logo 全场景同步（v0.47.0）

- **闪退根因**：`PlaybackService.buildPlaceholderNotification()` 调用 `setShowActionsInCompactView(0)` 却一条 `Action` 都没添加；Android 16 / vivo OriginOS 在 SystemUI inflate 通知时校验紧凑视图索引，抛 `IllegalArgumentException: setShowActionsInCompactView: action 0 out of bounds (max -1)`，以 `RemoteServiceException$BadForegroundServiceNotificationException` 杀掉进程。表现为「一播放本地音乐就闪退」（占位通知在 `handlePlayQueue` 之前进入前台，异步 inflate 时刚好落在 READY 之后）。修复：占位通知移除 `setShowActionsInCompactView`；完整通知的 compact 索引改为 `(0 until minOf(3, actions.size))` 动态生成，杜绝越界。
- **本地播放失败**：Media3 1.5.1 对 APE / WMA / 加密或异常封装的本地文件报 `ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED`；`PlayerProvider` 识别本地文件的容器不支持错误后自动跳到下一首并提示，避免整条队列卡死。
- **桌面图标随 Logo 切换**：Manifest 预置 `.LauncherLight` / `.LauncherDark` 两个 `activity-alias`，各自绑定 `mipmap-ic_launcher_*` 两版图标；`Branding.syncLauncherIcon()` 通过 `PackageManager.setComponentEnabledSetting(..., DONT_KILL_APP)` 启用目标别名（自定义图片按明暗选最接近的内置别名兜底），`MainApplication.onCreate()` 也会按持久化选择校正，覆盖桌面、通知栏媒体卡片右下角应用角标、锁屏等系统绘制的图标。
- **自定义图片同步到桌面**：Android 不允许把运行时 Bitmap 直接设为 launcher 图标，改用 `ShortcutManager.requestPinShortcut` / `updateShortcuts` 把当前 Logo 徽章固定为桌面快捷方式，首次选择自定义图片时弹一次系统确认。
- **通知栏 / 锁屏封面角标跟随当前 Logo**：`Branding.coverWithBadge()` 把当前圆角徽章（含自定义图片）合成到专辑封面右下角，作为系统媒体模板的 `largeIcon`；通知栏小图标剪影、空封面占位、自定义 RemoteViews 的 `notif_brand_badge` 同样读取 `Branding` 同一份缓存。

### 3.9 全面稳定性与体验打磨（v0.48.0）

- **渲染错误边界**：新增 `src/design/components/ErrorBoundary.tsx`，在 `App.tsx` 最外层兜住渲染期异常，写入 `CrashReporter` 并提供「重试」按钮，避免单个组件异常导致整页白屏；`index.js` 的 `ErrorUtils` 仍负责记录未捕获 JS 异常。
- **同类崩溃预防**：`buildFallbackNotification()` 的 compact 索引改为按 `actions.size` 动态生成，与占位通知、完整通知统一，杜绝再次出现 `setShowActionsInCompactView` 越界；所有 `PendingIntent` 均带 `FLAG_IMMUTABLE`，`registerReceiver` 显式声明导出标志。
- **本地音乐健壮性**：本地曲目发生任意原生错误（容器不支持 / 解码失败 / 文件丢失 / 权限异常）都自动跳过并给出中文提示；新增 `src/core/player/playError.ts` 把 ExoPlayer 错误码翻译为中文，日志仍保留原始 reason。
- **原生容错**：`loadArtwork` 预采样本地封面、释放 HTTP 连接；`scanAudio` 用 `getColumnIndex` 替代 `getColumnIndexOrThrow` 避免单列缺失导致整库扫描失败；`DesktopLyricService` 强制主线程操作 WindowManager/TextView；`Branding.silhouetteUsable` 校验自定义剪影有效像素占比，异常时回退内置剪影。
- **启动页与数据清理**：`drawable/splash_logo_light|dark.xml` + `AppTheme.SplashLight|SplashDark` + `MainActivity` 在 `super.onCreate` 前按 `Branding.prefersDark` 设置主题，补齐 RN 首帧前的冷启动窗口 Logo；「清空本地数据」增加异常兜底并调用 `Branding.clearCustom` 恢复默认 Logo、删除用户上传图片。

### 3.10 本地播放错误归属修正与格式诊断（v0.50.0）

- **旧错误串到新曲目（根因）**：切歌瞬间旧曲目的 `onPlayerError` 会晚于新队列提交到达；旧实现 `PlaybackBus.State` 只带当前 `mediaId`，JS 用 `queueRef[indexRef.current]`（已是新歌）接收错误，导致《我的一个道姑朋友》其实已 `STATE_READY` 仍被当成「格式不支持」跳过。现在原生 `onPlayerError` 记录 `lastErrorMediaId`，`snapshotState()` 仅当错误属于当前曲目时才报告 `status=error` 并附带 `errorMediaId`；JS 用 `isStalePlaybackError()` 二次校验，过期事件直接丢弃。
- **自动跳过不再死循环**：`failedLocalRef`（每轮播放重置，自动跳过时以 `keepFailed` 保留）记录已失败曲目；`pickNextLocalCandidate()` 只在未失败曲目里挑下一首，顺序模式播到队尾不回头（除非列表循环），随机模式从剩余候选随机取；上限 `MAX_LOCAL_AUTO_SKIP = 6`，全部失败即停止并提示「队列里 N 个本地文件无法播放」。跳过一次后的提示只在首次出现，不再刷屏。
- **真实格式诊断**：`PlaybackService.detectLocalFormat()` 在容器不支持时报错路径读取文件头，识别 FLAC / MP3 / OGG / WAV / MP4 / APE / WMA / AIFF / WavPack / TTA / DSF / DSF / AMR / AAC 及 `ID3` 前缀（区分 `FLAC_ID3`、`OGG_ID3`），未知则输出 `UNKNOWN_<前四字节十六进制>`；以 `format=XXX` 附在 error 末尾，JS 经 `localFormatLabel()` 译为「该本地文件为 APE 无损格式，暂不支持…」。
- **关于歌名/歌手对调**：本地文件的 ID3 标签 title/artist 字段写反只影响显示，ExoPlayer 解析的是音频容器与编码，与标签无关，不会造成 `UnrecognizedInputFormatException`。

### 3.11 桌面图标多套切换、启动过渡层与单曲歌词偏移（v0.51.0）

- **桌面图标（六套内置）**：Manifest 预置 `.LauncherLight / Dark / Sakura / Mint / Amber / Midnight` 六个 `activity-alias`，对应 `mipmap-*/ic_launcher_<kind>.png` 与 `ic_launcher_round_<kind>.png`；`Branding.BUILTIN_KINDS`、`LAUNCHER_ALIASES`、`loadSource()`、`prefersDark()` 同步扩展，`updateLauncherIcon()` 遍历全部别名只启用当前 kind 对应的一个（自定义图片按明暗回退 Light/Dark，桌面快捷方式另见下）。四套新配色由 `brand_logo_light/dark`、`ic_launcher_light/dark` 调色生成（樱粉 `#FFD6E2`、薄荷 `#CDF3E4`、暖金 `#FFE7C1`、暮蓝 `#121A33`），同时写入 `drawable-nodpi/brand_logo_<kind>.jpg` 与 `src/assets/branding/logo-<kind>.jpg`；`BrandLogo` 与设置页分段选项同步扩展为 7 项（6 内置 + 自定义）。
- **自定义图片的桌面呈现**：系统不允许第三方应用在运行时把任意图片写入桌面主图标（`activity-alias` 只能引用编译期资源，阅读3.0 的换图标也是预置多套别名）；自定义图片继续用 `ShortcutManager.requestPinShortcut` 固定为桌面快捷方式：设置页选中自定义图片后先 `applyBrandLogo` 再 `pinBrandShortcut` 自动请求一次，并提供常驻「添加到桌面」按钮；换图/换内置图标时 `syncCustomShortcut()` 用 `updateShortcuts` 同步快捷方式图标；`apply()` 不再每次启动都自动弹窗；`clearCustom()` 用 `removeLongLivedShortcuts`（API 30+）/ `disableShortcuts` 移除。
- **启动页显示当前 Logo**：系统启动窗口（`windowBackground` / Android 12+ `windowSplashScreenAnimatedIcon`）无法动态引用运行时图片，改为只保留底色（`splash_bg_light/dark`，`values-v31/styles.xml` 将 `windowSplashScreenAnimatedIcon` 设为透明）；`MainActivity` 在 `super.onCreate` 后调用 `SplashGate.show()` 在窗口顶层绘制「当前 Logo 主色背景 + 居中圆角 Logo」过渡层（6 秒兜底自动移除），`RootNavigator` 首屏就绪后调用 `hideBrandSplash()`，`MainActivity.onDestroy` 也会清理。
- **歌词延迟按曲目独立**：新增 `src/core/lyrics/lyricOffsets.ts`（`STORAGE_KEYS.lyricOffsets = yuune.lyric.offsets.v1`，key 为 `track.id`，±5s 夹取，0 值删除键）与 `useLyricOffset(trackId)` hook；`SettingsProvider.playerDisplay` 移除全局 `lyricDelayMs`；`PlayerScreen`、`LyricAppearanceSheet`（新增 `trackId` prop，延迟行标注「仅本曲生效」）与 `PlayerEnhancements`（桌面歌词）统一读取当前曲目的偏移；「恢复默认」只归零当前曲目的偏移；清空本地数据同步调用 `clearLyricOffsets()`。
- **同类问题排查**：`lyricBindings`、`lyricCache`、`PluginProvider` 的歌词/本地匹配缓存、`LibraryProvider` 的 metadata 补全、收藏/歌单/听歌统计均已按 `track.id` 隔离；`playback.defaultRepeat/defaultShuffle` 只在启动时应用一次、不写回设置；`playerDisplay` 其余字段（歌词颜色/字号、歌名字号、背景朦胧）属于外观偏好，保持全局。
- **测试**：新增 `__tests__/lyricOffsets.test.ts`（按曲目隔离、持久化、夹取、损坏数据、清空）；`settingsScreen.test.tsx` 增加切换曲目不继承延迟的渲染测试；`branding.test.tsx` 增加六套图标切换与「添加到桌面」测试；`nativeBrandingAndPlayback.test.js` 更新为六别名 + `SplashGate` 断言。

### 3.36 透明悬浮底栏与设置页对齐统一（v0.71.0）

- **设置入口去底色**：删除 `SettingsScreen` 中「下载管理 / 关于 APP」的 `entryCard` 底色卡片，改为与其他设置分组完全一致的透明行（`entryRow` + 26px 图标小方块 + 右侧摘要 + 右箭头），点击直接跳转，不再用底色容器框住。
- **箭头右对齐**：`SettingsGroup` 的展开箭头增加 `marginLeft: 'auto'`，「数据」等无摘要文字的分组箭头同样贴右，与「应用 Logo / 外观 / 播放」完全对齐。
- **底栏与迷你条全透明悬浮**：`LiquidDock` 移除外层 `cardColors.wash` 大底色、SVG 渐变、流沙彩球、底栏粒子与顶部高光，发现 / 我的 / 迷你播放条三个块也去掉独立底色与边框，直接透出背景画面；`MiniPlayer` 同步去掉卡片底色、边框与投影，仅保留 2px 进度细线。
- **可读性保障**：透明悬浮文字按明暗模式添加与背景相反方向的柔光投影（浅色模式白投影、深色模式黑投影），保证在复杂背景插画上仍清晰可辨。
- **契约测试**：`__tests__/themeConsistency.test.ts` 新增 2 项断言固定「无底色容器 / 有文字投影 / 箭头靠右」规则。

### 3.35 全站 UI 主题一致性与文案层级（v0.70.0）

- **容器主题化**：新增 `src/design/themeColors.ts` 的 `buildThemeColors(mode, backdropTheme, dynamicAccent)`，由 `dockTint` 的场景 `veil` 与 `primary` 推导 `background / surface / surfaceAlt / surfaceGlass / accent / border / scrim`；`ThemeProvider` 按当前背景主题实时生成色板，所有 80 处 `colors.surface` 引用自动跟随，不再出现固定纯白容器。
- **零色差**：`cardTint().wash` 与 `buildThemeColors().surface` 使用同一公式，设置分组卡片、BottomSheet、下载弹窗、返回按钮、列表行完全同色系。
- **可读性**：浅色 `textMuted` 加深至 `#5F564E`，深色 `#C2B8AD`；7 套主题 × 明暗模式下正文对比度 ≥ 7:1、次要文字与主题强调色 ≥ 4.5:1，`__tests__/themeConsistency.test.ts` 全量校验。
- **关于 APP 重构**：补充应用简介、当前版本与项目地址；保留在线更新与内置测试音源开关及免责声明；移除面向用户的开发评测内容（酷狗概念版评测仅保留在本文档 §3.34）。
- **文案层级**：删除下载弹窗、下载管理、歌单分组、确认弹层等处的解释性小字，危险确认将「不可恢复」直接并入按钮文案；元数据字号提升到 13px 以上。

### 3.34 酷狗概念版官方接口评测（v0.69.0 · 结论：不接入）

**调研对象**：酷狗音乐概念版扫码登录 / token 取链 / 签到会员机制（参考社区开源项目 musichub《酷狗概念版 HTTP 接口明细》与 MakcRe/KuGouMusicApi 文档）。

**实际协议链路**（全部为逆向私有协议，非官方开放平台）：
1. `GET login-user.kugou.com/v2/qrcode` 申请二维码（appid=1001，MD5 固定 salt 签名，生成 guid/mid）；本地把 key 拼成 `h5.kugou.com/apps/loginQRCode/html/index.html?qrcode={key}` 供微信 / 概念版 App 扫码。
2. `GET login-user.kugou.com/v2/get_userinfo_qrcode` 轮询（appid=3116），`data.status=4` 时取得 `token` 与 `userid`。
3. `GET gateway.kugou.com/youth/v2/ad/play_status` 账号验证；缺 dfid 时 `POST userservice.kugou.com/risk/v3/r_register_dev` 用 AES + RSA 加密设备信息做设备登记。
4. `GET gateway.kugou.com/v5/url` 播放取址：**固定 `quality=128`**，跳过试听与加密，仅返回 128k 公开 MP3；目录里虽有 `320hash / sqhash`，该取址接口并不使用。

**评测结论：不接入**，理由如下：
- **无官方授权**：上述接口不属于酷狗开放平台，需伪装客户端 UA、固定签名盐与设备指纹，违反平台服务条款，签名或风控策略一变即整体失效。
- **「签到领会员」不构成第三方授权**：签到会员是酷狗概念版 App 内的活动权益，会员身份不能推导为第三方 App 有权调用其接口或下载受版权保护的音频；在外部客户端用 token 取链播放/下载仍存在版权与合规风险。
- **账号安全与风控**：接入意味着让本 App 长期持有用户的酷狗账号 token，存在凭证泄露、账号异常与封禁风险。
- **收益有限**：取址固定 128k，与已内置的酷我公开 128k 音源同质，无法提供高品或无损。

**替代方案**：v0.68 已实现「用酷狗音乐播放」按来源直达官方 App，用户可在官方 App 内完成签到、听歌与下载；应用内继续只聚合公开可播放内容。

### 3.33 内置测试音源开关与免责声明（v0.69.0）

- 应用回到「空壳」定位：新用户打开不预装 B站 / 酷我内置音源（`SettingsProvider.testing.builtinSourcesEnabled` 默认 `false`），`PluginProvider` 按该开关同步或移除 `builtin: true` 的插件，用户手动导入的插件不受影响。
- 「关于 APP」提供「内置测试音源」开关与免责声明；首次打开须确认「我已知悉并同意免责声明」，记录 `disclaimerAcceptedAt` 后才启用内置音源。
- 无可用音源时的错误提示改为引导至「关于 APP」开启测试音源或自行导入插件。

### 3.32 在线更新：静默检测 + 红点角标（v0.69.0）

- `src/core/update/updateCheck.ts`：语义化版本比较（兼容 `v` 前缀与 `-lite` 后缀）、7 天检测间隔、忽略冷却、GitHub Releases API 解析。
- `UpdateProvider`：进入 APP 后延迟 3 秒静默检测，**不弹窗**；发现新版本仅在设置页「关于 APP」与关于页「在线更新」显示红点。
- 用户点「忽略此次更新」后红点立即消失，7 天后再提示；「立即检查更新」可手动强制检查。

### 3.31 音频下载、命名规则进化与下载管理（v0.69.0）

- 入口：曲目操作菜单「下载音频」、播放页顶栏下载按钮；下载前弹窗可自定义歌名/歌手并预览最终文件名。
- 命名进化 `src/core/download/naming.ts`：剥离 B站平台尾巴、画质/转载标签，保留 `(Live)/(Remix)` 等版本词；UGC 源从「歌手 - 歌名」还原真实歌手，不把 UP 主名写成歌手；清理非法字符与超长标题。
- 音质与格式 `src/core/download/quality.ts`：音质选项由音源声明决定，B站/酷我等单一公开音质源不显示无意义选择器；格式按真实 URL 扩展名 / `Content-Type` 标准化，原生下载后按实际 MIME 校准扩展名（常见 MP3，实际为 m4a/flac/ogg 则按真实格式落盘）。
- 原生 `YuuneNativeModule.downloadAudio`：流式下载到 `Music/Yuune` 并登记 MediaStore（Android 10+ 用 `RELATIVE_PATH` + `IS_PENDING`）；`deleteDownloadedFile` 删除文件；`openMusicFolder` 跳转系统文件管理器定位到该目录。
- 设置 → 「下载管理」：查看已下载曲目与路径、直接播放、删除、打开手机文件夹、二次确认清空。

### 3.30 歌单一键匹配与已匹配 / 未匹配分组（v0.69.0）

- `src/core/import/batchMatch.ts` + `LibraryProvider.batchMatchPlaylist`：串行逐首匹配歌单里全部 pending 曲目，实时回报进度、可随时取消；音源整体故障（`PENDING_SEARCH_FAILED`）立即中止且不误标「无源」，确认无源才写入 `matchFailedAt`。
- 歌单页展示「已匹配 X / 未匹配 Y」统计、一键匹配进度条与取消、结果汇总（成功数、未匹配歌曲清单）；筛选胶囊「全部 / 已匹配 / 未匹配」，默认分两个分组展示，未匹配分组标注「点击可唤起原平台播放」。

### 3.28 原平台兜底播放：无源自动跳过 + 点击直达官方 App（v0.68.0）

- **来源登记**：`SharedSong` 与 `Track` 新增 `originPlatform` / `originId`；`linkImport.ts` 四个平台标准化函数逐首填入 hash / songmid / songId / rid 与原曲网页，`LinkImportScreen` 写入待匹配曲目；`applyPendingResolution` 回填时保留来源（只清空插件重解析用的 `originalUri`），匹配成功后仍可回原平台播放。
- **分级唤起链**（`src/core/import/originPlayback.ts` + `originLauncher.ts` + 原生 `openOriginPlayer`）：
  1. QQ 音乐 `qqmusic://qq.com/media/playSonglist?p=...`、网易云 `orpheus://song/<id>/?autoplay=1` 直达播放 scheme，定向 `setPackage`；
  2. 酷狗 `com.kugou.android` + `https://www.kugou.com/song/#hash=...`、酷我 `cn.kuwo.player` + `https://www.kuwo.cn/play_detail/<rid>` 等原曲网页定向到官方 App（App Links）；
  3. 通用 `ACTION_VIEW` 打开原曲网页，由系统选择器交给 App 或浏览器；
  4. 未安装官方 App 时打开网页版并提示安装。唤起前先 `playerPause()`，避免两个 App 叠音。
- **包可见性**：`AndroidManifest.xml` 增加 `<queries>` 声明四个官方包名与 https VIEW intent，满足 Android 11+ 检测与 `resolveActivity` 要求。
- **自动跳过与点击行为**：`PlayerProvider.playTracks` 新增 `autoSkip` 选项；自动跳过时已标记 `matchFailedAt` 的曲目直接略过不重复搜索，上限从连续 5 首提升到单轮最多 60 首（且不超过歌单长度）；用户主动点击「未找到音源」的曲目时不再重复搜索，直接走 `playTrackInOriginApp`。`TrackRow` 副标题提示「点击用 XX 播放原曲」，曲目菜单新增「用 XX 音乐播放」。
- **边界**：只做系统级跳转，不破解第三方会员/版权限制；能否完整播放由对应官方 App 与账号决定。
- **测试**：新增 `__tests__/originPlayback.test.ts`（四平台 scheme/包名/网页、历史 originalUri 反推、回填保留来源、原生 queries 与跳过逻辑），290 项全绿。

### 3.27 内置第二音源「酷我音乐」与失效音源提示（v0.67.0）

- **背景**：社区 MusicFree 插件（网易云 / QQ 音乐）直接依赖官方搜索接口，接口被风控或改版后插件内部 catch 成空数组，搜索页只显示「0 结果」，用户无法分辨是没收录还是音源已失效；B站音源以 UGC 翻唱 / 搬运为主，韩文歌、OST 原版覆盖有限。
- **新增 `plugins/yuune-kuwo-source.js`**（YSP v1，v1.0.0）：搜索走 `search.kuwo.cn/r.s?pcjson=1`（标准 JSON，不依赖伪 JSON 转换）；播放解析优先 `antiserver.kuwo.cn/anti.s` 返回的 128k MP3 直链，失败回退 `nmobi.kuwo.cn/mobi.s` 签名接口；`DURATION` 秒换算为毫秒写入 `Track.duration`；封面取 `web_albumpic_short`。
- **内置并默认启用**：`builtinSources.ts` 增加 `yuune.kuwo`（「予音内置 · 酷我音乐」），启动时随 B 站源一起自动同步，老用户升级即多出一个可用音源，无需手动安装；同一份源文件也可从下载站直链在插件页「从网络安装」导入（YSP 源导入路径已支持）。
- **空结果文案**：改为「没有返回结果（音源可能已失效，可到「我的 → 音源插件」停用或换源）」，不再让失效插件看起来只是「没搜到」。
- **实测**：与原生沙箱同协议的 Node 沙箱加载真实源文件，对酷狗歌单「韩系伤感」27 首跑「解析歌单 → 按需匹配 → 评分 → 取链」，18 首命中，18 首均解析出可 HEAD 的 MP3 直链（未命中的 9 首为酷我免费曲库确实没有的小众韩文曲目）。
- **测试**：新增内置酷我源契约断言（YSP 形态、无 axios 依赖、三个接口域名、毫秒换算），283 项全绿。

### 3.26 MusicFree 订阅清单导入与插件链路实测（v0.66.0）

- **订阅清单导入**：插件页新增对 MusicFree 社区通用订阅格式 `{ plugins: [{ name, url, version }] }` 的支持（`parseSubscriptionManifest`）。粘贴 `plugins.json` 订阅链接会展开成候选音源列表供逐个挑选安装，不再按脚本装载报「不是有效的插件」；普通 JSON 插件脚本不受影响。
- **插件链路实测**：搭建与原生 `MusicFreeSandbox` 同协议的 Node 沙箱（加载同一份 WebView 运行时与 crypto-js），对酷狗歌单「韩系伤感」（27 首，含大量韩文歌）跑完整链路：解析歌单 → 逐首待匹配 → 插件搜索 → 予音真实评分 → 取链验证。沙箱内自动导入网易云 / QQ 音乐社区插件（本环境 IP 被网易 462 / QQ 500 反爬拦截）与酷我夹具插件（可联网）——酷我单源下 27 首命中 18 首，18 首全部解析出真实可播放地址；韩文原曲在酷我无免费原版，设备上启用网易云 / QQ 后覆盖率会更高。
- **测试**：新增订阅清单 3 项用例 + 真实订阅链接实测，282 项全绿。

### 3.25 小众歌曲（韩文歌等）匹配与兜底（v0.65.0）

问题：导入酷狗歌单里的韩文歌等小众曲目，B站音源常常搜不到，自动匹配失败后用户既看不出哪些确认无源，也没有回原平台听的出口。

- **搜索关键词降级**：新增 `pendingKeywordVariants(query)`，按「歌名+歌手 → 只搜歌名 → 清理版本词后的歌名」逐轮搜索（`cleanTitleForSearch` 去掉 `(Live)` / `【无损】` / `DJ版` 等修饰，只删修饰不伤正文），每一轮都在所有已启用音源里找，命中即停。
- **无源曲目可见**：`Track` 新增 `matchFailedAt`；自动匹配失败（`PENDING_NOT_FOUND`）时 `LibraryProvider.markPendingFailed` 给歌单与收藏里的曲目打标，列表徽标从「待匹配」变为「未找到音源」，成功回填后自动消失。
- **手动匹配可改词**：曲目菜单「重新匹配音源」顶部新增搜索关键词输入框（默认预填歌名+歌手），`findSourceCandidates(track, keyword?)` 支持自定义关键词，音译名 / 版本词导致的搜不到可自己换词重搜。
- **原平台兜底**：导入时把酷狗 hash 记入 `originalUri`（`https://www.kugou.com/song/#hash=...`）；曲目菜单新增「用浏览器打开原页面」，应用内确实无源时还能跳回原平台听。
- **测试**：新增 7 项（变体序列、清理函数、韩文降级场景、失败标记、原页链接、改词重搜、空歌名不搜索），279 项全绿。

### 3.24 待匹配命中后必须继续解析播放地址（v0.64.0）

- **根因**：`PluginProvider.resolveTrack` 的 pending 分支在 `matchPendingTrack` 命中后直接检查 `matched.uri` —— 但 B站等 UGC 音源的**搜索结果只有曲目信息（bvid / cid / 标题 / 歌手 / 时长），没有播放地址**，`uri` 恒为空串。于是明明评分满分命中了正确候选，仍被判「未找到可播放音源」；手动「重新匹配音源」之所以能用，是因为它走的是 `resolveTrack(candidate)` → 插件解析，拿到了直链。
- **修复**：把插件曲目解析逻辑抽出为 `resolvePluginTrack(track)`（直链直接返回、否则按引擎 `resolveYuuneTrack / resolveMusicFreeTrack / resolveWithPlugin` 解析）。pending 分支匹配成功后一律 `await resolvePluginTrack(matched)` 拿到可播放地址，再 `applyPendingResolution(track, resolved)` 回填；`resolveTrack` 对非 pending 曲目直接委托给 `resolvePluginTrack`。
- **测试**：`linkImport.test.ts` 断言 pending 分支调用 `resolvePluginTrack(matched)`、不再以 `matched.uri` 判定成功、`resolvePluginTrack` 保留插件引擎解析分支；272 项全绿。

### 3.23 体检修补：待匹配反馈与版本一致性（v0.63.0）

- **待匹配状态可见**：`TrackRow` 对 `source: 'pending'` 的曲目在标题后显示「待匹配」徽标（播放匹配回填后自动消失）；播放页四套舞台共用 `StageFooter` 与 `MiniPlayer` 的播放键在 `status === 'loading'` 时改为 `ActivityIndicator` 并标注「正在加载」，解析音源期间不再毫无反馈。
- **回填保留导入元信息**：新增 `applyPendingResolution(pending, resolved)`（`src/core/import/pendingMatch.ts`），自动匹配与手动「重新匹配音源」共用：沿用原待匹配 id，保留导入时的歌名 / 歌手 / 专辑，只取音源的播放地址、音源 id 与原始信息，歌单不再被 B站 UGC 标题覆盖，歌词匹配继续用干净歌名。
- **失败原因用错误码区分**：`pendingResolveError(code, message)` / `pendingErrorCode(error)` 区分 `PENDING_NOT_FOUND`（自动跳过下一首）、`PENDING_NO_SOURCE`（未启用任何可搜索音源，直接提示启用插件）、`PENDING_SEARCH_FAILED`（搜索全部失败，提示检查网络，不自动消耗跳过次数）；`PlayerProvider` 不再比对中文错误文案。
- **导入时长兜底**：`LinkImportScreen` 存入 `Track.duration` 前校验 `Number.isFinite`，防止来源缺字段时写入 `NaN`。
- **版本号单一来源**：新增 `src/core/version.ts`（`APP_VERSION`），YSP 与 MusicFree 运行时环境 `appVersion` 改读该常量（此前写死 `0.43.0`）；`__tests__/versionConsistency.test.ts` 校验其与 `package.json`、`android/app/build.gradle` 同步。
- **音源 v4.6.2**：清理 `guessArtist` 中三处多余正则转义（ESLint 零告警），`plugins/yuune-bilibili-source.js` 与 `builtinSources.ts` 同步。
- **文档同步**：开发文档顶部版本 / 音源版本、设置页默认折叠、默认 Logo 等历史描述与现状对齐。

### 3.22 导入时长单位修复与默认暮蓝 Logo（v0.62.0）

- **导入曲目时长为 0（显示 0:00、匹配必失败）**：`Track.duration` 全应用统一为毫秒（插件 `parseDurationValue`、本地曲库、`formatDurationLabel`、`recordPlay` 都以毫秒存），但 `LinkImportScreen` 导入时把 `song.durationMs` 除以 1000 存成秒 —— 列表按毫秒格式化得到 0:00，播放匹配时 `pendingMatch` 又 `track.duration * 1000` 放大 1000 倍，被 15 秒时长硬门槛全部排除，导致「一首歌都匹配不上」。现导入直接存毫秒；`pendingMatch` / `PluginProvider` / `searchAll` / `TrackMenuProvider` 中所有 `track.duration * 1000` 统一去掉，改按毫秒直接比较与格式化。
- **酷狗分享数据标准化**：列表接口 `name` 常为「歌手 - 歌名」、歌手在 `singerinfo` 数组里（无 `singername`），此前标题整串带歌手、artist 为空。新增 `kugouArtistsOf` / `splitKugouName` 拆出歌名与歌手，封面地址的 `{size}` 占位替换为 400，歌单封面同步归一。
- **默认 Logo 改为暮蓝**：JS `DEFAULT_SETTINGS.branding.logo` 与 `BrandLogo` 回退、原生 `Branding.DEFAULT_KIND = KIND_MIDNIGHT`（读取/写入/清空/加载兜底）、`YuuneNativeModule` 兜底全部改为暮蓝；`AndroidManifest` 默认启用 `LauncherMidnight`、关闭 `LauncherLight`，应用图标指向 `ic_launcher_midnight`；`mipmap-*/ic_launcher(.round).png`、自适应前景 `ic_launcher_foreground.png`、图标底色 `#051839`、通知兜底徽章 `ic_brand_badge.png` 均由暮蓝原图重生成。用户切换 Logo 后仍由 `applyBrandLogo` 同步到原生，通知栏与下次冷启动同步变化。
- **测试**：更新默认 Logo 断言与时长单位用例，新增酷狗「歌手 - 歌名」拆分、导入时长保留毫秒、原生默认暮蓝断言。

### 3.21 导入匹配链路收尾修补（v0.61.0）

- **待匹配曲目 id 唯一化**：`LinkImportScreen` 每次导入生成 `batch = Date.now().toString(36)`，id 改为 `pending:${batch}:${index}`；此前 id 含歌单名与序号，同一链接导入两次会撞 id，回填 / 移除会串歌单。
- **回填覆盖收藏夹**：`resolvePendingTrack` 同时替换 `playlists` 与 `favorites` 里的待匹配条目。
- **回填 id 与播放状态一致**：`PluginProvider.resolveTrack` 的 pending 分支返回 `id: track.id`（保留待匹配 id）、`resolved: true`、`resolvedAt`、`originalUri: ''`；`TrackMenuProvider` 手动选定候选后同样沿用原 id。歌单、队列、收藏用同一个 id 对齐，且 10 分钟后 `needsTrackResolution` 能按 `pluginRaw` 重新解析过期地址。
- **播放失败自动跳过**：`PlayerProvider.playTracks` 捕获「未找到可播放音源」且起始曲目为 pending 时，自动改播 `index + 1`，连续跳过上限 `MAX_PENDING_AUTO_SKIP = 5`，成功播放后清零；首次跳过提示「未找到可播放音源，已自动跳过」，达上限提示后停在错误状态。
- **手动重新匹配候选质量**：`pickSourceCandidates` 改为复用 `scoreCandidate` + `candidateExtra` 按匹配评分排序取前 12 条（不再要求标题逐字相等，UGC 标题带歌手名也能进候选），同分时标题精确匹配优先；候选行副标题由音源 id 改为「歌手 · 时长」。
- **本地曲库匹配同步适配**：`enrichment.scoreLocalCandidate` 的标题 / 歌手评分改用 `titleSimilarity` 与 `artistSimilarity`（含候选 raw 文本），本地文件匹配 B 站类候选时不再因 UP 主名丢分。
- **测试**：新增候选排序、UGC 候选、导入 id 唯一、收藏回填、resolved 标记与自动跳过断言，共 264 项全绿。

### 3.20 时长优先匹配与手动重新匹配入口（v0.60.0）

- **5 秒容差**：`durationSimilarity` 改为误差 ≤5 秒记满分（`DURATION_TOLERANCE_MS`），5~15 秒线性递减至 0，≥15 秒记 0（`DURATION_REJECT_MS`）；评分权重调整为标题 0.45 / 歌手 0.25 / 时长 0.3，使时长成为关键匹配项。
- **时长硬门槛**：`matchPendingTrack` 中任一方有时长且误差 >15 秒的候选直接排除，不参与评分；首屏（第 1 页）没有合格候选时自动翻第 2 页再评；整组候选都被排除时返回 null（提示未找到），不播错版本。
- **详情文字纳入匹配**：`candidateExtra` 改为聚合 `track.raw` 中除标识/资源地址外的全部文字字段（标题、歌手、原始标题、UP 主、标签、简介、详情页字段），单字段截 600 字、总长 3000 字。B 站音源 `description` 截断由 200 放宽到 400（v4.6.1，已同步 `builtinSources.ts`）。
- **手动匹配入口**：待匹配（`pending`）曲目在曲目菜单显示「重新匹配音源」，点击进入同歌换源候选列表由用户自选，选定后调用 `resolvePendingTrack` 回填歌单；已匹配曲目仍为「同歌换源」。自动匹配不提供候选选择步骤。
- **测试**：新增时长 5 秒边界、超 15 秒直接排除、多候选按时长选同版本、翻第二页、曲目菜单入口断言，共 258 项全绿。

### 3.19 B站音源歌手识别与匹配评分（v0.59.0）

- **问题**：B站音源的 `artist` 取自视频作者（UP 主名），不是演唱者；导入歌单里的歌手是原唱名，`scoreCandidate` 拿两者做二元组相似度几乎为 0，导致正确结果被判低分而匹配不上。
- **音源侧解析真实歌手**：`plugins/yuune-bilibili-source.js` 新增 `guessArtist(rawTitle, songName)`，从标题中剥离歌名（书名号优先）后取剩余片段，过滤版本词/搬运词（高音质、4K、伴奏、翻唱、搬运、修复等）得到歌手名；解析成功则 `artist` 用歌手名，失败回退 UP 主名，并始终输出 `uploader` 字段（UP 主名）。版本升至 4.6.0 并同步 `builtinSources.ts`。
- **匹配侧不再只比 artist**：`MatchCandidateInfo` 新增 `extra`（原始标题 + UP 主 + 标签 + 简介，由 `pendingMatch.candidateExtra` 从 `track.raw` 聚合）。`artistSimilarity` 改为在 `extra + artist` 的宽松归一化文本中查找歌手名，命中即满分，未命中给中性 0.4；`titleSimilarity` 在二元组相似度之外补充子串包含判定（「周杰伦 晴天」这类标题不再被压到 0.5 以下）。`auto` 门槛同步提到 0.82，`matchPendingTrack` 增加 `titleSim ≥ 0.5` 的拒绝条件，避免标题不沾边却因时长吻合被播出。
- **测试**：新增 B站式候选（artist 为 UP 主）评分与按需匹配用例、包含关系标题相似度断言，版本断言更新为 4.6.0，共 254 项全绿。

### 3.18 链接导入改为「先建歌单、播放时匹配」（v0.58.0）

- **导入阶段只解析不搜索**：`LinkImportScreen` 移除逐首匹配进度、候选 ActionSheet、手动搜索 BottomSheet 与确认按钮；解析成功后用 `createPlaylistWithTracks` 一次性把全部歌曲以 `source: 'pending'` 占位曲目写入新歌单，直接跳转到歌单页。大歌单不再在导入时发起成百上千次音源搜索。
- **播放阶段按需自动匹配**：`TrackSource` 新增 `'pending'`；`needsTrackResolution` 将其纳入解析链，`PluginProvider.resolveTrack` 遇到 pending 曲目调用 `matchPendingTrack`（复用 `matchSharedSong` 评分，自动选最佳候选，无合适结果提示「未找到可播放音源」，无需用户确认）。`PlayerProvider` 在起始曲目与后台预解析窗口匹配成功后调用 `resolvePendingTrack` 回填歌单，下次播放不重复搜索。
- **测试**：`__tests__/linkImport.test.ts` 更新导入页行为断言并新增 `matchPendingTrack` 四组用例（自动最佳、标题回退、低分拒绝、异常安全回退），共 251 项全绿。

### 3.17 背景插画完整展示与粒子去容器（v0.57.0）

- **背景插画原比例完整展示**：`AmbientBackdrop` 的主背景图由 `resizeMode="cover"`（等比放大裁切，底部山野/地面等细节被切掉）改为按 `BACKDROP_ART_RATIO = 720/1260` 计算 contain 尺寸、贴底居中完整展示，屏幕比画幅更修长时上方空隙用插画顶边色（`BACKDROP_EDGE`）铺底与天空自然衔接；矢量 `SceneLayer` 仍作解码失败兜底。
- **粒子不再套圆形容器**：删除 `BackdropParticles` 中雪、枫叶、樱花近景粒子的圆形半透明 `halo` 色块容器及 `styles.halo`，只保留粒子本体（`SnowflakeArt / MapleArt / PetalArt`），飘落轨迹与翻滚不变。

### 3.16 酷狗短链修复与原生品牌图同步（v0.56.0）

- **酷狗短链解析修复**：`defaultFetch` 之前丢弃了 fetch 返回的 `response.url`（跟随 302 后的最终地址），导致 `t1.kugou.com/...` 短链永远解析不到 `specialid`，报「链接里没有可识别的歌曲或歌单」。现已透传最终地址并补 `User-Agent`；另加一层兜底：拿不到 `response.url` 时从落地页 HTML 里提取 `specialid / global_specialid`。
- **酷狗接口签名参数补全**：对齐官方 `infSign` 实现，`kugouGet` 将签名用到的公共参数（`srcappid=2919`、`clientver=20000`、`clienttime`、`mid`、`uuid`、`dfid`）随 query 一并发送，修复 `error clientver`（20010）与 `errcode 1001`。实测 `t1.kugou.com/7HxEVb3G8V2` 解析出歌单「回忆启航…」82 首。
- **设置页默认全部收起**：移除「外观」分组默认展开，四组均为标题 + 当前配置摘要，由用户自行点开。
- **原生品牌图与新 Logo 对齐**：启动过渡层 `brand_logo_{light,dark,sakura,mint,amber,midnight}.jpg`、通知小图标剪影 `brand_silhouette.png` 与 `ic_stat_yuune.png`（五密度）、通知默认封面 `ic_brand_badge.png`、自适应图标前景/单色与默认 `ic_launcher*.png` 全部按新 Logo 重新生成。

### 3.15 入口归拢与界面文案清理（v0.55.0）

- **链接导入入口归位**：从搜索页输入框下方（散落入口）移除，改放到「我的 > 歌单」区标题右侧，与「新建」并排为「导入」胶囊按钮——与「新建歌单」同域，符合「导入即生成歌单」的操作心智，全应用仅此一处入口。
- **删除界面说明性小字**：导入页顶部整段说明、剪贴板提示条（改为静默填入）、手动搜索无结果引导长句（收敛为「没有结果」）、ActionSheet 项副文案；设置页仅保留品牌与版本号。
- **低质量代码清理**：删除无意义包装 `inStackBottom`、桥接层零引用死函数 `playerReplaceQueueItem`、`chooseCandidate` 改为按稳定 key 匹配（消除对象引用比较隐患）、网易云请求封装并入统一 `publicH5Get`、清理重复样式键与失效依赖项。

### 3.14 第三方分享链接导入 + 六套差异化 Logo（v0.53.0）

- **链接导入歌单**：搜索页新增「粘贴酷狗 / QQ / 酷我 / 网易云链接，一键导入」入口（`linkImport` 路由）。`src/core/import/linkImport.ts` 内置酷狗 H5 签名（盐 `NVPh5oo7…`、参数字母序、**`k=v` 对之间无 `&` 分隔**——通过无头浏览器 hook 官方 `@kg_request` chunk 破案）与 MD5（自移植 blueimp 实现，不引入 crypto-js）。支持 `t1.kugou.com` 短链展开（RN fetch 跟随重定向读 `response.url`）→ `/v5/special/info_v2` 歌单元数据（名称/创建者/封面）→ `/v2/get_other_list_file` 分页拉全歌曲；网易云支持 `163cn.tv` / `y.music.163.com` / `music.163.com/#/song?id=…`（兼容 hash 路由参数），`/api/v3/playlist/detail?n=100` + `trackIds` 批量 `/api/song/detail` 补拉全曲。QQ 音乐支持 `y.qq.com/n/ryqq/playlist|songDetail`、`n/yqq/playsquare/*.html`、`#type=playlist&id=…`（含 `url.cn` 短链展开后落地地址），走 `c.y.qq.com/v8/fcg-bin/fcg_v8_playlist_cp.fcg`（秒级时长换算毫秒，大歌单按需放宽 `n`）与 `fcg_play_single_song.fcg`；酷我支持 `www.kuwo.cn/playlist_detail/<pid>`、`m.kuwo.cn/newh5app/playlist_detail/<pid>`、`song_detail/<rid>`、`?mid=`，走 `wapi.kuwo.cn/api/www/playlist/playListInfo`（`pn` 分页 + 去重）与 `/api/www/music/musicInfo`。三家均已在真实公开接口上端到端核验。
- **音源匹配**：`matchSharedSong` 用标题/歌手归一化（去括号附注、Live/feat）+ 模糊相似度 + 时长差（>15s 记 0 分）对 B 站音源候选评分；总分 ≥0.78 且标题相似 ≥0.82 自动匹配，其余进入人工确认列表（可换候选、可跳过）。
- **导入界面**：`LinkImportScreen` 分「粘贴 → 识别 → 逐首匹配 → 确认入歌单」四阶段，已匹配走主题色徽章；每行可在候选面板点「手动搜索其它音源…」按歌名/版本精确指定，无候选的行直接打开手动搜索；进入页面自动读系统剪贴板（原生新增 `getClipboardText`），发现分享链接直接填入并给主题色提示条；逐首匹配阶段显示「正在匹配音源 n/N · 曲名」实时进度。
- **六套差异化 Logo**：light 保留经典「猫扑蝴蝶」，其余五套各自独立创意概念——dark 月牙酣眠、sakura 樱枝探头、mint 茶杯窝猫、amber 黑胶耳机、midnight 星窗望月；同一 matte 编辑插画质感、只换色调基调，全部保持猫与背景强对比以兼容通知栏剪影提取；mipmap 60 张与 512² JPEG 重新生成（每张 26~36 KB）。

### 3.13 启动页背景与 AI 重绘 Logo（v0.52.0）

- **启动页背景**：`SplashGate` 读取 JS 持久化设置（SharedPreferences `yuune_store` / `yuune.settings.v1` 的 `appearance.backdropTheme` + `themeMode`，system 按系统深浅色解析），把对应 `src_assets_backdrop_{theme}_{mode}` 随包插画以 `CENTER_CROP` 铺满启动页，中央叠当前 Logo；首次启动无存档、主题为 none 或资源缺失时退回 Logo 主色纯背景（兜底色先铺，绝不白屏）。启动页与首屏背景从此无缝衔接。
- **AI 重绘六套 Logo**：统一「猫扑蝴蝶」构图重新生成（2048² 生成 → 512² JPEG 约 24~37 KB / 张），保持猫与背景强对比以兼容通知栏剪影对比度提取；桌面 mipmap 六套 × 5 密度 × 方形（22% 圆角，与 SplashGate / 徽章同比例）+ 圆形共 60 张 PNG 全部由脚本重生成。

### 3.12 交互与视觉一致性打磨（v0.52.0）

- **设置页信息架构**：四组手风琴折叠，默认展开「外观」；舞台 / 横屏布局改为 `StageThumb` / `LandscapeThumb` 可视化缩略选择，舞台改名为清透 / 封面 / 玻璃 / 圆盘；背景主题选项带 `dockTint` 主题色点（与底栏取色同源）；清空本地数据确认弹层补「不可恢复」提示。
- **返回按钮统一**：`BackButton`（40 / 紧凑 36，图标 18，点击带轻触感）替换 PageHeader、SearchScreen、SourceCollectionScreen 三处各写一套的返回键。
- **触感反馈**：`design/haptics.ts` 统一 `haptic(kind)`（light / tick / medium），经 `YuuneNativeModule.haptic` 走 `View.performHapticFeedback`（零权限、尊重系统开关，测试环境短路）；接入返回、底栏切页、mini 播放、播放 / 上下曲、设置分段与开关、舞台顶栏与收藏 / 更多。
- **空态 / 加载 / 错误三态**：新增 `design/components/StateView.tsx`（`LoadingState` 转圈 + 说明、`ErrorState` 复用空态骨架并切 `tone="danger"` + 默认「重试」），图标库补 `alert`；库页 / 音乐页 / 搜索首屏 / 合集页 / 歌词预览全部改用统一组件；空态文案统一为「还没有…」口径（不再混用「暂无」）。
- **四套舞台美术统一**（`PlayerStageThemes.tsx`）：顶栏四套都用带主题淡描边的圆形按钮；播控两侧收藏 / 更多统一加 `sideCircle` 底；头部封面缩略图抽为 `CoverThumb`（56 / 圆角 14 / 3px 描边，仅换色）；歌名统一 800 字重 + 0.2 字距、歌手统一 12.5 号 + 500 字重 + 3px 上间距。
- **AI 定制背景插画**：弃用原「原型录制 + 矢量升级」的简笔 SVG 场景（雪人、三角松树等造型简陋），改为 6 主题 × 深浅色共 12 张 AI 生成插画（`src/assets/backdrop/{theme}_{mode}.jpg`，720×1260 渐进式 JPEG，总计约 1.1 MB，经 `BackdropArt.ts` 静态打包）；统一低饱和编辑插画风格，上半部留白给 UI、下半部按空气透视分层远景山脊 / 中景林木屋舍 / 近景地景，无人物 / 雪人 / 文字 / 花哨光效；`AmbientBackdrop` 以 `resizeMode="cover"` 绘制插画，图片解码失败时才回退旧版 `SceneLayer` 矢量兜底。
- **背景氛围与粒子精修**：主题切换交叉淡入（保留旧层 420ms）+ 极轻的双径向 `AmbientGlow` 呼吸漂移（浅 0.08 / 深 0.14，不压过插画）；`ParticleArt` 雪晶改为柔焦六枝、萤火改为柔光点、叶脉与星芒淡化；`BackdropParticles` 降低粒子密度与不透明度、统一风场 `WIND_BIAS = 0.36`、近景 `halo` 柔光、雪 / 枫叶 / 花瓣经 `fallOpacity`（0.88→1 段）落地淡出；`SceneMist` 为屏幕底部铺一层更轻的主题色薄雾并缓慢呼吸，接住落下的粒子。动效精致化：花瓣 / 枫叶由匀速 360° 自转改为摆动旋转 + 侧翻翻面（`rock` + `flip`），流星由连续流星雨改为偶发划落（4 条长周期、仅周期前 18% 可见）并删除旧矢量场景遗留的烟囱烟雾，萤火虫改为更接近虫体眨眼的忽明忽暗（0.1→0.9）。
- **危险操作二次确认**：删除歌单（`deleteVisible`）、卸载插件（`removeTarget`）先弹 `ActionSheet`，danger 项带「不可恢复」提示，与「清空本地数据」保持同一确认语言。
- **测试**：新增 `__tests__/designPolish.test.js`（返回键 / 触感 / 背景 / 设置页 / 三态 / 确认 / 舞台统一 / 落地淡出与薄雾）；`settingsScreen.test.tsx` 改写为默认展开外观 + 手风琴逐组展开。

## 4. 音源引擎（YSP v1）

### 4.1 协议

音源脚本通过 `yuune.defineSource({ id, name, version, author, description, search, resolve, lyrics })` 注册，运行在原生 WebView 沙箱（`MusicFreeSandbox`），可用宿主能力：

- `yuune.http(url, { method, headers, timeout })` → `{ status, text, ... }`（JS 侧带超时兜底）
- `yuune.storage`（持久化键值）、`yuune.crypto.md5`、`yuune.env`

搜索返回条目数组；合集返回分P数组；解析返回 `{ url, headers }` 或字符串；歌词返回 LRC 文本。`src/core/plugins/yuuneRuntime.ts` 负责映射为 `Track` 并透传 `pluginRaw`（确保 `bvid/cid` 不丢）；`fetchYuuneCollection` 负责合集分P映射并继承合集封面与 UP 主。

### 4.2 内置 B站音源 v4.6.2

- **搜索**：WBI 签名接口 `wbi/search/type`（`wts + w_rid`，密钥取 `nav` 并缓存 12h），`page_size=50` 一次填满首屏；每页对外 45 条，后续页优先消费溢出池，不足再懒加载下一页；会话缓存 10 分钟。
- **定向召回**：单曲模式命中不足时串行补搜 `主题曲/片尾曲/插曲/OST`。
- **合集二级页**：搜索结果里的合集/长视频（时长 ≥10 分钟）只返回一行并标记 `_isCollection`，不在搜索页展开分P（不额外请求 pagelist）；点击后 App 进入 `SourceCollectionScreen`，调用 YSP `collection(bvid)` 拉取全部分P（≤300，歌名取分P标题，`bvid#cid` 唯一标识），可点歌、播放全部；点歌以整个合集为播放队列。合集条目的「更多」菜单只保留「查看合集曲目」，避免误触只播第一首。
- **解析**：`playurl` 取 dash 最高码率音频流；`bvid|cid` → 播放地址缓存 30 分钟并落盘，`cid` 缓存同样落盘。
- **指纹**：`spi` 获取 `buvid3/buvid4`，补 `b_nut`、`b_lsid`，Cookie 落盘 6 小时复用。

### 4.3 请求调度与风控策略（v4.4）

所有 B站请求（spi、nav、搜索、分P、playurl）统一经过**单条串行队列** `scheduleRequest`，没有并发：

| 机制 | 说明 |
|---|---|
| 请求头 | `User-Agent` + `Accept` + `Accept-Language` + 对应站点的 `Referer/Origin` |
| 基础间隔 | 搜索 280ms，播放解析 170ms；全局乘以自适应系数 `_gapScale` |
| AIMD 自适应 | 命中风控 `_gapScale ×1.8`（上限 6 倍），连续 6 次成功后 `×0.88` 回落，最低 1 |
| 风控恢复 | 412/429 或业务风控码：丢弃 Cookie 与 WBI 密钥，退避 0.9s/1.8s 后重试（最多 2 次，重试前重新取指纹并重新签名） |
| 不长时间封禁 | 取消旧版 60s~30min 熔断及其落盘，升级时清理旧 key（`bili_circuit_v1` 等） |
| 请求合并 | 同资源在途请求（playurl/pagelist）合并；重复搜索命中会话缓存零请求 |

**说明**：风控由平台服务端综合判定，客户端无法「保证不触发」；以上做法是把请求量、频率与请求特征收敛到正常客户端范围，并在受限时快速降速、避免放大。不采用代理池 / 伪造多账号等规避手段（不稳定、违反平台规则且更容易被判异常）。

## 5. 可观测性

- 原生 `AppLog`：滚动文件日志；`YuuneNativeModule` 暴露 `appendAppLog`、状态事件透传 `error`。
- JS `src/core/diagnostics/logger.ts`：`logInfo/logWarn/logError`，统一写入原生日志；
- 「我的 → 运行日志」合并展示运行日志与崩溃日志，支持复制/清除。
- 关键日志标签：`Play/request`、`Play/prefetch`、`Play/native-error`、`Play/recover`、`Play/stall`、`YSP/search`、`YSP/resolve`、`Plugin/resolve`、`Http[yuune]`。

## 6. 开发与发布

```bash
npm install
npm run typecheck
npm run lint
npm test
```

- 本地只改代码；构建由 GitHub Actions 完成。
- 提交到 `main`：CI 执行类型检查 / Lint / 单测。
- 发布：打 tag `vX.Y.Z` 并推送 → `Android Build` 构建完整版与精简版 APK 并自动创建 Release。
- 修改内置音源 `plugins/yuune-bilibili-source.js` 后，必须重新生成 `src/core/plugins/builtinSources.ts`（保持版本号一致）。

### 版本号位置

| 文件 | 字段 |
|---|---|
| `package.json` | `version` |
| `android/app/build.gradle` | `versionCode`、`versionName`（含 `-lite`） |
| `src/core/version.ts` | `APP_VERSION`（插件环境 `appVersion` 取自此处，单测校验与上面两处同步） |
| `plugins/yuune-bilibili-source.js` | `version`（音源版本） |
| `__tests__/yuuneRuntime.test.ts` | 版本断言 |

## 7. 工程约定

- 不堆叠临时补丁：先明确根因，改动落在正确的层级（播放调度在 `PlayerProvider`，请求与缓存逻辑在音源插件，UI 只消费状态）。
- 状态与原生队列的边界必须单一：任何队列窗口变化都要同步 `nativeBase/nativeCount`，并保证事件映射可校验。
- 新增异步链路必须有取消/令牌校验（`playRequestRef`、`extendTokenRef`、请求 `requestId`）。
- 新增功能配套单测；`__tests__/` 中覆盖播放窗口映射、搜索聚合、YSP 运行时与音源源码约束。

## 8. v0.72.0 全项目细节自评与打磨

以「透明悬浮、入口即跳转、细节统一、本地边界清晰」为准绳，对全部页面、菜单、下载链路与多形态适配逐项自纠自查。

| 维度 | 自查发现 | 本轮处理 | 评分 |
|---|---|---|---|
| 透明悬浮与底色统一 | v0.70 底栏与设置入口有底色卡片；v0.71 已去底栏/入口底色，但设置分组展开后仍铺 `cardTint.wash` + 边框阴影 | 展开内容改为透明 + 细分隔线，移除 CardDecor/阴影/底色 | 9.5 |
| 对齐与排版 | 「数据」箭头贴文字；多处元信息 10–12px | 箭头统一 `marginLeft: 'auto'`；全站字号 ≥12px，底栏/迷你条 13px+ | 9.5 |
| 本地音乐与下载边界 | 本地曲目在菜单与播放页仍出现「下载音频」「同歌换源」 | 新增 `download/eligibility.ts`，菜单/舞台/弹窗/Provider 四处贯通拦截并提示 | 9.5 |
| 播放与音源匹配 | 按需匹配、5 秒时长容差、B站歌手提取、原平台兜底已闭环 | 保持；冷门曲目仍依赖原平台 App 或手动换源 | 9.0 |
| 导入与批量匹配 | 导入即建歌单、一键匹配、进度与取消、已/未匹配分组 | 保持 | 9.0 |
| 下载管理 | 命名标准化、音质按源能力、MIME 校准扩展名、直达文件夹 | 补本地文件不可下载的服务层防御 | 9.0 |
| 更新与合规 | 7 天静默检测红点、关于页简介、测试音源免责声明 | 保持 | 9.5 |
| 无障碍与多形态 | 7 主题×明暗 WCAG AA、大屏限宽、横屏、减弱动效、触感反馈 | 字号统一 ≥12px，透明文字柔光投影加大 | 9.0 |
| 工程稳定性 | 异步取消令牌、错误边界、运行日志 | 340 项测试全绿、typecheck/lint 干净 | 9.5 |
| 交付与版本一致性 | 双包 APK、下载页、Release | 版本三处同步并有单测锁定 | 9.5 |

**综合：9.3 / 10**。未给满分的原因：公开免费音源对冷门/外语曲目覆盖有限，且复杂插画背景下纯透明文字的可读性存在客观上限，需要继续按真实设备观感微调。

## 9. v0.73.0 主入口链路全透明统一

延续 v0.71 / v0.72 的「透明悬浮、入口即跳转、不用底色容器框住」原则，把主入口链路剩余的底色卡片全部清零，统一为 `floatingText` / `floatingIcon` 柔光投影 + 细分隔线。

| 页面 | 处理 |
|---|---|
| 发现页 | 搜索入口、继续听、空态、本地曲库入口、歌单卡片全部去底色/装饰色块/阴影，改为透明 + 细分隔线 |
| 我的页 | 听歌回顾统计卡、入口组、歌单行、空态全部透明，按压由透明度反馈，右箭头统一 16px |
| 关于 APP | 三块信息卡与免责声明框改为透明 + 细分隔线，长文本加柔光投影保证可读性 |
| 返回按钮 | 去除圆形底色、边框与 elevation，透明悬浮 + 图标柔光投影 |

功能控件（分段选择、开关、封面、播放按钮、弹层）保留主题色以保证操作识别与可读性；341 项测试全绿，新增契约测试固化主入口无底色容器。

## 10. v0.74.0 背景全局化：底栏真正悬浮在插画上

修复「底栏区域露出纯色底、背景看不出来」的根因：背景插画原先只铺在各 Tab 页面内部，
而 LiquidDock 是页面的兄弟节点，底栏背后只有导航层 `colors.background` 纯色。

- RootNavigator 竖屏 / 横屏分支各渲染一个全局 `AmbientBackdrop`，插画铺满整屏（含底栏与安全区）。
- 14 个页面移除自带背景层，根容器改透明，切换页面时背景不再重复叠加与闪变。
- PageHeader 标题补柔光投影，保证二级页标题在鲜明插画上可读。
- 342 项测试全绿，typecheck / lint 干净，新增契约测试锁定全局背景结构。

## 11. v0.75.0 主题即时切换与应用内断点续传更新

### 主题切换「点第二次才生效」根因修复

`AmbientBackdrop` 的交叉淡入 effect 原依赖 `[theme, shown, fade]`：点击新主题后
`setShown` 触发二次渲染，React 先执行 cleanup（`anim.stop()`）把淡入动画停在 0，
再跑 effect 时 `theme === shown` 直接 return——新主题层永远停在透明，
要等下一次切换才把上一次的主题「顶」出来，与用户观察完全吻合。

- 改用 `shownRef` 记录当前展示主题，动画 effect 依赖收敛为 `[theme, fade]`，一次点击立即生效；
- 卸载时统一停止动画，避免对已卸载组件 setState；
- designPolish 契约测试新增回归锁定：切换动画 effect 依赖中不允许出现 `shown`。

### 应用内更新（后台断点续传）

原先发现新版本后只能 `Linking` 跳转下载页。现改为完全应用内闭环：

| 环节 | 实现 |
|---|---|
| 直链解析 | `updateCheck.pickApkAssetUrl` 从 Release assets 精确匹配 `yuune-v{version}-local.apk`，只有 lite 资产时回退跳转 |
| 原生下载 | `downloadUpdateApk`：半成品存 `Android/data/<pkg>/files/updates/*.apk.part`，发 `Range` 请求断点续传；服务器不支持续传则自动重下 |
| 进度上报 | `YuuneUpdateProgress` 事件（约 400ms 一次），关于 APP 页显示进度条与百分比 |
| 网络波动 | 失败保留半成品，JS 侧按 5s/15s/30s 自动重试三次；再失败等下次启动续传 |
| 误退出 | 下次进入应用：完整包直接标记可安装；半成品自动接着下载，不重来 |
| 安装 | `installUpdateApk`：无安装权限先跳系统授权页；有权限经 FileProvider 拉起系统安装器 |
| 安装后清理 | 启动时 `cleanupUpdateApks(currentVersion)` 删除所有 ≤ 当前版本的安装包与半成品 |

权限与清单：新增 `REQUEST_INSTALL_PACKAGES`，注册 `FileProvider`（`@xml/file_paths` 指向 updates 目录）。

343 项测试全绿，typecheck / lint 干净。

## 12. v0.76.0 歌单页 SectionList 崩溃修复

用户运行日志中两次 `Cannot read property 'length' of undefined`，栈顶均为
`VirtualizedSectionList.getItemCount` ← `PlaylistScreen`。

根因：v0.69 引入「已匹配 / 未匹配」分组筛选时，`SectionItem` 把曲目数组命名为 `tracks`，
而 React Native `SectionList` 强制要求每个 section 使用 `data` 字段；`getItemCount`
读取 `section.data.length` 得到 `undefined.length`，导致进入任意非空歌单即崩溃。

- 新增 `src/features/playlist/sections.ts` 纯函数 `buildPlaylistSections`，统一产出
  `{ title, data }` 结构，保证 `data` 恒为非空数组、不产出空分组，并在入参异常时降级为空数组。
- `PlaylistScreen` 改为消费该纯函数，补齐 `ListEmptyComponent` 与完整 `extraData`
  （匹配数、筛选状态、匹配进度变化时同步刷新分组）。
- 新增 `__tests__/playlistSections.test.ts` 回归测试，锁定 `data` 字段契约与分组逻辑；
  同时更新 downloadFlow 契约断言。347 项测试全绿，typecheck / lint 干净。

## 13. v0.77.0 全项目逐行自检与底层加固

针对 v0.76 歌单崩溃暴露出的「存储数据零校验、异常路径靠运气」问题，按「逐行读一遍 + 修复 + 用测试锁住」重做了一次全项目自检，覆盖 `src` 111 个 TS/TSX（约 3.4 万行）与 Kotlin 侧全部核心文件。

### 根因归类：所有崩溃同源

`storage.loadJSON` 只做 `JSON.parse` + fallback，不做 schema 校验；各 Provider 各自零散判断（甚至只判断 `Array.isArray`），导致坏数据 / 旧结构 / 半截条目被直接传进组件与播放器。v0.76 的 `section.data.length` 与会话恢复 `storedQueue[idx].duration` 属于同一类缺陷。

新增 `src/core/validation.ts` 作为唯一入口：`sanitizeTrack` / `sanitizeTrackList` / `sanitizePlayerSession` / `sanitizePlaylist(s)` / `sanitizePlayEvents`，关键字段缺失即丢弃条目，字段类型错误降级为安全默认值，下标与进度夹取到合法区间。

### 修复清单

| # | 缺陷 | 修复 |
|---|---|---|
| 1 | 歌单恢复时非法曲目被原样保留（`isValidTrack(track) ? enrich : track`），坏条目仍会进列表崩溃 | 歌单曲目统一 `sanitizeTrackList` 剔除非法项；收藏 / 最近播放 / 播放记录 / 下载记录 / 歌词绑定 / 已安装插件全部接入运行时校验 |
| 2 | 播放会话恢复只判 `Array.isArray`，缺字段条目直接读 `.duration` 抛 TypeError | 改用 `sanitizePlayerSession`，队列逐项校验 + 下标/进度夹取 |
| 3 | 一键匹配「取消」只改 `abortRef`，从未传进 `runBatchMatch.shouldAbort`，点了没用 | `batchMatchPlaylist` 增加第三参 `shouldAbort` 并透传给 `runBatchMatch`；歌单页传入 `() => abortRef.current`，离开页面自动置位 |
| 4 | 更新检测网络失败/超时/非 2xx 时 `cachedRelease=null` 且推进 `lastCheckAt`，已发现的新版本被抹掉并推迟 7 天 | 抽出纯函数 `applyCheckResult`：失败原样保留旧状态；成功才合并/清除；服务端版本滞后时保留本地更新版本；手动强制检查命中被忽略版本时解除忽略 |
| 5 | 下载未完成/下载在发事件前失败时界面卡在「下载中」；`installApk` 不校验 `phase` | 失败分支 `setApk(null)`；安装前 `phase !== 'ready'` 直接返回 `failed` |
| 6 | 更新包「下载完」仅以流结束为准，截断包会被当完整包安装；416 未处理；忽略更新后启动仍在后台偷跑下载 | 原生校验 `received == Content-Length`、校验 ZIP 头 `PK`；416 丢弃半成品从头重下一次；`resumeRef` 与重试回调尊重忽略状态 |
| 7 | `updatesDir()` 回退目录 `filesDir/external/updates` 与 `file_paths.xml` 的 `files-path path="updates/"` 不一致，无外置存储时安装抛异常 | 回退改为 `filesDir/updates`，与 FileProvider 白名单对齐 |
| 8 | `downloadAudio` 异常时遗留 MediaStore `IS_PENDING=1` 孤立行与半截文件；同名文件被系统改名后仍返回旧文件名；Android 9 以下缺写权限直接失败 | 失败回滚删除占位行/半截文件；成功后回查真实 `DISPLAY_NAME`；补 `WRITE_EXTERNAL_STORAGE(maxSdk=28)`，未授权时退回应用专属目录；校验 `Content-Length` 防截断 |
| 9 | 音源沙箱被系统回收/渲染进程崩溃后重建，JS 侧仍认为插件已加载，调用直接失败；MusicFree 无任何重试，予音正则不匹配「沙箱已失效」文案 | 新增 `sandboxRecovery.ts` 统一识别沙箱丢失报错，清标记重载后重试一次；两套运行时共用 |
| 10 | 插件列表恢复只校验 `manifest.id`，缺 `capabilities` 的旧数据会在搜索页 `.includes` 崩溃 | 新增 `sanitizeInstalledPlugin`，完整校验 manifest / 引擎 / 源码字段，半残数据丢弃 |
| 11 | 本地音乐判定无问题，但「加入下一首」不校验解析结果为空、不回填待匹配曲目 | `playNext` 解析后校验 `uri` 非空并回填待匹配曲目 |
| 12 | `Linking.openURL` 多处裸调，无匹配 Activity 时产生未处理 Promise 拒绝；`lyricBindings` 不校验对象结构（数组也会被当绑定表） | 统一 `openExternalUrl` 并提示；绑定表 `sanitizeBindings` 校验 |
| 13 | 原生播放队列起点 url 为空时会回落到前一首 | `handlePlayQueue` 优先落到起点之后第一首可播项 |

### 回归测试

新增 `__tests__/selfAudit.test.ts`（20 项）：校验器全覆盖（含 v0.76 同类的「坏曲目混在歌单里」与「损坏会话」）、`applyCheckResult` 四种分支、沙箱重试、以及上述修复的源码契约（取消接线、校验接入、原生长度/ZIP/416/路径对齐、清理占位行、外部链接封装）。测试总数 347 → 367 项全绿，typecheck / lint 干净。

### 自评（满分 10）

| 维度 | v0.76 | v0.77 | 说明 |
|---|---|---|---|
| 崩溃防御 | 8.0 | 9.5 | 存储层统一校验 + 关键异步路径全部有降级分支 |
| 更新可靠性 | 8.5 | 9.5 | 断网不清缓存、包完整性校验、忽略语义一致 |
| 下载链路 | 8.5 | 9.5 | 失败回滚、真实文件名、旧系统兼容 |
| 音源稳定性 | 8.5 | 9.3 | 沙箱重建自动恢复、插件数据校验 |
| 交互正确性 | 9.0 | 9.4 | 取消匹配真正生效、外部链接失败有提示 |
| 工程基线 | 9.0 | 9.5 | 367 项测试、契约测试锁定修复点 |

**综合：9.5 / 10**。剩余扣分项：公开免费音源对冷门曲目覆盖仍有限（依赖原平台兜底），复杂插画上纯透明文字的极限可读性仍需真机微调，以及尚未在真机上对本次原生改动做逐机型回归。

## 14. v0.78.0 后台匹配、未匹配不可播、版本选择更新与体验打磨

### 14.1 歌单一键匹配改为全局后台任务

| 项 | 实现 |
|---|---|
| 离开页面不中断 | 匹配任务从 `PlaylistScreen` 上移到 `LibraryProvider`（`matchJob` / `startBatchMatch` / `cancelBatchMatch` / `matchResult`），页面只订阅进度；离开歌单、切到别的页面继续跑 |
| 熄屏 / 切 App 继续 | 新增原生 `MatchKeepAliveService`（前台服务 `dataSync` + `PARTIAL_WAKE_LOCK`），起步/收尾由 `startMatchKeepAlive` / `stopMatchKeepAlive` 控制，进度通过通知实时显示；用户划掉后台任务时 `onTaskRemoved` 立即停止并释放锁 |
| 匹配提速 | 批量匹配改用 `matchPendingTrackOnly`，只回填搜索命中的曲目信息，不再逐首提前解析播放直链（播放时再按需解析），网络请求减半、降低触发风控概率；歌单落盘改为 400ms 防抖，避免每匹配一首同步写大 JSON |
| 进度可见 | 歌单页实时进度条 + 成功/无源计数；歌单卡片（音乐 / 我的）显示「匹配中 x/y」 |

### 14.2 未匹配曲目灰显、不播放、不跳第三方

- `TrackRow`：`source === 'pending'` 整行灰显，徽标统一为「未匹配 / 无音源」，删除「点击用 XX 播放原曲」提示。
- `PlayerProvider`：`playTracks` 入口用 `filterPlayableTracks` 剔除全部 pending 曲目并自动顺延到下一首已匹配曲目；移除播放失败自动唤起原平台的分支；`playNext` 拒绝待匹配曲目并提示；恢复会话时也过滤 pending。
- 歌单页点击未匹配曲目只给提示，不发起解析/播放；「⋯」菜单里仍可手动「重新匹配音源」「用 XX 音乐播放」「用浏览器打开原页面」「从歌单移除」。未匹配曲目菜单隐藏无意义的「下一首播放」。
- 歌单菜单新增「清除未匹配歌曲（N）」，确认后一次性移除该歌单全部未匹配曲目。

### 14.3 翻唱误判为原唱的规避

- `linkImport.ts` 新增版本标记识别（`analyzeVersionTags` / `extractVersionTags`）：扫标题中的翻唱 / 伴奏 / 纯音乐 / 钢琴 / 吉他 / 女声 / DJ / Remix / 变速 / 片段等标记；候选比查询多出强衍生标记时扣分并标记 `derivative`。
- `pendingMatch.pickBest` 拒绝衍生版本候选（查询本身要求翻唱 / 伴奏时除外），即使时长一致、简介写了原唱名也不会被自动当作原唱；手动换源列表仍能看到并按扣分后排序。

### 14.4 应用内更新：先选版本，再下载

- `ReleaseInfo` 增加 `liteApkUrl` / `apkSize` / `liteApkSize`，`pickApkAssetVariants` 同时解析完整版与精简版资产（含大小）。
- 关于页：检查更新只提示新版本，不再自动下载；点「选择版本更新」弹出选择层（完整版 / 精简版，显示体积与说明，默认跟随当前安装版本），点「下载所选版本」才开始下载。
- 原生：`getUpdateApkStatus` / `downloadUpdateApk` / `installUpdateApk` / `deleteUpdateApk` 全部支持 `variant`，文件名用 `-lite` 后缀区分，两版本可各自断点续传互不干扰；`installUpdateApk` 安装前再次校验 ZIP 头。
- 启动恢复只恢复已存在的半成品或已完成包，不再擅自下载全量包；忽略某版本后仍不后台偷跑。

### 14.5 回归测试

新增 `__tests__/v078Features.test.ts`（12 项）：未匹配队列过滤与灰显、衍生版本识别与自动拒绝（含「时长一致且简介提到原唱」的翻唱用例）、完整/精简版资产解析、检查更新不自动下载、原生版本变体/保活服务契约、延迟解析直链。测试总数 367 → 379 项全绿。

### 14.6 自评（满分 10）

| 维度 | v0.77 | v0.78 | 说明 |
|---|---|---|---|
| 后台任务可靠性 | 7.5 | 9.5 | 全局任务 + 前台服务 + WakeLock，切页/锁屏/切 App 不中断 |
| 匹配速度与准确率 | 8.5 | 9.3 | 延迟解析直链 + 防抖落盘提速；翻唱/伴奏/变速版本强制降权拒绝 |
| 未匹配曲目体验 | 8.0 | 9.6 | 灰显、不播放、不跳浏览器、不自动搜索；一键清除与菜单收敛 |
| 更新体验 | 8.8 | 9.6 | 用户可选完整/精简版后再下载，恢复只续传不偷跑 |
| 界面简洁度 | 9.0 | 9.4 | 歌单页匹配按钮收进「⋯」菜单，仅保留进度条与播放主操作 |
| 工程基线 | 9.5 | 9.5 | 379 项测试、typecheck/lint/原生编译通过 |

**综合：9.5 / 10**。剩余扣分：后台匹配依赖进程存活（系统强行停掉应用后不会自动续跑）；翻唱识别基于标题标记，标题完全不写「翻唱」的纯换声翻唱仍可能靠时长+简介命中，需用户手动换源；匹配并发仍保持串行以规避音源风控，超大歌单全量匹配仍需数分钟（但有通知进度可后台等待）。

## 15. v0.79.0 发现页字标、长列表流畅度与封面回退链路

### 15.1 发现页品牌字标（取代大号「予音」）

- 新增 `src/design/components/BrandWordmark.tsx`：以 slogan「你喜欢音乐，我喜欢你～」为主体做错落排版字标——小字「你喜欢 / 我喜欢」与大字「音乐 / 你」形成字重与字号对比，「音乐」下方配细波浪线，尾随一枚空心心形。
- 上叠一行极简时段问候（早上好 / 中午好 / 下午好 / 晚上好 / 夜深了）+ 6~7 字心情短句，按时段纯函数 `greetingForHour` 生成，60 秒检查一次且仅在跨时段时 setState；保留大面积留白，不堆砌装饰。
- 发现页 `MusicScreen` 移除 30px 粗体「予音」标题，Logo 34px 保持不变，搜索按钮沿字标顶部对齐。启动页 / 侧栏 / 关于页仍用规范品牌名「予音」。

### 15.2 300 首歌单滑动卡顿根因与优化

| 根因 | 修复 |
|---|---|
| `renderItem` 每行 `list.findIndex` 扫全表（300 行 × 可见单元格） | `indexById` Map `useMemo` O(1) 取序号 |
| `extraData` 绑定 `progress?.done`，后台每匹配完一首就令整个列表全量重渲染 | 移除进度字段，只保留 `currentTrack?.id \| filter` |
| `summary` / `groupTracksByMatch` / `buildPlaylistSections` 每次渲染重算 | 全部按 `list` / `filter` 做 `useMemo` |
| `TrackRow` 与 `Cover` 无 memo，行回调每次新建 | 两者 `React.memo`；行回调按曲目引用缓存，滚动与进度更新期间引用稳定 |
| VirtualizedList 默认预渲染窗口过大（windowSize=21） | 歌单 / 曲库 / 合集 / 搜索列表统一 `initialNumToRender=10`、`maxToRenderPerBatch=10`、`windowSize=7`、`updateCellsBatchingPeriod=50`、`removeClippedSubviews` |
| 装饰占位样式每行重建 6 个对象与 `withAlpha` 计算 | `Cover` 用 `useMemo` 缓存占位样式；失效图片 5 分钟 TTL 缓存，避免死链反复解码 |
| 全局背景 300+ 矢量节点随任意父组件状态重算 | `AmbientBackdrop` 用 `React.memo` 隔离 |

### 15.3 封面回退链路（用回导入平台原始封面）

- 根因：`applyPendingResolution` 用 `...resolved` 展开，B 站等 UGC 音源搜索结果无封面时会把导入时 `song.cover` 抹成 `undefined`，于是首字占位。
- `Track` 新增 `originCoverUri`（导入时保存，永不覆盖）；`Playlist` 新增 `artworkUri`（保存分享歌单自带封面）；`validation.ts` 同步持久化校验。
- `applyPendingResolution` / `PluginProvider.resolveTrack` / `LibraryProvider.applyTrackUpdate` 三层保护：音源封面优先，缺失时回退导入封面；`Cover` 新增 `fallbackUri` 双候选加载。
- 新增 `resolvePlaylistCover`（WeakMap 按歌单引用缓存），音乐页 / 我的页 / 歌单页封面统一按「歌单自带封面 > 曲目当前封面 > 曲目导入原始封面 > 首字」展示；`LibraryProvider.applyTrackUpdate` 只重建包含该曲目的歌单，避免其它歌单封面缓存失效。

### 15.4 回归测试

新增 `__tests__/v079Polish.test.ts`（9 项）：时段问候 24 小时边界、字标样式契约、封面保留与优先级、持久化字段、导入链路、长列表窗口化与 memo 契约。测试总数 379 → 388 项全绿。

### 15.5 自评（满分 10）

| 维度 | v0.78 | v0.79 | 说明 |
|---|---|---|---|
| 视觉设计 | 9.2 | 9.7 | slogan 字标 + 时段问候取代大字标题，克制留白、不杂乱 |
| 长列表流畅度 | 8.0 | 9.6 | 消除 O(N) 查找与进度触发的全表重渲染，窗口化 + 单元格 memo |
| 封面完整度 | 7.5 | 9.5 | 导入平台原始封面全程保留，音源无封面时自动回退 |
| 交互响应 | 9.0 | 9.5 | 背景 memo 化、仅重建受影响歌单、失效图 5 分钟 TTL |
| 工程基线 | 9.5 | 9.6 | 388 项测试、typecheck/lint/原生双包编译通过 |

**综合：9.6 / 10**。剩余扣分：`removeClippedSubviews` 在极少数定制 ROM 上可能出现滚动瞬间空白单元格；导入平台若本身未返回封面或封面带强防盗链，仍会回退到首字占位；首字占位本身视觉较朴素，后续可考虑按歌名字母/主题色生成渐变纹理。

## 16. v0.80.0 横屏专属背景插画与 5 档设备自适应

### 16.1 问题根因
横竖屏是两套独立 UI，但 `SceneBlock` 此前统一按竖版插画比例 `720/1260`（0.571）计算 `artWidth = min(width, height * ratio)`。横屏时插画被缩成屏幕中间一条窄竖带，两侧用顶边纯色填充，出现明显的竖条拼贴与上下错位。

### 16.2 以竖版为基准图生图重绘
以 12 张竖版插画（6 主题 × 明暗）逐一作为唯一参考图，用图生图重构为 **16:9（1600×900）原生横版构图**：横向延展山脊、松林、湖岸与雪坡，保留原水彩笔触、低饱和配色与远中近景空气透视，上方保留约 35% 天空留白供界面文字；不拉伸、不裁切、不叠加新元素。输出到 `src/assets/backdrop/landscape/`，统一渐进式 JPEG，总计约 2.6 MB。

### 16.3 5 档设备自适应
`BackdropArt.ts` 新增纯函数 `landscapeDeviceTier(width, height)` 与 `landscapeArtLayout(width, height)`：
- 按短边（dp）与宽高比分为 `phone-small` / `phone-medium` / `phone-large` / `tablet-small` / `tablet-large`；短边 ≤ 360 为小手机，≤ 410 为中手机，600~768 为小平板，> 768 为大平板。
- 布局以 16:9 原图 cover 铺满，按档位微调垂直焦点 `focusY`（0.22 / 0.28 / 0.34）：超宽手机少裁天空与山脊，只裁底部多余雪坡；近方平板左右对称裁切，中央木屋 / 主景完整保留。任何比例都无纯色边、无拉伸变形。
- `AmbientBackdrop.SceneBlock` 横屏分支选用 `BACKDROP_LANDSCAPE_ART` 与 `landscapeArtLayout`，竖屏分支保持原比例贴底逻辑；旋转屏幕时重置图片失败状态。

### 16.4 回归测试
新增 `__tests__/landscapeBackdrop.test.ts`（6 项）：12 张横版 JPEG 完整性、资源映射、横竖分支契约、5 档设备边界、9 种屏幕比例 cover 无越界、焦点策略。更新 `designPolish.test.js` 静态插画计数为 24（竖 12 + 横 12）。测试总数 388 → 394 项全绿。

### 16.5 自评
横屏背景从「竖版窄带 + 纯色边」升级为「原生横版构图 + 5 档自适应」，视觉一致性与设备覆盖完整；剩余边界：极窄折叠屏外屏（如 1:1）会裁掉左右约 22% 画面、主体仍居中，极端比例下侧边小景物可能不可见。

## 17. v0.81.0 网易云公开音源兜底与横屏导航栏瘦身

### 17.1 网易云公开音源（未匹配的第二道兜底）

用户发现部分歌在网易云网页端不登录点开就能播。v0.81 把这条「网页匿名可播」通道接进 App：

- 新增第三个内置 YSP 音源 `yuune.netease`（plugins/yuune-netease-source.js 同步进 builtinSources，对已有用户随内置音源同步自动启用）。
- **搜索**：music.163.com 公开搜索接口（`api/search/get/web`，带 Referer + `os=pc` Cookie，无需登录）；对 405 限流与 -462 风控如实抛错提示稍后再试，不静默吞掉。
- **播放**：`song/media/outer/url?id={id}.mp3` 公开外链——与网页播放器匿名播放完全同源；解析时用 1KB Range 预检跟随 302 后的最终响应，确认 Content-Type 是音频才放行，**会员 / 无版权的歌明确报错**（网页端同样播不了），不再让播放器黑屏。
- **歌词**：公开歌词接口，补齐网易云曲库歌词。
- 定位：与 B站（UGC 翻唱/搬运）、酷我（正式发行）并行参与自动匹配、一键匹配与手动换源；网页上能匿名播的歌，匹配失败后重新匹配即可命中兜底。
- 合规边界：酷狗网页版绝大多数歌曲需要登录才能播，本音源**不绕过登录、不破解加密**（测试断言禁止 weapi/encrypt/md5 类调用），只聚合公开可匿名播放的内容。

### 17.2 横屏导航栏瘦身与透明化

- 宽度 236/208/176 → **148/136/124**（按 1080/840 断点），内容区与背景插画拿到更多横向空间。
- 纯色 `colors.surface` 底 + 分隔线 → **完全透明**：背景插画贯穿整屏，导航栏不再是「一块纯色竖条」。
- 品牌 Logo 40→34、行高 50→44、图标 20→18、字号同步收紧，密度与桌面级侧栏看齐。

### 17.3 回归测试

新增 `__tests__/v081NeteaseSidebar.test.ts`（11 项）：音源注册与能力声明、outer 直链与 Range 预检契约、会员报错文案、合规断言（禁止加密接口）、builtinSources 与 plugins/*.js 逐字节一致、侧边栏宽度/透明/密度契约。测试总数 394 → 405 项全绿。

### 17.4 自评

网易云兜底把「网页能播的歌 App 里也能播」补齐成闭环；已知边界：会员歌曲与无版权歌曲依旧无法播放（网页同样受限），酷狗等需要登录的平台不覆盖。侧边栏透明后在深色主题下与插画融合良好，极端窄屏（<840dp）仍保留文字标签。

## 18. v0.82.0 网易云兜底改为仅手动触发

### 18.1 背景

用户反馈：网易云公开接口有频率风控（405 限流 / -462），v0.81 把 `yuune.netease` 挂进了自动搜索、批量匹配、自动换源候选和自动取词——批量匹配几百首歌时会自动连续请求网易云，触发风控后整条兜底通道反而不可用。

### 18.2 方案：manualOnly 手动兜底音源

- 内置音源元数据新增 `manualOnly` 标记：B站 / 酷我 `false`，网易云 `true`；`InstalledPlugin` 同步该字段，旧装用户随内置音源同步自动升级。
- **自动流程全面排除**：`searchPlugins` 默认只搜自动音源（自动匹配、批量匹配、本地歌匹配、搜索页、播放失败自动换源全部不再打到网易云）；自动取词也跳过手动音源（仅网易云音源自己出的歌可直接取词）。
- **手动触发入口**：重新匹配 / 同歌换源面板新增「网易云公开音源 · 手动兜底」按钮，由用户显式点击，每次点击至多一轮搜索请求，不自动重试、不连续调用；关键词可改后重搜。
- 播放失败自动恢复流程（PlayerProvider）不出现任何手动兜底调用（测试断言）。

### 18.3 回归测试

新增 `__tests__/v082ManualFallback.test.ts`（15 项）：元数据契约、同步与持久化保留 manualOnly、自动流程排除、manualOnly 模式单向入口、取词跳过、面板入口文案、自动恢复不得调用。测试总数 405 → 420 项全绿。

### 18.4 自评

把「能不能自动兜底」换成「用户说了算」，风控压力从每首歌必打一次降到用户主动点一次；代价是匹配失败的歌需要用户手动点一下兜底按钮，换来通道长期可用。已知边界：会员 / 无版权歌曲仍无法播放，接口偶发限流时按钮如实报错稍后再试。

## 19. v0.83.0 解析失败透传音源真实报错

### 19.1 背景

用户反馈：网易云手动兜底搜到「愿君如星如月」（季彦霖）后点播放，只看到「未解析到可播放地址」，无法分辨是不是要登录 / VIP。实测该歌 `fee=1`（网易云 VIP 标记），网页匿名同样播不了；音源本会抛出「这首歌需要网易云会员或暂无版权（网页端也无法匿名播放）」，但该报错不匹配风控正则，运行时把它当「该音质档位不支持」，连续重试全部 6 个档位（每档都重新发一次预检请求，对同一首 VIP 歌重复请求放大风控），最后把真实原因吞成泛化文案。

### 19.2 修复

- 新增 `YSP_FATAL_ERROR_RE` 确定性业务失败判定（会员 / 版权 / 下架 / 不存在 / 缺少 id 等）：resolve 抛出此类报错时立即停止档位循环，把原始报错透传给用户，同时不再对同一首歌重复发请求。
- 兜底透传：全部档位报同一个错（排除运行时自身的结构化失败描述）时，如实透传该报错；多因混合失败仍归入「未解析到可播放地址」。
- 风控报错优先透传的原有契约不回退。

### 19.3 回归测试

新增 `__tests__/v083ResolveErrorPassthrough.test.ts`（7 项）：fatal 判定正则命中会员/版权/下架且不误伤风控/限流/网络类、fatal 立即 break 不继续档位循环、全档位同错透传、泛化文案保留、风控优先级不变。测试总数 420 → 427 项全绿。

### 19.4 自评

修复后用户能直接看到「这首歌需要网易云会员或暂无版权」，与网页端行为一致、可自行判断；请求量从每首失败歌最多 6 次预检降到 1 次。已知边界：沙箱 / 部分 IP 会吃到网易云 -462 风控验证页，此时报「网易云触发风控验证 (-462)，请稍后再试」，属预期降级。

## 20. v0.84.0 搜索噪音过滤红线 + 换源候选翻页

### 20.1 背景

用户反馈：换源搜「读心」时，B站结果被喜马拉雅有声书分集（「读心：七喜临门旺农家 121集 面目全非!」等）淹没——这类标题与短查询前缀相似度高、全部通过评分闸占满候选；且换源面板只搜第 1 页、没有翻页，用户无法判断精准命中是否被挤掉。

### 20.2 方案：公共红线过滤器 + 全路径同步 + 翻页

- 新增 `src/core/search/relevanceFilter.ts`（显式规则纯函数）：有声内容来源词（喜马拉雅 / 有声书 / 广播剧 / 播客 / 听书 / 评书 / 小说 / 电台 / 懒人畅听 / 蜻蜓fm / 演播）命中即滤；分集编号（「121集」「第47话」「第12章」，不要求「第」字）命中即滤；超长音频（>30 分钟）且带「共X集 / 结尾(X)」编号过滤，组曲 / 串烧 / 演唱会实录不误杀。
- **四条匹配路径统一应用**（红线，与音源无关）：换源候选与手动兜底（pickSourceCandidates）、本地歌自动匹配（pickBestLocalMatch）、待匹配曲目自动匹配（pickBest）。
- B站音源源头同步：新增 audioBook 来源词与 episodeNo 分集编号过滤（单曲/实体模式强制，合集模式豁免，标题/tag 自带强音乐体裁词时豁免，避免误杀「小说改编主题曲」）。
- 展示更完全：换源候选上限 12 → 30；换源面板新增「加载更多结果」翻页，普通换源与手动兜底都按页累积并按曲目 id 去重。

### 20.3 回归测试

新增 `__tests__/v084NoiseFilter.test.ts`（13 项）：用户实测案例判定、来源词黑名单、分集编号正则、正常歌曲与串烧不误杀、批量过滤、四条路径应用断言、B站源头过滤与合集豁免、builtinSources 逐字节一致、翻页契约。同步修订 v082 / linkImport 两处旧签名断言。测试总数 427 → 440 项全绿。

### 20.4 自评

噪音在候选入口即被剔除，精准命中不再被有声书挤出列表；翻页补齐「结果不全」的盲区。已知边界：公共黑名单可能漏掉无来源词、无集数编号的冷门干扰项（仍有评分闸与用户选择兜底），「小说 / 电台」等词存在极低概率误杀（如歌名含「小说」字样的罕见情况），后续可按用户反馈词表调优。

## 21. v0.85.0 时长红线（内置匹配规则，全音源同步）

### 21.1 背景

用户提出：导入歌曲的时长是硬匹配项，3 分钟的歌遇到 1 / 2 / 4 / 6 分钟的候选明显不是同一首；翻唱版本时长通常不变，应保留时长接近的翻唱，明显短的片段算干扰项排除；规则应对所有音源生效，相当于内置 skill。

现状缺口：`pendingMatch` 只用固定 15s 排除；`linkImport` 的 `durationSimilarity` 只影响评分（超差记 0 但总分仍可能过 review 门槛）；`enrichment.pickBestLocalMatch` 时长仅占 12% 权重；`searchAll.pickSourceCandidates` 完全没有时长硬闸，还有「一个都不沾边就塞前 8 条」的兜底会把超差项放回候选。

### 21.2 方案：统一时长红线（公共纯函数）

`src/core/search/relevanceFilter.ts` 扩展为「匹配红线（噪音 + 时长）」模块，新增：

- `durationToleranceMs(ref) = min(max(15s, ref × 6%), ref × 20%, 45s)`
  - 3 分钟歌 → ±15s；1/2/4/6 分钟全部排除，±15s 内翻唱保留；
  - 短歌（<60s）由 20% 相对上限收紧，短一截的片段必排除；
  - 长歌按 6% 放宽但封顶 45s，避免超长音频误差无限放大。
- `isDurationCompatible(ref, candidate)`：任一方时长缺失（<=0 / NaN）时放行，避免元数据不全的音源被误杀，降级给评分中性处理。

**四条路径统一应用（与音源无关，B站 / 酷我 / 网易云一视同仁）**：
1. `pickSourceCandidates`（换源 / 重新匹配 / 网易云手动兜底）：噪音 + 时长双滤；有参考时长却全部超差时返回空，不再塞前 8 条兜底；仅参考时长缺失才退回原始结果。
2. `pendingMatch.withinDuration`：固定 15s 替换为统一红线。
3. `pickBestLocalMatch`（本地曲库自动匹配）：新增时长硬闸门（原来仅 12% 权重会被标题分带过）。
4. `matchSharedSong`（链接导入公共评分）：超差候选直接不入评分、不返回，status 为 `none` 而非 `review`。

**音源层分工**：插件继续守自身合法音乐时长区间（如 B站 45~900s）；公共红线守「相对导入歌曲」的一致性。不往搜索关键词里拼时长，避免污染检索词导致漏搜。

### 21.3 回归测试

新增 `__tests__/v085DurationRedline.test.ts`（12 项）：容差公式边界、用户实测 3 分钟 vs 1/2/4/6 分钟、翻唱保留 / 片段排除、缺失时长降级、三音源分组统一过滤、无兜底塞超差项、四路径源码与行为断言、噪音与时长叠加。同步修订 `linkImport.test.ts` 旧断言（时长差异大从 `review` 改为 `none`）。测试总数 440 → 452 项全绿。

### 21.4 自评

时长红线把「明显不是同一首」的结果在候选入口就拦掉，翻唱与同一版本不受影响；代价是极少数带大段前奏/口播的 B站 UGC 版本（时长差 >15s）会被排除，用户仍可通过修改关键词重新手动换源。已知边界：导入曲目与候选有一方缺少时长元数据时不硬判死，此时退回评分判定。

## 22. v0.86.0 时长红线收紧至 ±5 秒 + 匹配规则归拢为规则中心

### 22.1 背景

用户反馈两点：
1. 上一版时长容差过大（±15s 起、封顶 45s）：正常翻唱与原唱差异只有几秒，十几秒已是大误差；现场版等大差异不应靠放宽红线覆盖。
2. 匹配判定规则散落五处（`search/relevanceFilter`、`searchAll`、`linkImport`、`enrichment`、`pendingMatch`），各自写阈值与权重，且存在「毫秒当秒」传给噪音超长音频判定的单位错位；要求规范化、标准化、统一归拢。

### 22.2 方案：单一规则中心 src/core/matching

- `rules.ts`：全部匹配规则唯一事实来源（规则集版本 `MATCH_RULES_VERSION = '1.1.0'`），分五类——时长红线、噪音红线、候选门槛、评分权重、版本标签；禁止业务文件再写魔法数字。
- `gate.ts`：把规则实现为确定性纯函数——`durationToleranceMs` / `isDurationCompatible` / `durationSimilarity` / `isNoiseCandidate` / `isMatchEligible`（噪音 + 时长组合闸门）/ `analyzeVersionTags`。
- `index.ts`：统一出口，业务代码只从 `../matching` 引入。
- 删除 `src/core/search/relevanceFilter.ts`；`linkImport.ts` 保留 `durationSimilarity` / `analyzeVersionTags` 兼容重导出。

**时长红线收紧**：任意歌曲、任意音源统一 **±5 秒**（`DURATION_TOLERANCE_MS = 5000`）；评分 2 秒内满分、2~5 秒线性降至 0.4、>5 秒记 0；缺时长记 0.4 不硬判死。现场版等大误差不享受宽限——由版本标签降权，时长超差仍排除，需要时手动改关键词换源。

**四路径统一调用 `isMatchEligible`**：换源 / 手动兜底（`pickSourceCandidates`）、待匹配自动匹配（`pendingMatch`）、本地曲库匹配（`pickBestLocalMatch`）、分享链接评分（`matchSharedSong`）；同时修正噪音判定里毫秒当秒的单位错位（统一传 `duration / 1000`）。

**规则手册**：新增仓库根目录 `MATCHING_RULES.md`，列出全部规则表、执行顺序、变更流程（改规则必须同步 rules.ts 版本号 + 手册 + v086 契约测试）。

### 22.3 回归测试

新增 `__tests__/v086MatchingRulesCentral.test.ts`（12 项）：规则中心结构与单一来源、常量值与手册同步、业务文件无残留魔法数字、旧模块已删除、旧导出兼容、统一闸门行为、Live 大误差不破红线。同步修订 v084（导入路径与断言）、v085（容差改 ±5 秒、断言改 `isMatchEligible`）、linkImport（时长相似度档位）三处旧断言。测试总数 452 → 461 项全绿。

### 22.4 自评

规则从「五处散落」收拢为「一处定义、一处实现、四条路径统一调用」，后续调规则只改 `rules.ts` 一个文件并同步手册；时长从 ±15~45s 收紧为 ±5s，错配与片段拦截率显著提升。已知边界：带片头口播的 B站 UGC 版本若时长差 >5s 会被排除；任一方缺时长时仍放行（避免元数据不全误杀）。

## 23. v0.87.0 匹配引擎改为「硬闸门 + 证据票」

### 23.1 背景

230 首酷狗歌单复核（v0.86.0 规则）暴露 47 条问题命中：名义命中 93.9%，干净命中只有 73.9%。三条结构性缺陷：

1. 加权和 `0.45×标题 + 0.25×歌手 + 0.30×时长` 允许「时长补歌手」：歌手对不上给 0.4 中性分，`0.45×1 + 0.25×0.4 + 0.30×1 = 0.85` 照样过线（21 条酷我错配的主因）；
2. 曲库与 UGC 证据语义混用：酷我 `artist` 是官方歌手（可信），B 站 `artist` 是 UP 主名（不可信），同一套 `artistSimilarity` 同一个 0.4；
3. 版本标签只看清洗后的 `title`，B 站 `rawTitle` 里的「翻唱 / 伴奏 / 鼓谱」被洗掉永远检测不到（17 + 3 条）；另有三套阈值（0.45 / 0.58 / 0.82）散在三处。

### 23.2 方案

规则集升级为 `MATCH_RULES_VERSION = '1.2.0'`，判定与排序分离：

- **四道硬闸门 + 四张证据票**（`gate.ts` 的 `evaluateCandidate(query, candidate)`，全部路径统一调用）：
  - G0 体裁（噪音红线，原样）；
  - G1 身份：`title.ts` 新增 `titleCoreVariants` / `titleIdentity` —— 去括号、去平台装饰词（`CORE_TITLE_DECORATIONS`）、按分隔符拆段、去歌手名后取「核心歌名」，完全相等才算强证据；单字歌名只认完全相等（修《环》，不再误杀「环游记」）；
  - G2 歌手：按音源类型分派（`SOURCE_KIND_BY_PLUGIN`：`yuune.kuwo`/`yuune.netease` = catalog，`yuune.bilibili` = ugc，未登记按 ugc）；catalog 只认候选 `artist` 字段，多歌手按 `ARTIST_SPLIT_PATTERN` 拆 token 任一命中，不符即硬失败；占位词（群星 / V.A. / 未知）不判死；ugc 从 `artist + extra + rawTitle` 取证，取不到 = 无票、降级 review（不再用「歌名+时长凑巧一致」的替代证据放行）；查询方是 UGC 曲目时 `artistTrusted=false`，不作歌手要求；
  - G3 形态：版本标签扫描 `title + sourceTitle`（rawTitle），强标记含新增的谱类（鼓谱 / 吉他谱 / 总谱 / 贝斯谱 / 乐队谱 / gtp谱 / 五线谱 / 谱例）、器材类（音箱 / 耳返 / 声卡 / 卡座 / 开箱）、器乐翻奏（翻弹 / 翻奏 / 箫 / 古琴 / 琵琶 / 葫芦丝 / 清唱 / 教唱）；查询自带同类标记时豁免。命中强标记 → `derivative=true`，禁 auto、降 review；
  - G4 时长：auto 仍 ±5 秒；5~45 秒（`NEAR_MISS_TOLERANCE_MS`）且歌名强相等、歌手成立 → `nearMiss`，进 review 候选由用户点选；>45 秒硬失败。
- **证据票**：标题 1 + 歌手 1 + 时长（≤2 秒）1 + 干净 1，`MATCH_VOTES.autoMin = 3`；auto = 无硬失败 + 标题强相等 + 歌手成立 + 时长在 ±5 秒内 + 非衍生态 + 至少 3 票。数值分（`SHARED_SCORE_WEIGHTS` / `LOCAL_SCORE_WEIGHTS`）只用于同 verdict 内排序，删除 `AUTO_MATCH_SCORE` / `AUTO_MATCH_TITLE_SIM` / `LOCAL_MATCH_MIN_SCORE` 三套阈值。
- **结果三态** `auto / review / reject`：待匹配 `pickBest` 只收 auto；分享链接 `matchSharedSong` auto 才自动导入、review 留给人工确认；本地曲库 `pickBestLocalMatch` 只用 auto；换源候选 `pickSourceCandidates` 收 auto + review（含 near-miss 置后）。
- **数据契约**：`Track` 新增 `sourceTitle`（原始标题）与 `sourceKind`，由 `mapYuuneTrack` 统一填充，不再依赖插件把 `rawTitle` 塞进 `raw`；`evaluateCandidate` 同时把 `sourceTitle` 并入 UGC 取证文本。

### 23.3 文件改动

- 新增 `src/core/matching/title.ts`（归一化 / 核心歌名 / 相似度 / 歌手 token），`matching/index.ts` 统一导出；
- 重写 `rules.ts`（1.2.0）与 `gate.ts`（`evaluateCandidate` / `hasArtistEvidence` / `sourceKindOf` / `verdictRank`）；`analyzeVersionTags` 支持传多段文本；
- `linkImport.ts` 评分段改为调用 `evaluateCandidate`，保留 `normalizeForMatch` / `titleSimilarity` / `artistSimilarity` 兼容导出；
- `pendingMatch.ts`、`searchAll.ts`、`enrichment.ts` 三路径切到 `evaluateCandidate`；
- `types.ts` 加字段，`yuuneRuntime.ts` 的 `mapYuuneTrack` 填 `sourceTitle` / `sourceKind`；
- `MATCHING_RULES.md` 升 1.2.0（新增判定结构、音源类型、证据票、near-miss 说明）。

### 23.4 回归测试

新增 `__tests__/v087Engine.test.ts`（20 项，覆盖复核里的真实样本：丑八怪、哑巴、钗头凤、动态鼓谱、环、花粥/马雨阳、306s→298s 等）。同步修订 `v086`（规则版本 1.2.0、新常量与结构断言）、`v084` / `v085`（统一判定入口断言、翻唱不得覆盖原唱）、`linkImport`（韩文歌补证据票，无证据不再 auto）。测试总数 461 → 482 项全绿。

### 23.5 实测（同一 230 首酷狗歌单）

| 指标 | v0.86.0 | v0.87.0 |
|---|---|---|
| 自动命中 | 216 / 230 = 93.9% | 196 / 230 = 85.2% |
| 干净命中 | 170 / 230 = 73.9% | 191 / 230 = 83.0% |
| 错歌手 / 错歌 | 47 = 20.4% | 5 = 2.2% |
| 干净 / 命中 | 78.6% | 97.4% |

明细见 `/workspace/yuune-v0.87-engine-verify.md` 与 `.csv`。残留 5 条全为 B 站无标注翻唱/恶搞（歌手名只出现在简介、标题为「【其他歌手】歌名」）；另有 2 条旧干净命中按设计降级 review（3 秒差标题弱相似、8 秒差 near-miss）。观察：单会话连续 700+ 次 B 站搜索会触发软限流（返回 200 + 空列表），换会话恢复。

## 24. v0.88.0 舞台歌词精细化：自适应对比度、统一字号与安全窗口

### 24.1 背景

竖屏圆盘舞台在浅粉封面下非当前行歌词（`#C88D9C`）与背景对比度仅 2.05:1，几乎不可见；四套舞台写死不同字号基准，沉浸模式按高度反推至 72dp 导致「一行四五个字」；圆盘舞台 0.26w + 0.06w 内边距叠加 0.618 倾斜投影，实际只占屏宽 42%，左右大块留白且长句折成 3 行；沉浸歌词 `overflow:'visible'` 且未扣顶栏与播控高度，上下穿模重叠。

### 24.2 方案

- 新增 `src/features/player/lyricTone.ts`：按舞台真实背景色（封面主色与舞台基调混合）做对比度校正，当前行 ≥ 4.5:1、非当前行（含透明度）≥ 3.0:1；自动与手动选色都校正，优先保留原色相，并选择相对背景对比度更高的纯白/纯黑极端（数学保证任意背景可达标）；非当前行透明度下限 0.68，层次由字号梯度与字重承担。
- 重写 `src/features/player/lyricLayout.ts`：统一字号基准 26dp（紧凑 23dp），沉浸受控提升 12% 至 29dp、上限 38dp；`fitLyricLineFont` 单行优先（下限 58%），`computeStageLyricMetrics` 按高度约束总高度，`computePortraitLyricViewport` 扣除顶栏、歌名、播控高度；圆盘倾斜目标投影占比 `KINETIC_PROJECT_RATIO = 0.96`。
- `PlayerStageThemes.tsx`：新增 `useCoverDominantColor` 与 `useStageLyricTone` 共享取色；四个 `*Lyrics` 组件统一字号与 `lyricTone`；圆盘收小至 0.68w、歌词左缘 0.231w 避开圆盘，沉浸时全宽；所有歌词视口 `overflow:'hidden'`。
- `PlayerLandscape.tsx`：沉浸歌词上下 padding 改为覆盖层实际高度，接入统一 `lyricTone` 与视口高度，`lyricsWrap` 裁剪。

### 24.3 回归测试

新增 `v088LyricTone.test.ts`（8 种封面背景对比度）与 `v088StageLayout.test.tsx`（四舞台字号一致、沉浸受控、圆盘单行、手动白色校正、视口裁剪），更新 `lyricLayout.test.ts`。测试总数 482 → 498 项全绿，tsc 与 ESLint 均干净。详细诊断与 360×800 量化对照见 `/workspace/yuune-v0.88-lyric-refinement.md`。

## 25. v0.89.0 歌词窗口自适应填满与沉浸控件自动隐藏

### 25.1 背景

v0.88.0 实机复核发现两处残留问题：① 竖屏普通/沉浸模式的可见行数写死（普通 5 行、沉浸 7 行，玻璃舞台固定 5 行），歌词窗口总高约 220dp，而视口有 490dp+，居中后上下各空一大块；② 竖屏沉浸模式顶栏与播控常驻占位，歌词被夹在中间不能铺满全屏（横屏已有「3.5 秒自动隐藏 + 点击唤出」，竖屏缺失）。

### 25.2 方案

- **行数自适应**：`computeStageLyricMetrics` 改为字号保持统一基准不压缩，可见行数从 3 起按奇数递增、直到窗口高度填满视口（上限 21 行）；极矮视口才逐步压字号保证 3 行放得下。`computeLyricWindowHeight` 对远处行应用与渲染一致的 `LYRIC_MIN_FONT` 托底，避免行数多时低估真实高度。
- **实测容器高度**：四套舞台歌词容器加 `onLayout` 实测（`useMeasuredLyricHeight`），控件显隐、头部有无等任何布局变化都自动重排行数，绝不溢出；未测量前用视口估算兜底。
- **沉浸控件自动隐藏**：`PlayerStageView` 注入 `useImmersiveChrome`（与横屏共用 `IMMERSIVE_CHROME_HIDE_MS = 3500`），播放中 3.5 秒隐藏顶栏/歌名/播控，点击歌词区空白处唤出（`ImmersiveTapLayer` 位于歌词层之下，歌词行点击 seek 不受影响），暂停时保持可见，退出沉浸自动恢复。隐藏时 `computePortraitLyricViewport` 新增 `chromeHidden`：只留安全区 + 14dp 呼吸距，歌词铺满全屏。
- `computeImmersiveLyrics` 呼吸区从可用高度中预留，保证窗口 + 呼吸区 ≤ 视口。

### 25.3 文件改动

- `lyricLayout.ts`：`LYRIC_MAX_WINDOW_LINES`、`IMMERSIVE_CHROME_HIDE_MS`、自适应行数、`chromeHidden` 视口、托底窗口估算。
- `PlayerStageThemes.tsx`：`useImmersiveChrome` / `useMeasuredLyricHeight` / `ImmersiveTapLayer`；四套舞台按 `chromeVisible` 条件渲染顶栏/歌名/播控；删除玻璃舞台固定 5 行与圆盘沉浸行数/字号覆盖。
- `playerTypes.ts`：`immersiveChromeVisible` / `onToggleImmersiveChrome` 可选字段。

### 25.4 回归测试

新增 `v089ImmersiveChrome.test.tsx`（自动隐藏、点击唤出、唤出后再隐藏、暂停不隐藏、退出恢复），更新 `lyricLayout.test.ts`（自适应行数、托底估算、`chromeHidden` 视口）。测试总数 498 → 504 项全绿，tsc 与 ESLint 均干净。

### 25.5 量化（360×800）

| 状态 | 视口高 | 字号 | 行数 | 窗口高 | 上下留白 |
|---|---|---|---|---|---|
| 普通（控件显示） | 492 | 26 | 5 → **11** | 220 → **445** | ~135 → **24** |
| 沉浸（控件显示） | 560 | 29 | 7 → **13** | ~250 → **543** | ~120 → **8** |
| 沉浸（控件隐藏） | 732 | 29 | — → **17** | — → **697** | **18**（全屏铺满） |

## 26. v0.90.0 全方位评测修复：安全底座、结构拆分与体验一致性

### 26.1 背景与范围

基于 v0.89.0 全方位评测（综合 7.6/10）的 P0/P1/P2 清单逐项收口。用户明确划定产品边界：**不做账号、不做云同步、不做备份/导入/导出，只做本地**，因此评测中的 P1-6 与 P2-6 关闭，不实现任何备份能力。

### 26.2 安全底座（P0）

- **P0-1 独立 release 签名**：新增 `android/keystore.properties` 与 `android/app/yuune-release.keystore`（均 gitignore），`signingConfigs.release` 显式读取；缺失配置文件时回退 debug 签名并打印警告，保证 CI 无密钥环境仍可构建。
  - **关键兼容性决策**：最初生成的独立密钥与历史安装包证书指纹不一致，会导致覆盖安装失败（`INSTALL_FAILED_UPDATE_INCOMPATIBLE`）、应用内更新被签名闸门拦截、用户被迫卸载并清空全部本地数据——与「只做本地」的产品底线冲突。最终将历史私钥从 `debug.keystore` 迁移到独立 release keystore，并设置独立口令与别名 `yuune`，证书 SHA-256 保持 `FA:C6:17:45:...:3B:9C` 不变。既达成「独立密钥库 + 私有口令 + 不入库」，又守住老用户无感覆盖升级。
- **P0-2 更新包完整性校验**：`ReleaseInfo` 新增 `apkSha256` / `liteApkSha256`，`parseApkSha256` 从 Release 说明解析；`downloadUpdateApk` 新增 `expectedSha256`，下载完成后流式 SHA-256 校验，不匹配丢弃成品与半成品；`installUpdateApk` 安装前比对 APK 签名证书 SHA-256 与当前应用，不一致返回 `signatureMismatch`，界面给出明确提示。
- **P0-3 网络安全配置**：移除全局 `usesCleartextTraffic="true"`，新增 `network_security_config.xml`；第一方更新下载强制 HTTPS；base-config 为兼容第三方音源仍允许明文，风险边界明确收敛。

### 26.3 结构与体验修复

- **P1-2 拆分巨型舞台组件**：`PlayerStageThemes.tsx` 从 2758 行降到 1150 行，拆出 `stageHooks.tsx`（142 行）、`StageVisuals.tsx`（476 行）、`StageLyrics.tsx`（575 行）、`StageChrome.tsx`（522 行），保留兼容再导出。
- **P1-3 存储版本与写失败通知**：`STORAGE_SCHEMA_VERSION = 2`，新写入统一 `{ v, data }` 信封、兼容历史 v1 裸 JSON；`migrateStoredValue` 迁移注册表；`saveJSON` 返回 `boolean` 并触发 `onStorageWriteFailure`，`RootNavigator` 订阅后 10 秒节流提示。
- **P1-4 插件沙箱网络边界**：`MusicFreeSandbox.performHttp` 仅允许 `http(s)`，拦截云元数据地址（`metadata.google.internal` / `.aliyun-inc.com` / `100.100.100.200`）与链路本地 `169.254.*`；LAN/回环对自建音乐服务器仍放行，插件导入页明示风险。
- **P1-5 搜索失败分类**：`describeSourceFailure` 区分 `network / rateLimited / source`，`classifySearchOutcome` 区分「没结果」与「所有音源失败」，搜索页按类别给出可行动文案。
- **P2-1 错误边界随主题**：`ErrorBoundary` 增加 `mode` 必填属性与明暗双套配色，`ErrorBoundaryRoot` 读取 `useColorScheme`，深色模式不再突兀变白。
- **P2-2 BottomSheet 下拉关闭**：把手接入 `PanResponder`，下拉超过 72dp 或速度 0.6 即关闭，拖动时把手加粗。
- **P2-3 死 token 清理**：删除全仓未使用的 `typography`，`hitSize = 44` 在 `BackButton` 落地为 hitSlop。
- **P2-4 热路径样式缓存**：`StageLine` 用 `useMemo` 缓存 `textStyleMemo` 与 `rowStyleMemo`。
- **P2-5 导航栈按 Tab 隔离**：`NavigationProvider` 按 `music / search / me` 维护独立栈，连续重复路由去重，最大深度 12。
- **P2-7 R8**：`enableProguardInReleaseBuilds = true` 并补充 `proguard-rules.pro` keep 规则。
- **P2-8 无障碍契约**：`Cover` 装饰节点对 TalkBack 隐藏；AST 扫描补齐 10 处缺失标签的可点击元素（弹窗遮罩、歌词选择页搜索/清空/恢复/预览/确认等），新增 AST 契约测试锁定「121/121 可点击元素必有标签与 role」。

### 26.4 测试行为化（P1-1）

新增 `__tests__/v090BehavioralContracts.test.tsx`（7 项，TrackRow 灰显/徽标/禁用/点击回调、队列过滤、短链展开、BackButton 触控区与点击、Cover 无障碍隐藏）、`v090AccessibilityContract.test.js`（3 项 AST 契约）、`v090Navigation.test.tsx`（2 项）、`v090StorageAndSearch.test.ts`（9 项）；同步把 `linkImport.test.ts` 中 3 项源码文本断言替换为真实行为断言。测试总数 504 → **527 项全绿**，`tsc --noEmit` 与 `eslint .` 均干净。

### 26.5 自评

从「发布链条裸奔 + 巨型组件 + 文本断言」收口为「HTTPS/SHA-256/证书三重更新校验 + 舞台四模块分层 + 行为与无障碍契约」。签名兼容性的中途纠偏说明：安全改造必须先验证对存量用户升级路径的影响，不能只盯着单项评分而破坏「覆盖安装不丢本地数据」这一产品底线。

## 27. v0.91.0 安装包瘦身：纯减法，不加任何功能

### 27.1 背景与原则

用户定调「简约好用响应快」，明确不需要堆叠功能，并指出安装包偏大。本版本**只做减法**，在保证性能、兼容性、稳定运行三不破的前提下压缩体积。

### 27.2 两项减法

- **ABI 收敛到 arm64-v8a**：`defaultConfig` 新增 `ndk { abiFilters 'arm64-v8a' }`，同时把 `android/gradle.properties` 的 `reactNativeArchitectures` 从 `arm64-v8a,x86_64` 改为 `arm64-v8a`。
  - **关键排查**：RN 的 `NdkConfiguratorUtils.kt` 会把 `reactNativeArchitectures` 追加进 `defaultConfig.ndk.abiFilters`，仅改 build.gradle 会被覆盖，首次构建产物里仍带 14 MB x86_64 库；定位后同步改 `gradle.properties` 并清理 `build/generated/res/react` 过期图像资源才真正生效。历史发布从未包含 armeabi-v7a，因此全部真机用户不受影响；被去掉的仅是 x86_64 原生库（模拟器 / x86 设备场景），完整版直接减重约 14 MB。JS bundle 维持不压缩存储，启动读取性能不变。
- **图片全面转 WebP**（minSdk 26，全格式支持无兼容风险）：
  - 24 张舞台背景插画（竖版 720×1260 + 横版 1440×810）JPEG → WebP q75，先抽样双图局部放大肉眼对比确认星点、山形、花瓣细节无可见劣化后全量转换；
  - 6 张应用内品牌 Logo JPEG → WebP q85，`drawable-nodpi` 下 6 张原生品牌 Logo 同步；
  - 全部 res PNG（启动图标前景、单色图标、通知小图标、品牌徽标、剪影、6 色 mipmap 全密度）→ 无损 WebP，透明通道完整保留；
  - 引用点同步：`BackdropArt.ts` 24 处 require、`BrandLogo.tsx` 6 处 import；res 引用本就按资源名（无后缀）解析，无需改动 XML。
  - 图片总量 5.00 MB → 2.69 MB。

### 27.3 验证与测试同步

- 图片存在性与格式断言同步为 WebP（`RIFF....WEBP` 魔数校验）：`landscapeBackdrop.test.ts`、`designPolish.test.js`、`nativeBrandingAndPlayback.test.js`、`branding.test.tsx`。
- 全量回归：58 套件 / 527 项测试全绿，`eslint .` 与 `tsc --noEmit` 干净；`src/types/images.d.ts` 补 `*.webp` 模块声明。
- 构建产物 aapt2 校验 `versionCode 91` / `0.91.0`（lite 同步）、apksigner 校验证书指纹与历史一致（覆盖安装与签名闸门均通过）。

### 27.4 自评

体积优化的正确顺序是「先解剖、再动手」：APK 内 37.5 MB 中 14.1 MB 是无人需要的 x86_64 库、5.1 MB 是未压缩存储的位图，找到这两块后无需任何功能取舍。重编码 JPEG 试压仅能省 10%（不值得冒险），换 WebP 容器才拿到 46% 的无损收益——优化手段的收益差异远大于参数调优。

## 28. v0.92.0 主题容器透明度统一 + 设置箭头方向确定化（竖版 / 横版）

### 28.1 问题

1. 图标格与胶囊按钮（本地曲库入口、我的页收藏/最近播放/音源插件/设置/运行日志、歌单导入/新建、听歌回顾卡片、歌词选择卡片等）带不透明浅粉 / 近白底色，在插画背景上呈现为独立色块，与主题不融合；多个二级 / 三级页面（曲库、最近播放、歌单、插件、搜索、下载管理、来源合集、链接导入等）的卡片同样使用不透明 surface 洗底。
2. 设置页折叠箭头出现同态不同向：全部收起时部分分组箭头朝上、部分朝下。根因是箭头旋转依赖 `Animated.Value` 补间，快速切换分组时补间被打断后残留在中间 / 反向角度，与真实展开状态脱节。

### 28.2 修复

- **透明容器体系**：
  - `cardTint.inkSoft` 由不透明 `mixHex` 改为半透明 `withAlpha(ink, 0.12 / 0.22)`，一处 token 修复全部图标格与胶囊底色（我的页、发现页入口、导入/新建、歌词版本行、设置分组行）。
  - `cardTint` 新增 `washGlass`（半透明洗底，0.68 / 0.78），`wash` 保留实色用于对比度计算与同源校验；听歌回顾卡片、歌词选择卡片改用 `washGlass`。
  - `themeColors` 新增 `glass / glassAlt`（半透明页面容器 token，0.64 / 0.56 与 0.72 / 0.66），替换 12 个文件共 20 处页面级卡片、胶囊、分段控件背景；弹层 / 底部抽屉 / 开关滑块保持不透明 `surface`，保证正文可读性不受影响。
  - 横版侧栏选中 / 按压态同步改用 `glassAlt`；横版页面与竖版共用同一套 token，自动生效。
- **箭头方向确定化**：`SettingsGroup` 移除 `Animated` 补间，箭头旋转直接由 `expanded ? '180deg' : '0deg'` 推导——收起恒朝下、展开恒朝上，不再存在中间态残留；同时删除不再需要的动画状态与依赖。

### 28.3 新增测试（527 → 559）

- `__tests__/v092ThemeContainers.test.ts`（28 项）：7 主题 × 深浅 2 模式，验证 `inkSoft / washGlass / glass / glassAlt` 均为合法半透明值；把半透明容器合成到代表插画底色（亮 `#E6D6C8` / 暗 `#1E1A2B`）后，正文、次要文字、主题墨色对比度全部 ≥ 4.5:1——保证「透出背景」而不是「变灰看不清」。
- `__tests__/v092SettingsGroup.test.tsx`（4 项）：收起 0deg / 展开 180deg 渲染断言、状态切换方向跟随、点击触发 `onToggle`、图标容器使用 `inkSoft`。

### 28.4 自评

容器「半透明化」的正确姿势是先建立可计算的合成对比度测试再改色：只改 alpha 不做合成对比度校验，很容易在某个背景主题 + 深色模式组合下出现可读性回退；把「半透明 + 合成后 WCAG AA」写成 28 项跨主题用例后，后续任何容器色调整都有确定性护栏。

## 29. v0.93.0 全方位评定后的自纠自查与自我净化（零功能变化）

### 29.1 评定结论

从产品契合度、匹配准确性、听歌体验、UI/主题一致性、性能与包体、安全隐私、代码整洁度、结构可维护性、测试质量、发布交付与文档同步 11 个维度逐项打分（详见 `/workspace/yuune-v0.93-review.md`）：净化前综合 8.65 / 10，净化后 9.04 / 10。核心体验、纯本地原则与包体均已收敛，主要扣分点在代码纯洁度与 CI 发布链路，本轮全部处理。

### 29.2 修复内容

1. **CI 发布链路隐患（P1）**：`.github/workflows/android-build.yml` 原先监听 `tags: v*` 并自动发布 Release，但 CI 无正式密钥库（回退 debug 签名并打印「禁止分发」警告）、资产名与更新器精确契约 `yuune-v{version}-local.apk` / `-local-lite.apk` 不符、自动生成的 Release notes 缺少 `sha256(full)=` / `sha256(lite)=` 摘要行。移除 tag 自动发布与 `contents: write` 权限，保留质量门禁与构建产物上传；正式发布仍由持有 `keystore.properties` 的本地流程执行。
2. **排序规则唯一入口（P2）**：`gate.ts` 的 `compareEvaluations` 原先无人调用，`searchAll.ts` / `linkImport.ts` / `enrichment.ts` 各自内联了 verdict + score 排序。三处统一改为调用 `compareEvaluations`（参数类型收敛为 `Pick<CandidateEvaluation, 'verdict' | 'score'>`），`verdictRank` 降为文件内私有；`enrichment.ts` 按 `Array.sort` 降序约定以 `< 0` 判定更优，由既有回归测试守住方向。
3. **删除无引用导出（P2）**：`filterMatchEligible`、`artistSimilarity`、`scoreLocalCandidate`、`isLightBackground` 及 `verdictRank` 的导出身份，连带清理仅它们使用的 import（`ARTIST_NEUTRAL_SIM`、`hasArtistEvidence`、`relativeLuminance`）。

### 29.3 新增测试（559 → 563）

- `__tests__/v093SelfPurge.test.ts`（4 项）：`compareEvaluations` 降序语义、三条 verdict 排序路径统一入口、已清理死导出、CI 不自动发布且正式资产命名契约不变。

### 29.4 自评

本轮是纯减法净化：没有新增任何业务功能，只消除重复实现、死导出与错误发布路径。自查中曾把 `enrichment.ts` 的排序比较方向写反，被两项既有测试当场捕获，证明「先写规则中心、再让所有路径调用它」比「每处各自实现一份」更容易维护与验证。已知残余（匹配残差 2.2% 的 UGC 无标注翻唱、B站软限流识别、3 个 1400+ 行大文件、明文 HTTP 兼容取舍）均在评测报告中如实披露，不冒进改动；其中 B站软限流识别与三个大文件已在 v0.94.0 继续落实（见第 30 节）。

## 30. v0.94.0：残余项继续落实（软限流识别 + 结构净化）

### 30.1 背景

v0.93.0 评定报告第四章列出 5 项残余。逐项复核后：B站软限流被误报成「没有找到相关音乐」、三个 1400+ 行播放器文件属于可真实收敛的缺陷；匹配残差 2.2% 的 5 条为设计内 review 候选、明文 HTTP 为第三方音源兼容性受控取舍，均不冒进改动；交付目录历史 APK 遵循只读原则仅扫描不删除。

### 30.2 B站软限流与空结果区分（真实缺陷修复）

- `plugins/yuune-bilibili-source.js` 与由它同步生成的 `builtinSources.ts` 同步修改：`isRiskResponse` 增加拦截文案兜底（风控 / 请求被拦截 / 触发限流 / 访问过于频繁 / too many requests）；`fetchSearchPool` 在 HTTP 200 时检查业务码，非零码不再被当成 `result: []`，而是抛 `code: 'BIZ_ERROR'` 或风控错误，让上层归类为音源异常/限流。
- `searchSession.ts` 的 `describeSourceFailure` 与 `yuuneRuntime.ts` 的 `YSP_RISK_ERROR_RE` 补入「暂时繁忙 / 稍后再试 / 请求被拦截 / 触发限流」，与 B站 `riskError()` 文案对齐；此前该文案会被误判为 `source` 并在播放解析时继续换档位重试，放大风控。顺手修正 `yuuneRuntime.ts` 中错位的 `YSP_QUALITIES` 注释。

### 30.3 三个巨型文件拆分（零功能变化）

延续 v0.90 舞台拆分模式，只提取纯数据、纯函数与独立 hook，不改动任何业务行为与对外导出：

| 文件 | 拆分前 | 拆分后 | 外置模块 |
|---|---:|---:|---|
| `core/player/PlayerProvider.tsx` | 1539 | 1389 | `playerContext.ts`（Context / 类型 / hooks）、`playerUtils.ts`（风控正则与纯工具）、`playerSideEffects.ts`（听歌时长与睡眠定时两个副作用 hook） |
| `features/player/PlayerLandscape.tsx` | 1448 | 1018 | `landscapeStyles.ts`（样式表）、`landscapePalette.ts`（常量 + `buildLandscapePalette` 纯函数） |
| `features/player/PlayerStageThemes.tsx` | 1150 | 890 | `stageThemeStyles.ts`（样式表与共享色常量） |

合计 4137 → 3297 行（-840 行，-20.3%）。`PlayerProvider` 剩余的 1389 行为高耦合播放状态机与原生队列窗口同步，继续硬拆会引入状态错位风险，本轮不冒进。

### 30.4 测试（563 → 575）

- `__tests__/v094RiskAndEmptyResult.test.ts`（7 项）：用 Node `vm` 在隔离沙箱真实执行内置 B站音源源码，注入可控 HTTP 响应，验证「code 0 空结果 → 返回空数组」「非零业务码 → 抛业务异常」「负风控码 / 新风控文案 → 抛风控错误」以及宿主失败分类与源码同步契约。
- `__tests__/v094Structure.test.ts`（5 项）：锁定三大文件规模上限、拆分模块职责、对外 hooks 导出面不变、横屏四套色板纯函数输出合法、舞台字号字重规格仍在。
- 既有源码契约测试 `designPolish.test.js` / `nativeBrandingAndPlayback.test.js` 的读取范围同步扩展到外置模块，断言强度不变；63 套件 / 575 项全绿。

