<p align="center">
  <img src="docs/assets/hero-banner.png" alt="予音 Yuune · 你喜欢音乐，我喜欢你" width="100%" />
</p>

<p align="center">
  <a href="#-下载"><img src="https://img.shields.io/badge/下载-v0.93.0-2563eb?style=for-the-badge&logo=android&logoColor=white" alt="下载" /></a>
  <a href="#-特性"><img src="https://img.shields.io/badge/Android-12%20~%2016-0ea5e9?style=for-the-badge" alt="Android" /></a>
  <a href="#-特性"><img src="https://img.shields.io/badge/测试-563%20项全绿-10b981?style=for-the-badge" alt="测试" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/协议-AGPL--3.0-a78bfa?style=for-the-badge" alt="协议" /></a>
</p>

<p align="center">
  <b>你喜欢音乐，我喜欢你 ~</b>
</p>

<p align="center">
  <a href="#-下载">⬇ 下载</a> · <a href="#-特性">✨ 特性</a> · <a href="#-音源体系">🔌 音源</a> · <a href="./DEVELOPMENT.md">📖 开发文档</a>
</p>

---

## ✨ 特性

**发现页 · slogan 即品牌**
「你喜欢 **音乐** / 我喜欢 **你**～」错落字标 + 波浪线与心形点缀，上方按时段变化的问候与心情短句——早上好 / 中午好 / 下午好 / 晚上好 / 夜深了，克制留白，不堆装饰。

**歌单 · 一键匹配入后台**
酷狗 / QQ 音乐 / 酷我 / 网易云分享链接一键导入后，匹配任务转入后台：前台服务 + WakeLock 保活，切页、切 App、熄屏锁屏都不中断，通知栏实时进度；直链延迟到播放时解析，请求减半、降低风控。匹配判定采用「硬闸门 + 证据票」：曲库源歌手硬校验、原始标题（rawTitle）版本检测、时长 ±5 秒红线 + 5~45 秒 near-miss 复核；翻唱 / 伴奏 / 谱例 / 器材试听等衍生版本一律不自动播放。

**未匹配 · 灰显不烦人**
匹配失败的歌灰显标记、不播放、自动跳过，绝不唤起第三方浏览器；「⋯」菜单一键清除或重新匹配，界面操作全部收进弹层，主界面只留内容。

**封面 · 一路不丢**
导入时保存来源平台原始封面，音源匹配优先用更清晰的封面，拿不到就回退原始封面，最后才是首字占位；歌单保留分享链接自带封面。

**播放 · 原生内核**
Media3 / ExoPlayer 前台服务 + MediaSession：点歌 1~2 秒出声，后续曲目后台预解析；队列窗口严格对齐，切歌跳转永不错位；系统媒体通知栏、锁屏与耳机按键控制、播放地址过期自动重解析。

**歌词 · 4 套舞台**
玻璃歌词卡 / 粉霞斜切 / 沉浸封面 / 极简纯享，实时频谱与呼吸声波；自动按背景对比度校正歌词颜色（自动与手动选色都保证可读），四套舞台共用统一字号基准，可见行数按屏幕高度自适应填满上下空间，沉浸式控件自动隐藏（点击空白唤出）、歌词铺满全屏且不与顶栏播控重叠；颜色、字号、背景朦胧、歌词延迟按歌曲单独记忆；竖屏横屏两套独立布局（横屏适配手机 / 平板）。

**主题 · 四季与天气**
❄️ 飘雪 · ☄️ 流星雨 · 🍁 枫叶 · 🌸 樱花 · ✨ 萤火 · 🌧️ 雨夜，远中近景分层插画 + 动态粒子，深浅色各一套；横竖屏各 12 张专属重绘插画，横屏按手机 / 平板 5 档尺寸自适应，不变形不拼贴；封面取色联动按钮与高亮。

**更多**
6 套可切换应用 Logo + 自定义图片、原生睡眠定时（到点停播清队列）、桌面歌词、本地下载入库 `Music/Yuune`、听歌回顾纯本地统计、运行日志可查可传可清。应用内更新强制 HTTPS 并校验安装包 SHA-256 与签名证书指纹；纯本地运行，无账号、无云同步、无备份导入导出。

