<p align="center">
  <img src="docs/assets/hero-banner.png" alt="予音 Yuune · 你喜欢音乐，我喜欢你" width="100%" />
</p>

<p align="center">
  <a href="#下载"><img src="https://img.shields.io/badge/下载-v0.40.0-2563eb?style=for-the-badge&logo=android&logoColor=white" alt="下载" /></a>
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
- **崩溃日志可查可传**：「我的 → 崩溃日志」等宽可滚动查看，**一键复制 / 一键清除**，不用再截图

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
| **内置第一方音源（YSP v1）** | 随 App 自动安装与升级，直接调用 `yuune.http` / `yuune.storage` / `yuune.crypto` 原生能力，无需 axios/fetch 兼容垫片。当前内置「B站免费音源」：作品 IP 定向召回主题曲/片尾曲/插曲/OST、多P合集展开、三源歌词融合、dash 直链 + Referer/UA 透传 |
| **声明式 JSON 清单** | 用 `{{keyword}}` / `{{id}}` 占位符对接 HTTP 接口，适合轻量自定义音源 |
| **MusicFree 兼容层** | 可选能力，用于导入社区第三方 `.js` 插件；隔离 WebView 沙箱运行，仅开放 HTTP 请求 |

音源统一收在「我的 → 音源插件」，仅两个入口：**本地导入 / 网络导入**。内置音源可随时开关并随 App 更新；网络导入支持直链、GitHub / Gitee 仓库或目录链接，多音源仓库会弹出列表供选择。全链路采用同一套曲目契约——搜索 → 播放解析（含请求头透传）→ 歌词 → 同歌换源，地址过期自动重解析，能力缺失自动隐藏。

> 配套合规免费音源：[网易云免费正版音源](./docs/sources/netease-free-source.md) · [Audius 免费音源](./docs/sources/audius-free-source.md) · [B站音源](./docs/sources/bilibili-free-source.md)（只取平台公开免费内容，不含任何 VIP 破解 / 付费绕过）。

---

## 下载

> 两版功能、架构完全一致，arm64 + x86_64 双架构，均支持 Android 12 ~ 16，与旧版同一签名，**可直接覆盖安装**（不会丢数据）。
> 精简版压缩原生库体积更小；完整版原生库不压缩、安装后启动略快。

**下载：** [下载页](https://a9531e3e679ab1439.app.workbuddy.host/?sharecode=ELQVZ65W4U&v=400) · [精简版 19,333,521 B](https://a9531e3e679ab1439.app.workbuddy.host/yuune-v0.40.0-lite.apk?sharecode=ELQVZ65W4U&v=400)（MD5 `fa25a8251c909fb05a57dbee2dffa7aa`） · [完整版 38,337,089 B](https://a9531e3e679ab1439.app.workbuddy.host/yuune-v0.40.0.apk?sharecode=ELQVZ65W4U&v=400)（MD5 `e7f27d0d09d2c20d5c477404d517095f`）。可直接覆盖安装。

仓库内也附带安装包：[精简版 APK](./releases/yuune-v0.40.0-lite.apk) · [完整版 APK](./releases/yuune-v0.40.0.apk)。

| 版本 | 包名 / versionCode | 适合 |
|------|--------------------|------|
| `v0.40.0-lite` 精简版 19.33 MB | `com.yuune.app` · 33 | 手机推荐，安装更快、更省空间 |
| `v0.40.0` 完整版 38.34 MB | `com.yuune.app` · 33 | 安装后启动略快 |

<details>
<summary><b>v0.40.0 更新了什么</b></summary>

- **自有音源体系 YSP v1 上线**：B站音源成为内置第一方音源（v4.0.0），开箱即用、随 App 自动更新，不再依赖 MusicFree 兼容层或手动导入
- 原生音源运行时提供 `yuune.http / storage / crypto / env` 直连能力，搜索、播放解析、歌词、同歌换源自洽闭环；保留声明式 JSON 与 MusicFree 兼容层供外部导入
- 作品/IP 定向召回主题曲/片尾曲/插曲/OST、多P合集展开、三源歌词融合、dash 直链 + Referer/UA 透传全部继承
- 清理默认 UA 与界面里的第三方兼容残留文案
- 往期：v0.39.0 播放页显示调节持久化与入口集中 · v0.38.8 自定义分钟数 · v0.38.7 原生层睡眠定时后台到点即停 · v0.38.6 系统媒体通知模板 · v0.38.5 播放器线程安全 · v0.38.4 崩溃日志一键复制/清除 · v0.38.3 全项目统一「雨中的猫」品牌 logo · v0.38.1 Android 16 闪退根因修复 · Android 12 ~ 16 兼容、HD 大屏宽度约束、低端机自动降载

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
docs/          真机截图、展示素材、音源文档
plugins/       配套免费音源插件
releases/      v0.40.0 安装包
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
