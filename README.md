# 予音 Yuune

> 你喜欢音乐，我喜欢你~

高颜值、轻量、响应快、简洁、可玩性高的移动端音乐播放器：本地音乐 + 外接音源播放。

当前状态：`0.0.1` · M0 工程骨架

## 技术栈

- React Native 0.89.1 + React 19 + TypeScript（New Architecture）
- Android 优先（`com.yuune.app`，minSdk 26），iOS 后置
- 开源协议：AGPL-3.0

## 开发方式

- 本地只写代码，不本地编译、不本地打包
- 类型检查、Lint、单测、Android APK 打包全部在 GitHub Actions 云端完成
- `CI`：PR 自动校验；`Android Build`：手动触发（workflow_dispatch）或推送 `v*` tag 触发

## 目录结构

```
src/
  design/      设计令牌与主题
  core/        业务核心（不含 React）
  features/    业务 UI
  native/      原生桥接
  plugins/     插件类型与示例
android/       原生工程（Media3 播放引擎、通知栏等）
.github/       GitHub Actions 工作流
```

## 文档

- [开发文档 DEVELOPMENT.md](./DEVELOPMENT.md)
- [开源协议 LICENSE](./LICENSE)