---

## 🔌 音源体系

予音自带 **YSP v1（Yuune Source Protocol）** 原生音源协议，第一方音源随 App 内置、开箱即用：

| 层级 | 说明 |
|---|---|
| **内置音源（YSP v1）** | 随 App 自动安装升级；当前内置 B 站音源：WBI 签名搜索、buvid 指纹 + 串行调度自适应限速防风控、dash 直链 + Referer/UA 透传、三源歌词融合、标题解析真实歌手 |
| **声明式 JSON 清单** | `{{keyword}}` / `{{id}}` 占位符对接 HTTP 接口，轻量自定义 |
| **MusicFree 兼容层** | 可选导入社区 `.js` 插件，隔离 WebView 沙箱，仅开放 HTTP |

统一入口「我的 → 音源插件」，仅本地导入 / 网络导入两个动作；全链路同一套曲目契约：搜索 → 播放解析 → 歌词 → 同歌换源，能力缺失自动隐藏。

---

## 📥 下载

> 完整版与精简版功能、代码、arm64-v8a 架构完全一致，同一签名**可直接覆盖安装**（不丢数据）。区别仅在打包方式：完整版原生库不压缩存储（启动略快、下载略大），精简版压缩原生库（下载更小、安装时多一步解压）。

**最新版本：** [GitHub Releases · v0.93.0](https://github.com/oynana8023/yuune/releases/latest)

- `yuune-v0.93.0-local.apk` — 完整版（约 22 MB）
- `yuune-v0.93.0-local-lite.apk` — 精简版（约 13 MB，推荐手机安装）

免登录直链：[下载页](https://a9531e3e679ab1439.app.workbuddy.host/?sharecode=ELQVZ65W4U) · [酷我音源插件](https://a9531e3e679ab1439.app.workbuddy.host/yuune-kuwo-source.js?sharecode=ELQVZ65W4U)

仓库只保留最新版本，历史版本已清理；旧版因匹配与播放窗口下标问题不再提供下载。

---

## 🛠 技术栈

- **React Native 0.89 + React 19 + TypeScript**（New Architecture），Android 优先（minSdk 26），iOS 后置
- **原生层**：Kotlin + Media3 1.5.1（ExoPlayer / MediaSessionService）+ MediaStore + AlarmManager + 前台服务保活
- **视觉层**：react-native-svg 全量矢量图标、纯 View 绘制场景与粒子、封面取色、性能分级降载
- **质量保障**：TypeScript 严格类型 + ESLint + Jest 563 项单测（播放窗口、匹配证据票、音源运行时、更新续传、行为与无障碍契约等）
- **开源协议**：[AGPL-3.0](./LICENSE)

```
src/
  design/      设计令牌、主题、场景背景、封面组件、品牌字标
  core/        播放、曲库、歌单/收藏、歌词、插件运行时、后台匹配、更新
  features/    发现 / 搜索 / 我的 / 歌单 / 播放页 / 设置 / 导入
  native/      原生桥接（播放控制、扫描、保活服务、更新下载）
android/       原生工程（Media3 服务、通知栏、保活服务、品牌图标）
plugins/       内置音源源码（同步生成 builtinSources.ts）
__tests__/     单元测试（563 项）
.github/       CI 与 Android Build 工作流
```

本地开发：`npm run typecheck` · `npm run lint` · `npm test` · `cd android && ./gradlew assembleRelease`（精简版加 `-PliteBuild`）；CI 自动跑检查，推送 `v*` tag 触发云端打包。

---

## 📖 文档

- [开发文档 DEVELOPMENT.md](./DEVELOPMENT.md) — 架构决策、迭代记录与自评
- [开源协议 LICENSE](./LICENSE)

---

<p align="center">
  <img src="android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png" width="36" alt="予音" />
  <br /><b>予音 Yuune</b> · 你喜欢音乐，我喜欢你 ~
</p>
