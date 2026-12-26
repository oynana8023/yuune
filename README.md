<p align="center">
  <img src="docs/assets/hero-banner.png" alt="予音 Yuune · 你喜欢音乐，我喜欢你" width="100%" />
</p>

<p align="center">
  <a href="#下载"><img src="https://img.shields.io/badge/下载-v0.47.0-2563eb?style=for-the-badge&logo=android&logoColor=white" alt="下载" /></a>
  <a href="#特性"><img src="https://img.shields.io/badge/Android-12%20~%2016-0ea5e9?style=for-the-badge" alt="Android" /></a>
  <a href="#特性"><img src="https://img.shields.io/badge/歌词舞台-4%20套-a78bfa?style=for-the-badge" alt="歌词舞台" /></a>
  <a href="#特性"><img src="https://img.shields.io/badge/主题场景-6%20套-ec4899?style=for-the-badge" alt="主题场景" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/协议-AGPL--3.0-10b981?style=for-the-badge" alt="协议" /></a>
</p>

<p align="center">
  <a href="#下载">⬇ 下载 APP</a> · <a href="#音源插件">🔌 音源插件</a> · <a href="#特性">✨ 全部特性</a> · <a href="./DEVELOPMENT.md">📖 开发文档</a>
</p>

---

## 一眼心动

<p align="center">
  <img src="docs/assets/gallery.png" alt="予音 Yuune 真机实拍 · 四套歌词舞台与全部界面" width="100%" />
</p>

---

## 特性

### 声光舞台 · 把歌词唱出来

- **4 套独立舞台**：玻璃歌词卡、粉霞斜切、沉浸封面、极简纯享，可在「设置 → 播放页布局」自由切换（舞台 1 ~ 4）
- **实时频谱 / 呼吸声波**：当前行光晕上浮、彩色频谱条、底部波形，随播放律动，可在减弱动效时一键静止
- **5 项显示微调并持久化**：歌词颜色 / 歌词字号 / 歌名字号 / 背景朦胧 / 歌词延迟，各自独立调节并记住，支持「恢复默认显示设置」
- **封面取色主题**：按钮与高亮跟随当前封面颜色；封面 / 黑胶唱片一键切换；手势切歌与收放；竖屏 / 横屏两套完全独立布局（横屏适配手机 / 小平板 / 大平板）

### 六套全局主题场景 · 四季与天气都在背景里

| ❄️ 飘雪 | ☄️ 流星雨 | 🍁 枫叶 | 🌸 樱花 | ✨ 萤火 | 🌧️ 雨夜 |
|:---:|:---:|:---:|:---:|:---:|:---:|
| 远山落雪 | 夜空流萤 | 秋林赤枫 | 春风粉樱 | 林间微光 | 檐下雨丝 |

全局页面背景含**远景 / 中景 / 近景分层矢量场景 + 动态粒子**，深浅色各配一套配色，按设备性能分级自动降载（低端机关粒子、去重节点），并支持「减弱动效」与「关闭背景」。底栏配色与卡片装饰跟随主题联动。

### 听得久，也睡得安稳

- **原生睡眠定时**：由播放服务以 `Handler + AlarmManager` 计时，息屏持有唤醒锁；**到点直接停播、清空队列、移除通知并结束后台服务**，不再需要回到 App 才生效
- **末 30 秒渐弱**：入睡前温柔收尾；支持 10 / 15 / 30 / 60 分钟预设与 **1–600 分钟自定义**，并高亮当前生效档位
- **系统媒体通知栏**：采用 `MediaStyle` 媒体模板 + MediaSession，交由 vivo / 小米等国产 ROM 渲染，左侧为专辑封面、播放信息铺满整行，不再多出应用图标方块；支持锁屏控制、耳机 / 蓝牙媒体键
- **崩溃日志可查可传**：「我的 → 运行日志」等宽可滚动查看，**一键复制 / 一键清除**，不用再截图

### 曲库与播放核心

- 本地曲库：权限引导、MediaStore 扫描、搜索、排序、专辑 / 歌手聚合；扫描后自动清洗标签并从已启用音源补齐缺失封面、歌手、专辑与歌词，结果本地缓存
- 播放核心：Media3 / ExoPlayer 前台服务 + MediaSession，队列、循环 / 随机、音频焦点、播放地址自动刷新、续听进度恢复、播放进度实时刷新与真实收听时长统计
- 歌单与收藏、最近播放、听歌回顾（纯本地统计，无账号、不上传）
- 明暗双模式、桌面歌词（悬浮窗权限，可拖动）、搜索历史 + 跨页面保留搜索词与结果

---

## 自有音源体系 · YSP v1

予音拥有**自己的原生音源协议 YSP v1（Yuune Source Protocol）**，第一方音源随 App 内置、开箱即用，不依赖任何第三方插件规范。

| 层级 | 说明 |
|---|---|
| **内置第一方音源（YSP v1）** | 随 App 自动安装与升级，直接调用 `yuune.http` / `yuune.storage` / `yuune.crypto` 原生能力。当前内置「B站免费音源」v4.5.0：作品 IP 定向召回主题曲/片尾曲/插曲/OST、合集二级页按需加载分P、三源歌词融合、dash 直链 + Referer/UA 透传、WBI 签名搜索 + 自适应限速 |
| **声明式 JSON 清单** | 用 `{{keyword}}` / `{{id}}` 占位符对接 HTTP 接口，适合轻量自定义音源 |
| **MusicFree 兼容层** | 可选能力，用于导入社区第三方 `.js` 插件；隔离 WebView 沙箱运行，仅开放 HTTP 请求 |

