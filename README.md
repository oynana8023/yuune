# 予音 Yuune

> 你喜欢音乐，我喜欢你~

高颜值、轻量、响应快、简洁、可玩性高的移动端音乐播放器：本地音乐 + 外接音源播放。

当前状态：`0.0.1` · M0–M5 全部功能已落地（含列表虚拟化、续听进度恢复、播放链路健壮性修复、v0.7 视觉 / 可玩性大改、v0.8 Folia 风格歌词舞台与特效、v0.9 音源插件导入适配、v0.10 MusicFree 音源兼容与品牌图标），等待云端出包真机实测

## 已实现能力

- 本地曲库：权限引导、MediaStore 扫描、搜索、排序、专辑 / 歌手聚合
- 播放核心：Media3 / ExoPlayer 前台服务 + MediaSession，队列、循环 / 随机、通知栏与锁屏控制、音频焦点、睡眠定时（末 30 秒渐弱）
- 播放页：竖屏 / 横屏两套独立布局，留白 / 封面 / 歌词剧场三套样式，封面取色主题、歌词舞台、手势切歌与收放
- 歌单与收藏、最近播放、听歌回顾（纯本地统计）
- 插件音源：支持声明式 JSON 插件与 MusicFree `.js` 音源（隔离 WebView 沙箱运行，仅开放网络请求桥接），支持导入本地插件文件、网络直链，以及 GitHub / Gitee 仓库链接自动获取插件；统一搜索、同歌换源，能力缺失自动隐藏入口
- 设置四组：外观 / 播放 / 音源 / 隐私；状态栏歌词可选开启
- 颜值与可玩性：封面取色驱动的氛围柔光背景、纯 View 绘制的线性图标集、跳动均衡器、封面 / 黑胶唱片一键切换、玻璃胶囊 Tab 与迷你播放器、弹层 / 卡片多层阴影与按压反馈
- Folia 风格歌词舞台与特效：全屏歌词舞台带封面氛围底图、缓慢光束与漂浮粒子、当前行光晕上浮动画、声波可视化与进度控制；播放键双扩散声波环、封面光晕呼吸、播放页流光光束
- 品牌图标：自定义「奶油唱片 + 音符」启动图标（全密度方形 / 圆形 + 自适应图标），界面线性图标集扩展至 32 个并覆盖曲目菜单与插件导入操作
- 明暗双模式、减弱动效（全部装饰动画可静止）、极简无第三方 UI 图标依赖

## 技术栈

- React Native 0.89.1 + React 19 + TypeScript（New Architecture）
- Android 优先（`com.yuune.app`，minSdk 26），iOS 后置
- 原生层：Kotlin + Media3 1.5.1（ExoPlayer / MediaSessionService）+ MediaStore + SharedPreferences
- 开源协议：AGPL-3.0

## 开发方式

- 本地只写代码，不本地编译、不本地打包
- 类型检查、Lint、单测、Android APK 打包全部在 GitHub Actions 云端完成
- `CI`：PR 自动校验；`Android Build`：手动触发（workflow_dispatch）或推送 `v*` tag 触发

## 目录结构

```
src/
  design/      设计令牌、主题、封面取色算法、通用组件
  core/        业务核心（播放、曲库、歌单/收藏、歌词、插件运行时、听歌回顾）
  features/    业务 UI（音乐 / 搜索 / 我的 / 播放页 / 设置 / 插件 / 回顾）
  native/      原生桥接（权限、扫描、播放控制、取色、本地存储）
android/       原生工程（Media3 播放服务、通知栏、媒体库扫描、取色）
.github/       GitHub Actions 工作流
```

## 插件格式

插件支持两种格式：

1. **声明式 JSON 清单**：在宿主内解析执行，支持 `search` / `resolve` / `lyrics` 三种能力，通过 `{{keyword}}`、`{{id}}` 等占位符与路径映射对接 HTTP 接口。示例模板见 `src/core/plugins/examplePlugin.ts`。
2. **MusicFree 兼容 JS 音源**：`.js` 插件在隔离 WebView 沙箱中运行，内置 axios / cheerio / crypto-js / dayjs / qs / he 等兼容层，桥接仅开放 HTTP 请求，不暴露文件或设备能力；支持 `search` / `getMediaSource` / `getLyric`，搜索结果会保留原始曲目对象用于播放解析。

在「我的 → 音源插件」中可选择本地插件文件、粘贴清单或直链，也可以输入 GitHub / Gitee 的仓库、目录或文件链接；单个 `.js` 音源仓库会自动识别，多音源仓库请打开具体音源文件后复制 blob / raw 链接。插件未启用或未声明能力时，对应入口会自动隐藏。

## 文档

- [开发文档 DEVELOPMENT.md](./DEVELOPMENT.md)
- [开源协议 LICENSE](./LICENSE)
