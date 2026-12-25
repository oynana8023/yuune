# 网易云免费正版音源（予音 Yuune / MusicFree 插件）

只返回**免费、可完整播放**的华语歌曲，VIP / 付费 / 试听片段一律不显示。不做任何 VIP 解锁、不绕过付费。

## 文件

- `netease-free-source.js` —— 插件本体 v1.1.0

## 安装

予音 App → 我的 → 音源插件 → 导入本地插件 → 选中 `netease-free-source.js` → 启用。

> **v1.1.0 适配修复**：旧版导入时报「不是有效的 MusicFree 插件：缺少 platform」。原因是插件未按予音沙箱的元信息规范导出 `platform` 字段。v1.1.0 已补齐元信息，并把网络能力改为 `require('axios')` 获取、去掉沙箱不提供的 `URLSearchParams`。

## 与予音仓库的适配核对（逐项）

通读予音仓库 `src/core/plugins/` 与 `android/.../musicfree/runtime.js` 后，逐项核对了插件与 APP 的约定：

| 源码位置 | APP 约定 | 本插件 |
|----------|----------|--------|
| `PluginProvider.tsx` `looksLikeDeclarativeManifest` | 合法 JSON 且带 `capabilities` 才判声明式 | 本插件是 JS 脚本，JSON.parse 失败 → 不会误判 ✅ |
| `musicFreeRuntime.ts` `looksLikeMusicFreeSource` | 含 `module.exports` 即判 MusicFree 脚本 | 命中 ✅ |
| `runtime.js` `loadMusicFree` | 顶层 `platform` 必需、`methods` 从函数名收集 | 已导出 platform，三方法被收集 ✅ |
| `buildMusicFreeManifest` | search/getMediaSource/getLyric → search/resolve/lyrics | 三项能力齐全 ✅ |
| `mapMusicFreeTrack` | `url`→uri、`duration` 毫秒、`artwork` 封面 | 字段全部对齐 ✅ |
| `extractMusicFreeLyric` | 歌词取 `lyric`/`rawLrc` 等键 | 返回 `{lyric, trans}` ✅ |
| `extractMusicFreeSource` | 播放地址取 `url`/`playUrl`/字符串 | 返回字符串直链 ✅ |
| `createRequire` | 仅 `require` 取模块，无全局 axios/URLSearchParams | 全部用 require，已规避 ✅ |

已按上述源码逻辑逐字复刻**完整导入判定链 + 沙箱工厂 + 方法调用**做终极验证：导入走 musicfree 正确分支、三项能力齐全、search/歌词/播放解析全部可用。

## 数据来源与合规边界

| 项目 | 来源 | 说明 |
|------|------|------|
| 搜索 / 元数据 / 封面 | 网易云客户端公开 EAPI 接口 | `/eapi/cloudsearch/pc` |
| 播放链接 | 网易云 EAPI 接口 | `/eapi/song/enhance/player/url` |
| 歌词 | 网易云 `/eapi/song/lyric`，失败回退 LRCLIB | 公共歌词库 |

**过滤规则**（只保留免费完整曲目）：

1. `fee` 字段必须是 `0` 或 `8`（免费）；`1`（VIP）/ `4`（付费）直接剔除。
2. `privilege.plLevel` 与 `playMaxBrLevel` 同时为 `none` 的剔除。
3. 播放链接返回体积 `< 1.5MB` 的判定为试听片段，剔除。
4. 只取平台本来就免费开放的内容，不含任何破解 / 付费绕过逻辑。

## 设计特性

- **点击即播**：搜索阶段就批量取好播放直链填入 `url`（一次搜索仅 2 次请求：搜索 + 批量链接），予音判定为直链后跳过解析，点击直接播放。
- **曲库扩容**：首页并发拉取两页 + 歌手/曲风关键词覆盖，去重合并；支持翻页。
- **无感切换**：播放链接带时效签名，缓存 10 分钟；过期后 `getMediaSource` 自动重新解析，用户无感知。
- **速度**：搜索 0.2–0.4 秒（缓存后 0.19 秒）；批量取链接单次约 47ms。
- **歌词**：网易云精确歌词优先，失败自动用 LRCLIB 按歌名+歌手兜底。

## 实测数据（模拟予音沙箱 Node + crypto-js）

| 关键词 | 搜索耗时 | 免费曲目 | VIP 残留 |
|--------|----------|----------|----------|
| 周杰伦 | 371ms | 25 | 0 |
| 晴天 | 386ms | 46 | 0 |
| 轻音乐 | 318ms | 50 | 0 |
| 抖音 | 282ms | 22 | 0 |
| 古风 | 271ms | 21 | 0 |
| 摇滚 | 291ms | 24 | 0 |

- 播放直链：全部 https，探测 `HTTP 206 · audio/mpeg`，可完整播放
- 歌词：`晴天` 返回 1471 字符完整 LRC
- 翻页：第二页正常返回
- 独立解析：`getMediaSource` 缓存失效后重新解析成功
- VIP 过滤：10 个关键词全部 0 残留

## 依赖能力

插件运行在予音 JS 沙箱，通过 `require()` 获取两项内置能力（均已确认可用）：

- `require('axios')`：支持 POST + 自定义 headers（Cookie / User-Agent）。**注意**：沙箱不注入全局 `axios`，必须用 `require` 获取。
- `require('crypto-js')`：AES-ECB + MD5 — 沙箱已内置。

沙箱 factory 只提供 `require / module / exports / console / env / URL / process`，**不提供全局 `axios` 和 `URLSearchParams`**，本插件已规避（form 编码手写）。EAPI 加密只用 AES-ECB 和 MD5，不涉及 RSA，因此不依赖外部 API 服务或密钥，插件自包含。

### 导入校验字段（MusicFree 规范）

`module.exports` 顶层导出以下元信息，供予音识别插件：

| 字段 | 值 | 作用 |
|------|----|------|
| `platform` | 网易云免费音源 | **必需**，缺失即报「缺少 platform」 |
| `version` | 1.1.0 | 版本号 |
| `author` / `description` | — | 插件信息展示 |
| `primaryKey` | `['id']` | 曲目唯一键 |
| `supportedSearchType` | `['music']` | 搜索类型 |
| `search` / `getMediaSource` / `getLyric` | 函数 | 沙箱按方法名收集为可调用能力 |

## 已知限制（如实说明）

1. **免费比例因曲而异**：热门商业歌（如周杰伦、五月天）大部分是 VIP，免费过滤后条数偏少；曲风/网络歌曲/轻音乐类免费比例高（60%–93%）。这是平台版权分布，不是插件缺陷。
2. **接口稳定性**：EAPI 是网易云客户端私有接口，平台改版可能导致失效；届时需在插件内更新加密参数或接口路径。
3. **链接时效**：播放直链带签名，约几十分钟后过期；过期由 `getMediaSource` 自动刷新，无需用户操作。
4. **版权说明**：曲目版权归各平台及权利人所有。本插件只取平台公开免费内容，供个人合法试听，请勿用于商业用途或批量分发。