音源统一收在「我的 → 音源插件」，仅两个入口：**本地导入 / 网络导入**。内置音源可随时开关并随 App 更新；全链路采用同一套曲目契约——搜索 → 播放解析（含请求头透传）→ 歌词 → 同歌换源，地址过期自动重解析，能力缺失自动隐藏。

### 引擎与稳定性

- **播放引擎**：点歌先乐观切换到所选曲目并停旧音频，只解析起始曲后立刻交原生播放；后续曲目由后台窗口（当前 + 后 3 首）按 750ms 初始延迟、500ms 间隔逐首预解析追加，既保证点歌 1~2 秒出声，也不会一次打爆解析接口
- **下标严格对齐**：原生队列只持有从起始曲开始的连续已解析窗口，状态回传带 `mediaId` 并在窗口内校准，切歌、跳转、移除、循环、随机都不会再显示成先前点的歌
- **音源防风控**：搜索走 WBI 签名接口 + buvid 指纹；全部 B站请求（指纹、密钥、搜索、分P、播放地址）串行调度并自适应限速；命中 412/429 时更换指纹短退避重试并整体放慢，不做长时间封禁；播放地址与 cid 缓存可跨重启复用
- **降级兜底**：风控/限额时直接提示并跳过「换源搜索 + 重试」链路，避免越失败越发请求；已缓存过的歌曲仍可秒播
- **可观测**：「我的 → 运行日志」记录播放请求/解析/原生错误/卡顿探测，逐首标注耗时与原因

---

## 下载

> 两版功能、架构完全一致，arm64 + x86_64 双架构，支持 Android 12 ~ 16，同一签名，**可直接覆盖安装**（不会丢数据）。
> 精简版压缩原生库体积更小；完整版原生库不压缩、安装后启动略快。

**最新版本：** [GitHub Releases · v0.47.0](https://github.com/oynana8023/yuune/releases/latest)

- `yuune-v0.47.0.apk`：完整版（约 38 MB）
- `yuune-v0.47.0-lite.apk`：精简版（约 19 MB，推荐手机安装）

仓库只保留最新版本，历史版本已清理；旧版因为播放窗口下标/风控问题不再提供下载。

<details>
<summary><b>v0.47.0 更新了什么</b></summary>

- 品牌 Logo 全面换新为「黑猫扑蝶」：桌面图标、系统启动画面、应用内启动页 / 侧栏 / 音乐页 / 设置页、通知栏小图标剪影、大图标、封面占位与角标全部换成新 Logo
- 设置页新增「应用 Logo」分组：可在内置的「白底黑猫」「暗夜白猫」之间切换，也可上传自己的图片作为 Logo，带实时预览
- 只需在设置里改这一处：应用内 Logo 与通知栏（状态栏小图标、通知大图标、封面角标）立即同步更新；自定义图片保存在应用内，重启后继续生效
- 通知栏小图标改用基于当前 Logo 的剪影，角标与空封面占位使用当前 Logo 的圆角徽章
- 修复/清理旧「雨中的猫」品牌图形与图标资源
- 修复 Android 16 / vivo 上一播放本地音乐就闪退的问题（前台服务占位通知的紧凑视图越界）
- 桌面图标、系统启动画面、通知栏媒体卡片封面右下角角标、锁屏全部跟随「应用 Logo」设置：内置两版可实时切换桌面图标，自定义图片会生成带当前 Logo 的桌面快捷方式并同步到通知栏 / 锁屏
- 本地音乐遇到不支持的封装格式时自动跳过并提示，不再卡死在播放失败

</details>

---

## 技术栈

- **React Native 0.89.1 + React 19 + TypeScript**（New Architecture）
- **Android 优先**（`com.yuune.app`，minSdk 26），iOS 后置
- **原生层**：Kotlin + Media3 1.5.1（ExoPlayer / MediaSessionService）+ MediaStore + SharedPreferences + AlarmManager
- **视觉层**：react-native-svg 全量矢量图标、纯 View 绘制场景粒子与频谱、封面取色算法
- **质量保障**：TypeScript 类型检查、ESLint、Jest 单测；本地只写代码，类型检查 / Lint / 单测 / APK 打包全部在 GitHub Actions 云端完成
- **开源协议**：[AGPL-3.0](./LICENSE)

## 目录结构

```
src/
  design/      设计令牌、主题、场景背景、封面取色算法、通用组件
  core/        业务核心（播放、曲库、歌单/收藏、歌词、插件运行时、听歌回顾、设置）
  features/    业务 UI（发现 / 搜索 / 我的 / 播放页 / 设置 / 插件 / 回顾）
  native/      原生桥接（权限、扫描、播放控制、取色、本地存储、崩溃日志）
android/       原生工程（Media3 播放服务、通知栏、媒体库扫描、取色、品牌图标）
docs/          展示素材
plugins/       内置音源源码（yuune-bilibili-source.js，同步生成 builtinSources.ts）
__tests__/     单元测试（播放窗口、搜索聚合、音源运行时等）
.github/       GitHub Actions 工作流（CI / Android Build）
```

## 开发方式

- 本地只写代码，不本地编译、不本地打包
- `CI`：PR 自动执行类型检查、Lint、单测；`Android Build`：手动触发（`workflow_dispatch`）或推送 `v*` tag 触发云端打包
- 常用命令：`npm run typecheck` · `npm run lint` · `npm test`

## 文档

- [开发文档 DEVELOPMENT.md](./DEVELOPMENT.md)
- [开源协议 LICENSE](./LICENSE)

---

<p align="center">
  <img src="android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png" width="36" alt="予音" />
  <br /><b>予音 Yuune</b> · 你喜欢音乐，我喜欢你 ~
</p>
