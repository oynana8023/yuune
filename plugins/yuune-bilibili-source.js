/**
 * 予音原生音源 · B站免费音源 (YSP v1 · Yuune Source Protocol)
 * ==================================================================
 * 第一方音源，运行于予音自有音源运行时，不依赖 MusicFree 或任何第三方插件规范。
 *
 * 契约：yuune.defineSource({ id, name, version, search, resolve, lyrics })
 * 能力：
 *  - 搜索：智能三模式（具体歌名 / 作品IP 定向召回 / 榜单场景合集），
 *    正向音乐体裁过滤 + 体裁加权排序 + 多P合集展开 + 歌名去重。
 *  - 播放：dash 纯音频直链 + Referer / User-Agent 透传，30min 地址缓存。
 *  - 歌词：网易云 → 酷狗 → LRCLIB 三源融合 + 标题相似度校验 + LRU 缓存。
 *  - 网络：直接调用 yuune.http 原生并发桥接，无 axios/fetch 兼容垫片。
 *
 * 合规：只聚合公开可播放的 UGC 内容，不破解任何 VIP / 付费原唱。
 */
(function (yuune) {
  'use strict';

  /** 把予音原生 HTTP 桥接为本音源内部使用的轻量 GET 请求 */
  function httpGet(url, config) {
    var cfg = config || {};
    var target = String(url || '');
    var params = cfg.params || {};
    var keys = Object.keys(params);
    if (keys.length) {
      var sep = target.indexOf('?') >= 0 ? '&' : '?';
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        var v = params[k];
        if (v == null) continue;
        target += sep + encodeURIComponent(k) + '=' + encodeURIComponent(String(v));
        sep = '&';
      }
    }
    return yuune.http(target, {
      method: 'GET',
      headers: cfg.headers || {},
      timeout: cfg.timeout || 15000,
    }).then(function (res) {
      var data = res.text;
      try { data = JSON.parse(res.text); } catch (e) { /* 保留纯文本 */ }
      return {
        status: res.status,
        data: data,
        headers: { get: function () { return null; } },
      };
    });
  }


// ==================== 常量区 ====================
var UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
var UA_KUGOU_LYRIC = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0) AppleWebKit/605.1.15 Mobile/15E148';

var API = {
  cookie: 'https://api.bilibili.com/x/frontend/finger/spi',
  search: 'https://api.bilibili.com/x/web-interface/search/type',
  pagelist: 'https://api.bilibili.com/x/player/pagelist',
  playurl: 'https://api.bilibili.com/x/player/playurl',
  neteaseSearch: 'https://music.163.com/api/search/get/web',
  neteaseLyric: 'https://music.163.com/api/song/lyric',
  kugouSearch: 'https://songsearch.kugou.com/song_search_v2',
  kugouLyric: 'https://m.kugou.com/app/i/krc.php',
  lrclib: 'https://lrclib.net/api/search',
};

var H = {
  search: { 'User-Agent': UA, Referer: 'https://search.bilibili.com/', Origin: 'https://www.bilibili.com' },
  play: { 'User-Agent': UA, Referer: 'https://www.bilibili.com/' },
  netease: { 'User-Agent': UA, Referer: 'https://music.163.com/' },
  kugou: { 'User-Agent': UA, Referer: 'https://www.kugou.com/' },
  kugouLyric: { 'User-Agent': UA_KUGOU_LYRIC, Referer: 'https://m.kugou.com/' },
  lrclib: { 'User-Agent': UA },
};

var PAGE_SIZE = 20;
var CACHE_TTL = 10 * 60 * 1000; // 通用缓存 10 分钟
var LYRIC_CACHE_MAX = 60;
var CID_CACHE_MAX = 200;
var MEDIA_TTL = 30 * 60 * 1000; // 播放地址缓存 30 分钟（B站 dash 链接约 2 小时有效）
var MEDIA_CACHE_MAX = 200;

// ===== 风控兜底参数（v4.1）=====
// 线上日志复盘：一次播放会并发解析整个队列（上百首），瞬时请求量过大后
// B站开始对 api.bilibili.com 返回 HTTP 412，之后连搜索、解析全部被拦。
// 处理原则：412 绝不重试（重试只会加深风控）；熔断冷却按次数指数递增并落盘，
// 重启 App 也保持冷静期；所有 B站 API 请求做轻量限速，避免再次撞墙。
var MAX_RETRY = 1;               // 网络抖动类错误最多重试 1 次（412 风控不重试）
var RETRY_BASE_MS = 800;         // 退避基数
var CIRCUIT_FAILS = 2;           // 连续风控 N 次后熔断（412 一次即停，连撞两次进冷却）
var CIRCUIT_LEVELS = [60 * 1000, 3 * 60 * 1000, 8 * 60 * 1000, 15 * 60 * 1000, 30 * 60 * 1000];
var COOKIE_TTL = 6 * 60 * 60 * 1000; // buvid3 指纹复用 6 小时（约 1 年有效，无需频繁换）
var MIN_REQUEST_GAP_MS = 110;    // B站 API 请求最小间隔，避免瞬时并发触发风控

// ==================== 净化正则（预编译）====================
var RE = {
  nonMusic: /教学|教程|怎么唱|学唱|唱歌技巧|反应视频|reaction|搞笑|鬼畜|meme|测评|开箱|直播回放|新闻|杂谈|如何|是什么|为什么|排行|榜单|top\s*\d|神器|一键|不用配|0学习|零基础|软件|工具|下载|安装|推广|领取|被抓包|抓包|厉害了|这波操作|告诉你|震惊|资讯|八卦|综艺|采访|幕后|花絮|网友|身材|脱掉|皮裤|钢管舞|登台|真好看|吉尼斯|纪录|你们看过|你们见过|看过吗|见过吗|原来.*这么|无需会员|声卡|调试|实时跟唱|本地运行/i,
  collection: /\d+\s*(首|曲|集|首经典)|合集|串烧|大合集|一次听|一口气听|精选集|歌单|full\s*album/i,
  hq: /无损|Hi-?Res|Hires|纯享|收藏级|4K|蓝光|1080P|HIRES|高音质/i,
  official: /官方|原版|原唱|正版|MV/i,
  live: /现场|Live|演唱会|巡演/i,
  cover: /翻唱|AI|cover|合唱|纯享版/gi,
  decorate: /【[^】]*】|\[[^\]]*\]|\([^)]*\)|（[^）]*）/g,
  junkWord: /(full|完整版|高清|无损|Hires|HiRes|官方|MV|视频|翻唱|AI翻唱|AI|合唱|现场|live|纯享版)/gi,
  punct: /[-–—_|｜·:：!！?？。，,、~～]/g,
  lrcTi: /\[ti:([^\]]*)\]/i,
  // 合集/场景搜索意图识别
  collectionIntent: /(20\d{2}年?|\d{4}|\d{1,2}月|热歌|热榜|榜单|排行|爆火|最火|神曲|合集|歌单|精选|回顾|回忆|年度|抖音|快手|网易云|车载|地铁|睡前|开车|旅行|健身|学习|工作|解压|治愈|励志|热血|伤感|孤独|快乐|emo|氛围|背景音乐|bgm|纯音乐|轻音乐|音乐|歌曲|华语|网络歌|流行歌)/i,
  // 音乐信号（合集模式下必须有，用于过滤 vlog/生活类）
  musicSignal: /(音乐|歌曲|歌单|热歌|神曲|歌|唱|bgm|纯音乐|轻音乐|音质|无损|hires|耳机|听歌|循环|华语|流行|现场|演唱会|mv|电台|翻唱|原唱|专辑)/i,
  // 明确非音乐（合集模式也要过滤）
  nonMusicStrict: /穿搭|碎碎念|安家|插画|系统课|vlog|美食|做饭|健身教程|游戏|影视|解说|测评|开箱|直播回放|钢管舞|身材|抓包|网友|你们看过/i,
  // v3.5 实体(IP/作品)模式：强音乐体裁（命中即确认是音乐，可豁免软性非音乐词）
  // 注意：书名号不作强音乐信号——B站动画正片标题大量用《》(如"熊出没《吃水饺》")
  strongMusic: /(主题曲|片头曲|片尾曲|插曲|主题歌|片尾歌|OST|原声带?|配乐|BGM|纯音乐|轻音乐|歌曲|MV|翻唱|cover|合唱|独唱|演唱|主唱|伴奏|歌词|单曲|专辑|无损|Hi-?Res)/i,
  // 更宽的音乐信号（仅作辅助，用于兜底识别音乐内容）
  broadMusic: /(主题曲|片头曲|片尾曲|插曲|主题歌|片尾歌|OST|原声|配乐|BGM|纯音乐|轻音乐|音乐|歌曲|歌单|MV|翻唱|cover|伴奏|歌词|单曲|专辑|无损|Hi-?Res)/i,
  // 实体模式硬过滤：即使带音乐体裁词也排除（配音/鬼畜/解说/正片二创等）
  entityHardNon: /(配音|口播|台词|朗读|念白|解说|讲解|吐槽|鬼畜|沙雕|混剪|剪辑|二创|名场面|壁纸|动态壁纸|实况|录屏|游戏|必剪|恶搞|整活|短剧|弹幕|教学|教程|琴谱|乐谱|用\s*\d+\s*键弹|盘点|测评|开箱|reaction|反应视频|爆料|新闻|资讯|花絮|幕后|采访|综艺|是什么|为什么|如何|怎么|排行|榜单|TOP\s*\d|声优|模仿|变声|翻配|特效|声卡|调试|VS|哪个版本|你觉得|好听吗|盲盒|攻略|全皮肤|一览)/i,
  // 实体模式软过滤：仅当没有强音乐体裁时才排除（动画正片/连播/修复/分集等）
  entitySoftNon: /(第\s*\d+\s*[集话期]|连播|超长连播|全集|全季|动画短片|国产动画|动漫|动画片|动画|4K\s*60\s*帧|4K60帧|60帧修复|修复|下饭|睡前|吃饭|一集|看个爽)/i,
};

// ==================== LRU 缓存 ====================
function LRU(limit, ttl) {
  var map = {};
  var order = [];
  var life = ttl || CACHE_TTL;
  return {
    get: function (key) {
      var v = map[key];
      if (!v) return undefined;
      if (Date.now() - v.t > life) { delete map[key]; return undefined; }
      // 命中提升热度
      var idx = order.indexOf(key);
      if (idx >= 0) { order.splice(idx, 1); order.push(key); }
      return v.val;
    },
    set: function (key, val) {
      if (Object.prototype.hasOwnProperty.call(map, key)) delete map[key];
      var idx = order.indexOf(key);
      if (idx >= 0) order.splice(idx, 1);
      map[key] = { t: Date.now(), val: val };
      order.push(key);
      while (order.length > limit) {
        var old = order.shift();
        delete map[old];
      }
    },
    entries: function () {
      var out = [];
      for (var i = 0; i < order.length; i++) {
        var k = order[i];
        var v = map[k];
        if (v && Date.now() - v.t < life) out.push({ key: k, t: v.t, val: v.val });
      }
      return out;
    },
  };
}
var cidCache = LRU(CID_CACHE_MAX);
var pageCache = LRU(CID_CACHE_MAX);   // bvid → 分P列表（合集展开用），命中零请求
var lyricCache = LRU(LYRIC_CACHE_MAX);
var mediaCache = LRU(MEDIA_CACHE_MAX, MEDIA_TTL); // 播放地址缓存，命中零请求
var searchSessions = LRU(30, SEARCH_SESSION_TTL); // 关键词 -> 已整理结果池（分页切片用）

// ==================== 沙箱持久化（风控冷却 / 指纹 / 播放地址缓存）====================
var store = null;
try { store = (yuune && yuune.storage) ? yuune.storage : null; } catch (e) { store = null; }
function readStore(key) {
  try { return store ? store.get(key) : null; } catch (e) { return null; }
}
function writeStore(key, val) {
  try { if (store) store.set(key, val); } catch (e) { /* 忽略 */ }
}
function removeStore(key) {
  try { if (store) store.remove(key); } catch (e) { /* 忽略 */ }
}

// 播放地址缓存落盘：重启 App / 重建沙箱后 30 分钟内仍可秒播，不再重新解析上百首
(function restoreMediaCache() {
  var raw = readStore('bili_media_v1');
  if (!raw) return;
  try {
    var arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return;
    for (var i = 0; i < arr.length; i++) {
      var row = arr[i];
      if (!row || !row.key || !row.val || !row.val.url) continue;
      if (Date.now() - (row.t || 0) >= MEDIA_TTL) continue;
      mediaCache.set(String(row.key), row.val);
    }
  } catch (e) { /* 忽略损坏数据 */ }
})();
var _mediaSaveAt = 0;
function saveMediaCache() {
  if (Date.now() - _mediaSaveAt < 800) return; // 批量解析时最多每 0.8s 落盘一次
  _mediaSaveAt = Date.now();
  try {
    writeStore('bili_media_v1', JSON.stringify(mediaCache.entries().slice(-80)));
  } catch (e) { /* 忽略 */ }
}

// 合集展开：时长超过该阈值（秒）的搜索结果才去请求 pagelist 判断是否为多P合集
var COLLECTION_EXPAND_MIN_SEC = 15 * 60;   // 15 分钟
var COLLECTION_EXPAND_MAX = 30;            // 单个合集最多展开的分P数（防止刷屏）
var COLLECTION_EXPAND_TOP = 3;             // 每次搜索最多展开几个合集（控制请求数与速度）

// v3.5 实体(IP/作品)定向召回：
// 搜「熊出没」这类作品名时，B站默认排序几乎全是动画正片/鬼畜/配音，音乐占比极低。
// 当原始结果音乐占比低于阈值时，并发追加「关键词 + 音乐体裁词」多路检索，
// 把主题曲/片头曲/片尾曲/插曲/OST/原声带捞回来，再统一按强体裁过滤与加权排序。
var ENTITY_SINGLE_HITS_MIN = 8;            // 原始结果可用单曲少于此数 → 触发定向多路召回
var ENTITY_SUFFIXES = ['主题曲', '片尾曲', '插曲', 'OST', '歌曲']; // 定向召回体裁词（并发请求）
var ENTITY_EXPAND_TOP = 6;                 // 实体模式允许展开更多高分音乐合集（召回更多单曲）
var ENTITY_RETURN_MAX = 120;               // 实体模式结果上限，避免合集展开刷屏

// v4.2 搜索分页 + 会话缓存：
// App 首屏只展示 45 条，下滑再取下一页。同一关键词的原始结果/召回结果池缓存 5 分钟，
// 翻页与重搜直接切片复用，不再重复打 B站接口（既快又省请求，降低 412 风控概率）。
var SEARCH_PAGE_OUT = 45;                  // 每页返回条数
var SEARCH_SESSION_TTL = 5 * 60 * 1000;    // 搜索会话缓存时长
var SEARCH_MAX_RAW_PAGES = 4;              // 单关键词最多向后取几页原始结果


// ==================== 工具函数 ====================
function decodeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
    .trim();
}

function durationToSec(d) {
  if (typeof d === 'number' && isFinite(d)) return d;
  var parts = String(d || '').split(':').map(function (x) { return parseInt(x, 10) || 0; });
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parseInt(d, 10) || 0;
}

function asObject(data) {
  if (data && typeof data === 'object') return data;
  if (typeof data === 'string') { try { return JSON.parse(data); } catch (e) { return {}; } }
  return {};
}

function copyHeaders(base) {
  var h = {};
  for (var k in base) if (Object.prototype.hasOwnProperty.call(base, k)) h[k] = base[k];
  return h;
}

function hasText(s) { return typeof s === 'string' && s.trim().length > 0; }

// ==================== 净化：歌名提取 ====================
function cleanSongName(title, description) {
  // 1) 优先 description 第一行（常为「【Hi-Res】《歌名》- 歌手」）
  var descFirst = description ? String(description).split('\n')[0].trim() : '';
  var sources = [title, descFirst];

  for (var s = 0; s < sources.length; s++) {
    var t = decodeHtml(sources[s]);
    var book = t.match(/《([^》]{1,40})》/);
    if (book && book[1]) return book[1].trim(); // 书名号最可靠
  }

  var t = decodeHtml(title);
  var cover = t.split(/\s*(?:cover|ft\.?|feat\.?)\s*/i)[0]; // "xxx Cover 歌手" 取前半
  var cleaned = cover
    .replace(RE.decorate, ' ')
    .replace(RE.junkWord, ' ')
    .replace(/[-–—_|｜·:：!！?？。，,、~～\s]+/g, ' ')
    .trim();
  if (cleaned.length > 20) cleaned = cleaned.split(/\s+/).slice(0, 4).join(' ');
  return cleaned || t;
}

// 判断搜索词是否为"合集/场景/榜单"意图（区别于具体歌名）
function isCollectionQuery(query) {
  var q = String(query || '').trim();
  if (!q) return false;
  // 明确的歌名通常较短且不含场景词；命中场景词则视为合集意图
  return RE.collectionIntent.test(q);
}

// 判断是否为可播放的音乐视频（mode: 'single' 单曲 / 'collection' 合集 / 'entity' 作品定向）
function isMusicLike(title, description, duration, tags, mode, query) {
  var t = String(title || '');
  var tagStr = String(tags || '');
  var descStr = String(description || '');

  // 教程/制作/软件类 tag：任何模式都过滤
  if (/\b(教程|教学|制作|软件|插件|下载|安装)\b/.test(tagStr)) return false;

  if (mode === 'entity') {
    // v3.5 实体模式：先硬排除配音/鬼畜/解说/正片二创等，再要求明确音乐体裁信号
    if (RE.entityHardNon.test(t) || RE.entityHardNon.test(tagStr)) return false;
    var hasStrong = RE.strongMusic.test(t) || RE.strongMusic.test(tagStr) || RE.strongMusic.test(descStr);
    if (!hasStrong) {
      // 无强音乐体裁时，动画正片/连播/分集/修复等软性非音乐词直接排除
      if (RE.entitySoftNon.test(t) || RE.nonMusicStrict.test(t) || RE.nonMusicStrict.test(tagStr)) return false;
      if (!RE.broadMusic.test(t) && !RE.broadMusic.test(tagStr) && !RE.broadMusic.test(descStr)) return false;
    }
    if (!duration || duration < 30 || duration > 12 * 3600) return false;
    return true;
  }

  // 严格非音乐：单曲/合集模式都过滤
  if (RE.nonMusicStrict.test(t) || RE.nonMusicStrict.test(tagStr)) return false;
  // B站占位/凑数视频（UP主探索中、加载中、求三连等）
  if (/求三连|求关注|加载中|欢迎收看| Up主探索中|持续更新中/.test(t)) return false;

  if (mode === 'collection') {
    // 合集模式：放宽时长(30s–12h)、允许合集标题，但必须有音乐信号
    if (!duration || duration < 30 || duration > 12 * 3600) return false;
    var hasMusic = RE.musicSignal.test(t) || RE.musicSignal.test(tagStr) || RE.musicSignal.test(descStr);
    if (!hasMusic) return false;
    return true;
  }

  // 单曲模式：保持严格过滤
  if (RE.nonMusic.test(t)) return false;
  // v3.5：排除配音/鬼畜/解说/名场面，以及动画正片分集(带《》也不能放行)
  if (RE.entityHardNon.test(t)) return false;
  if (/第\s*\d+\s*[集话期]|连播|全集|全季|一集|看个爽|下饭|睡前|吃饭/.test(t)) return false;
  if (t.length > 28 && !/《[^》]+》/.test(t)) return false;
  if (RE.collection.test(t)) return false;
  if (!duration || duration < 45 || duration > 900) return false;
  // v3.5 正向音乐信号：标题不含明确音乐体裁时，歌名须与查询词高度吻合（即搜的就是这首歌）
  // 否则视为作品/动画正片，拦在定向召回之前（如「熊出没《吃水饺》」「喜羊羊全皮肤一览」）
  var hasGenre = RE.strongMusic.test(t) || RE.strongMusic.test(tagStr) || RE.strongMusic.test(descStr);
  if (!hasGenre) {
    var name = cleanSongName(t, descStr);
    var exact = query && (name === query || (name.indexOf(query) >= 0 && name.length <= query.length + 6));
    if (!exact) return false;
  }
  return true;
}

// 音质/体裁/相关度评分
function scoreItem(rawTitle, tags, songName, play, query, mode) {
  var score = 0;
  if (RE.hq.test(rawTitle) || (tags && /无损|Hi-Res|HIFI|高音质/.test(tags))) score += 30;
  if (RE.official.test(rawTitle)) score += 15;
  // v3.5 音乐体裁加权：主题曲/片头曲/片尾曲/插曲/OST/原声带优先靠前
  if (/主题曲|片头曲|主题歌|\bOP\b/i.test(rawTitle)) score += 28;
  if (/片尾曲|片尾歌|\bED\b/i.test(rawTitle)) score += 24;
  if (/插曲|OST|原声带?|配乐|BGM|纯音乐/i.test(rawTitle)) score += 26;
  if (/《[^》]{1,40}》/.test(rawTitle)) score += 10;
  if (mode === 'collection') {
    // 合集模式：音乐信号越强越优先，播放量加权更高
    var signalHits = (String(rawTitle).match(RE.musicSignal) || []).length +
      (String(tags || '').match(RE.musicSignal) || []).length;
    score += Math.min(20, signalHits * 4);
    if (/\d+\s*(首|曲|集|首经典)|TOP\s*\d|榜|精选|合集|歌单/i.test(rawTitle)) score += 15;
    score += Math.min(20, Math.floor((parseInt(play, 10) || 0) / 50000));
  } else {
    var isClean = rawTitle.length <= songName.length + 6;
    if (isClean) score += 12;
    if (isClean && RE.live.test(rawTitle)) score += 8;
    score += Math.min(10, Math.floor((parseInt(play, 10) || 0) / 100000));
    // 实体/单曲模式：短视频片段(1分内)适度降权，减少"片头播放10秒"之类凑数结果
    if (mode === 'entity' && /纯音乐|原声|配乐|BGM/i.test(rawTitle)) score += 6;
  }
  if (query && rawTitle.indexOf(query) >= 0) score += 10;
  return score;
}

// ==================== 请求入口（立即发出，无串行节流）====================
// v3.4 关键修复：移除 v3.2/v3.3 的串行节流队列。
// 原因：APP 点一首歌会等待"整个队列"解析完才开始播放（PlayerProvider.prepareQueue），
// 而串行节流把每个请求强制间隔 450ms，导致点一首歌要排队十几秒才响——
// 这正是"点了没反应、第一首最后才突然播"的根因。
// 实测（2026-12-21）：带正确 buvid3 cookie + 桌面 UA 时，40 个并发请求零风控、0.3s 完成，
// 证明 B站 playurl 并不按请求频率拦截（真正的风控因素是 UA，已在 APP 侧修复）。
// 因此这里直接发请求，恢复"点击即播"；风控识别/退避重试/熔断仍保留作为兜底。
function sleep(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

// 直接发请求，不做任何排队/等待（恢复点击即播）。
// 在途去重：APP 并发解析整队列时，多首歌可能指向同一 bvid+cid，
// 合并为同一个 Promise，既减少冗余请求又不引入延迟（命中者立即拿到同一个结果）。
var _inflight = {};
function throttledGet(url, config) {
  var params = (config && config.params) || {};
  // 用稳定的关键参数拼 key（headers 每次新建，不入 key）
  var key = url + '|' + (params.bvid || '') + '|' + (params.cid || '') + '|' + (params.keyword || '') + '|' + (params.page || '');
  var hit = _inflight[key];
  if (hit) return hit;
  var task = httpGet(url, config);
  _inflight[key] = task;
  var done = function () { if (_inflight[key] === task) delete _inflight[key]; };
  task.then(done, done);
  return task;
}

// ==================== 风控识别 + 熔断（v4.1）====================
// B站风控有两种形态：HTTP 412 或 HTTP 200 + body code 为负。
var RISK_CODES = { '-412': 1, '-403': 1, '-352': 1, '-509': 1, '-799': 1 };
var _riskStreak = 0;        // 连续风控计数
var _circuitUntil = 0;      // 熔断截止时间（时间戳）
var _circuitLevel = 0;      // 熔断档位（决定冷却时长）

// 恢复上次的冷静期：风控期间重启 App 不应该重新撞墙
(function restoreCircuit() {
  var raw = readStore('bili_circuit_v1');
  if (!raw) return;
  try {
    var saved = JSON.parse(raw);
    if (saved && Number(saved.until) > Date.now()) {
      _circuitUntil = Number(saved.until);
      _circuitLevel = Number(saved.level) || 1;
    }
  } catch (e) { /* 忽略 */ }
})();
function persistCircuit() {
  if (_circuitUntil > Date.now()) {
    writeStore('bili_circuit_v1', JSON.stringify({ until: _circuitUntil, level: _circuitLevel }));
  } else {
    removeStore('bili_circuit_v1');
  }
}

function isRiskResponse(res) {
  if (!res) return false;
  if (res.status === 412 || res.status === 429) return true;
  var code = (res && res.data && typeof res.data === 'object') ? res.data.code : undefined;
  return RISK_CODES[String(code)] === 1;
}
function isRiskError(err) {
  if (!err) return false;
  var st = (err.response && err.response.status) || err.status;
  if (st === 412 || st === 429) return true;
  var code = (err.response && err.response.data && err.response.data.code);
  return RISK_CODES[String(code)] === 1;
}
function circuitOpen() { return Date.now() < _circuitUntil; }
function circuitWaitSec() { return Math.max(1, Math.ceil((_circuitUntil - Date.now()) / 1000)); }
function circuitError() {
  var err = new Error('B站风控冷却中，请 ' + circuitWaitSec() + ' 秒后再试');
  err.code = 'CIRCUIT';
  return err;
}
function riskError(status) {
  var err = new Error('B站风控拦截(' + (status || 412) + ')，请稍后再试');
  err.code = 'RISK';
  return err;
}
function noteRisk() {
  _riskStreak++;
  if (_riskStreak >= CIRCUIT_FAILS) {
    _riskStreak = 0;
    var ms = CIRCUIT_LEVELS[Math.min(_circuitLevel, CIRCUIT_LEVELS.length - 1)];
    _circuitUntil = Date.now() + ms;
    _circuitLevel++;
    persistCircuit();
    // 风控后旧指纹已被标记，丢弃它，等冷静期结束用新的 buvid3 重试
    dropCookie();
    console.warn('[yuune.bilibili] 触发 B站风控，进入冷却 ' + Math.round(ms / 1000) + 's（第 ' + _circuitLevel + ' 档）');
  }
}
function noteSuccess() {
  _riskStreak = 0;
  if (_circuitLevel !== 0 || _circuitUntil !== 0) {
    _circuitLevel = 0;
    _circuitUntil = 0;
    persistCircuit();
  }
}

// ==================== 请求限速（最小间隔，避免瞬时并发撞风控）====================
var _lastRequestAt = 0;
var _rateChain = Promise.resolve();
function rateLimit() {
  var task = _rateChain.then(function () {
    var wait = _lastRequestAt + MIN_REQUEST_GAP_MS - Date.now();
    if (wait < 0) wait = 0;
    _lastRequestAt = Date.now() + wait;
    return wait > 0 ? sleep(wait) : null;
  });
  _rateChain = task.then(function () {}, function () {});
  return task;
}

// ==================== Cookie（buvid3 长期复用并落盘）====================
var cookieString = '';
var cookieReady = null;
var cookieFetchedAt = 0;
var cookieFailAt = 0;

(function restoreCookie() {
  var raw = readStore('bili_cookie_v1');
  if (!raw) return;
  try {
    var saved = JSON.parse(raw);
    if (saved && saved.cookie && saved.at && Date.now() - saved.at < COOKIE_TTL) {
      cookieString = String(saved.cookie);
      cookieFetchedAt = Number(saved.at);
    }
  } catch (e) { /* 忽略 */ }
})();
function dropCookie() {
  cookieString = '';
  cookieReady = null;
  cookieFetchedAt = 0;
  removeStore('bili_cookie_v1');
}

function fetchCookie() {
  // 走统一请求入口（含在途去重），避免 cookie 探测重复发请求
  return throttledGet(API.cookie, {
    headers: { 'User-Agent': UA, Referer: 'https://www.bilibili.com/', Origin: 'https://www.bilibili.com' },
    validateStatus: function () { return true; },
  })
    .then(function (res) {
      var d = (res && res.data && res.data.data) || {};
      var parts = [];
      if (d.b_3) parts.push('buvid3=' + d.b_3);
      if (d.b_4) parts.push('buvid4=' + d.b_4);
      if (!parts.length) {
        // spi 被风控或返回异常：不缓存空结果，但短期不再重复探测
        cookieFailAt = Date.now();
        cookieReady = null;
        return cookieString;
      }
      parts.push('b_nut=' + Math.floor(Date.now() / 1000));
      cookieString = parts.join('; ');
      cookieFetchedAt = Date.now();
      cookieFailAt = 0;
      writeStore('bili_cookie_v1', JSON.stringify({ cookie: cookieString, at: cookieFetchedAt }));
      return cookieString;
    })
    .catch(function () {
      cookieFailAt = Date.now();
      cookieReady = null;
      return cookieString;
    });
}
function ensureCookie() {
  // 指纹约 1 年有效，6 小时内复用，不做无谓请求
  if (cookieString && Date.now() - cookieFetchedAt < COOKIE_TTL) return Promise.resolve(cookieString);
  // 探测失败后 60s 内不再重复探测，避免 spi 接口也进入风控
  if (cookieFailAt && Date.now() - cookieFailAt < 60 * 1000) return Promise.resolve(cookieString);
  if (!cookieReady) {
    cookieReady = fetchCookie().then(function (c) {
      if (!c) cookieReady = null;
      return c;
    });
  }
  return cookieReady;
}
function withCookie(base) {
  var h = copyHeaders(base);
  if (cookieString) h.Cookie = cookieString;
  return h;
}

// 统一 B站请求入口：validateStatus 放行 + 412 立即失败 + 熔断 + 最小间隔限速
// retry=false 用于 cookie 探测等轻量请求，避免自我递归。
async function biliGet(url, params, baseHeaders, retry) {
  if (circuitOpen()) throw circuitError();
  // 确保指纹 cookie 就绪（直接点歌、未先搜索的场景）
  await ensureCookie();
  var config = {
    headers: withCookie(baseHeaders),
    params: params,
    // 放行所有 HTTP 状态码，让 412 也能被识别为风控信号
    validateStatus: function () { return true; },
  };
  var attempts = retry === false ? 1 : (MAX_RETRY + 1);
  var lastErr = null;
  for (var i = 0; i < attempts; i++) {
    if (circuitOpen()) throw circuitError();
    await rateLimit();
    try {
      var res = await throttledGet(url, config);
      if (isRiskResponse(res)) {
        noteRisk();
        // 412/429 风控：直接失败，不重试不等待（继续打只会加重风控）
        throw riskError(res.status || (res.data && res.data.code));
      }
      noteSuccess();
      return res;
    } catch (e) {
      if (e && (e.code === 'CIRCUIT' || e.code === 'RISK')) throw e;
      if (isRiskError(e) || isRiskResponse(e && e.response)) {
        noteRisk();
        throw riskError(412);
      }
      lastErr = e;
    }
    if (i < attempts - 1) {
      await sleep(RETRY_BASE_MS * (1 << i));
    } else {
      throw lastErr || new Error('请求失败');
    }
  }
  throw lastErr || new Error('请求失败');
}

// ==================== 搜索 ====================
function formatItem(r, query, mode) {
  var bvid = r.bvid || (r.aid ? String(r.aid) : '');
  if (!bvid) return null;
  var rawTitle = decodeHtml(r.title);
  var desc = r.description || '';
  var tags = r.tag || '';
  var dur = durationToSec(r.duration);
  if (!isMusicLike(rawTitle, desc, dur, tags, mode, query)) return null;
  // 实体模式：定向召回的条目必须与查询词相关，避免「晴天」带出无关原声带
  if (mode === 'entity' && query) {
    var related = rawTitle.indexOf(query) >= 0 || tags.indexOf(query) >= 0 || desc.indexOf(query) >= 0;
    if (!related) return null;
  }

  var pic = r.pic || '';
  if (pic.indexOf('//') === 0) pic = 'https:' + pic;
  var songName = cleanSongName(rawTitle, desc);
  var play = parseInt(r.play || (r.stat && r.stat.view), 10) || 0;
  // 合集模式：用原始标题做轻度清洗（去【】修饰/emoji），保留"2018热歌合集"完整语义
  var displayTitle = mode === 'collection'
    ? rawTitle.replace(RE.decorate, ' ').replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40)
    : songName;
  return {
    id: String(bvid),
    bvid: r.bvid || '',
    aid: r.aid || '',
    title: displayTitle,
    artist: r.author || (r.owner && r.owner.name) || 'B站UP主',
    album: displayTitle,
    artwork: pic,
    duration: dur * 1000,
    rawTitle: rawTitle,
    description: String(desc).slice(0, 200),
    tags: tags,
    playCount: play,
    pubDate: r.pubdate || 0,
    _cid: r.cid || '',
    _isCollection: mode !== 'single' && dur > 900,
    _score: scoreItem(rawTitle, tags, songName, play, query, mode),
  };
}

// 把多P合集展开成多首单曲：每个分P用 part 做歌名、真实时长、cid 做标识。
// 返回展开后的数组；若不是多P合集则返回空数组。
async function expandCollection(base, bvid, mode, query) {
  var pages = await getPages(bvid);
  if (pages.length <= 1) return []; // 单P长视频：保持原样，不展开
  var limit = Math.min(pages.length, COLLECTION_EXPAND_MAX);
  var out = [];
  // 实体模式：合集父标题或分P名必须与查询词相关，防止无关全集/原声带被展开灌入
  var parentRelated = !query || String(base.rawTitle || '').indexOf(query) >= 0;
  for (var i = 0; i < limit; i++) {
    var pg = pages[i];
    var partName = decodeHtml(pg.part || ('P' + (i + 1)));
    // 实体模式下跳过分P里的配音/花絮/解说等非音乐内容
    if (mode === 'entity' && RE.entityHardNon.test(partName)) continue;
    if (mode === 'entity' && query && !parentRelated && partName.indexOf(query) < 0) continue;
    // 去掉常见的前导序号和书名号，如 "01.《慌啥子嘛》" → "慌啥子嘛"
    var cleaned = partName
      .replace(/^\s*\d+\s*[.、．)）:：-]?\s*/, '')
      .replace(RE.decorate, ' ')
      .replace(/《([^》]{1,40})》/g, '$1')   // 书名号取内容
      .replace(/^\s*[.、．)）:：-]\s*/, '')  // 去残留分隔符
      .replace(/\s+/g, ' ')
      .trim();
    var songName = cleaned || partName;
    var realDur = parseInt(pg.duration, 10) || 0;
    if (realDur < 30) continue; // 过短的非歌曲片段跳过
    out.push({
      id: String(bvid) + '#' + pg.cid,        // 唯一 id：bvid + 分P cid
      bvid: bvid,
      aid: base.aid || '',
      cid: pg.cid,                             // 直接带 cid，getCid 会优先使用
      title: songName,
      artist: base.artist,
      album: base.album,
      artwork: base.artwork,
      duration: realDur * 1000,               // 真实分P时长（关键修复点）
      rawTitle: partName,
      description: base.description,
      tags: base.tags,
      playCount: base.playCount,
      pubDate: base.pubDate,
      _cid: pg.cid,
      _isCollection: true,
      _part: i + 1,
      _score: base._score + 1,                 // 展开项略优先，排在合集标题前
    });
  }
  return out;
}

// 原始结果按"单曲模式"快筛后的可用音乐数量：
// 数量少说明搜的是"作品/IP 名"（如「熊出没」「喜羊羊」），默认排序里几乎全是正片/鬼畜，需定向召回。
function countSingleHits(list, q) {
  var hits = 0;
  for (var i = 0; i < list.length; i++) {
    var r = list[i];
    if (isMusicLike(decodeHtml(r.title), r.description || '', durationToSec(r.duration), r.tag || '', 'single', q)) hits++;
  }
  return hits;
}

// 精确歌名命中数：清洗后的歌名直接等于查询词（如搜「晴天」出来多条《晴天》），
// 说明用户搜的就是具体歌名，无需实体定向召回（避免带出无关原声带合集）。
function countExactSongHits(list, q) {
  var hits = 0;
  for (var i = 0; i < list.length; i++) {
    var r = list[i];
    var title = decodeHtml(r.title);
    if (!isMusicLike(title, r.description || '', durationToSec(r.duration), r.tag || '', 'single', q)) continue;
    if (cleanSongName(title, r.description || '') === q) hits++;
  }
  return hits;
}

// 并发发起「关键词 + 体裁词」定向检索，汇总原始条目（失败路静默忽略）
async function entitySupplement(q, p) {
  var tasks = ENTITY_SUFFIXES.map(function (suffix) {
    return biliGet(API.search, {
      search_type: 'video', keyword: q + ' ' + suffix, page: p,
      page_size: PAGE_SIZE, order: 'totalrank', platform: 'pc', highlight: 0,
    }, H.search, true).then(function (r) {
      return ((r && r.data && r.data.data) || {}).result || [];
    }).catch(function () { return []; });
  });
  var groups = await Promise.all(tasks);
  var merged = [];
  for (var i = 0; i < groups.length; i++) merged = merged.concat(groups[i]);
  return merged;
}

async function fetchSearchPool(query, page, type) {
  await ensureCookie();
  var q = String(query || '').trim();
  var p = page || 1;
  var mode = isCollectionQuery(q) ? 'collection' : 'single';
  var res = await biliGet(API.search, {
    search_type: 'video', keyword: query, page: p,
    page_size: PAGE_SIZE, order: 'totalrank', platform: 'pc', highlight: 0,
  }, H.search, true);
  var list = ((res && res.data && res.data.data) || {}).result || [];

  // v3.5 自适应定向召回：单曲模式下若原始结果可用音乐过少，
  // 说明搜的是"作品/IP 名"而非具体歌名，并发追加主题曲/片尾曲/插曲/OST/歌曲多路检索。
  var entityMode = false;
  var rawPool = list;
  if (mode === 'single' &&
      countExactSongHits(list, q) < 2 &&
      countSingleHits(list, q) < ENTITY_SINGLE_HITS_MIN) {
    entityMode = true;
    rawPool = list.concat(await entitySupplement(q, p));
  }
  var activeMode = entityMode ? 'entity' : mode;

  // 第一遍：格式化 + 跨路去重 + 评分排序（不触发任何额外请求）
  var candidates = [];
  var seenBvid = {};
  for (var i = 0; i < rawPool.length; i++) {
    var item = formatItem(rawPool[i], q, activeMode);
    if (!item) continue;
    var dedupKey = item.bvid + '|' + (item._cid || '');
    if (seenBvid[dedupKey]) continue;
    seenBvid[dedupKey] = 1;
    candidates.push(item);
  }
  candidates.sort(function (a, b) { return b._score - a._score; });
  if (entityMode && candidates.length > ENTITY_RETURN_MAX) {
    candidates = candidates.slice(0, ENTITY_RETURN_MAX);
  }

  // 第二遍：只对评分最高的前 N 个"疑似多P合集"展开，把整张主题曲/原声带歌单拆成单曲。
  // 展开失败的合集回退为原条目。v4.2 起合集展开 2 路并发（仍受请求限速约束），
  // 把多轮串行 RTT 压缩为并行等待，首屏搜索更快。
  var expandTop = entityMode ? ENTITY_EXPAND_TOP : COLLECTION_EXPAND_TOP;
  var expandTargets = [];
  for (var e0 = 0; e0 < candidates.length && expandTargets.length < expandTop; e0++) {
    var cand0 = candidates[e0];
    if (cand0.duration / 1000 >= COLLECTION_EXPAND_MIN_SEC && cand0.bvid) {
      expandTargets.push(e0);
    }
  }
  var expandMap = {};
  if (expandTargets.length) {
    var expandCursor = 0;
    var expandWorker = async function () {
      while (expandCursor < expandTargets.length) {
        var targetIndex = expandTargets[expandCursor++];
        var target = candidates[targetIndex];
        try {
          var expandedList = await expandCollection(target, target.bvid, activeMode, q);
          if (expandedList && expandedList.length) expandMap[targetIndex] = expandedList;
        } catch (e) {
          // 展开失败（风控/网络）则回退为原条目，不影响搜索
        }
      }
    };
    await Promise.all([expandWorker(), expandWorker()]);
  }
  var out = [];
  var seenId = {};
  for (var j = 0; j < candidates.length; j++) {
    var c = candidates[j];
    var expanded = expandMap[j];
    if (expanded && expanded.length) {
      for (var k = 0; k < expanded.length; k++) {
        if (seenId[expanded[k].id]) continue;
        seenId[expanded[k].id] = 1;
        out.push(expanded[k]);
      }
      continue; // 展开成功则不再加入合集总条目本身
    }
    if (seenId[c.id]) continue;
    seenId[c.id] = 1;
    out.push(c);
  }
  out.sort(function (a, b) { return b._score - a._score; });
  // 实体模式按歌名去重（同一首主题曲常出现在多个合集/多个UP的搬运里），保留评分最高的一条
  if (entityMode) {
    var seenTitle = {};
    var unique = [];
    for (var m = 0; m < out.length; m++) {
      var tkey = String(out[m].title || '').toLowerCase().replace(/\s+/g, '');
      if (tkey && seenTitle[tkey]) continue;
      if (tkey) seenTitle[tkey] = 1;
      unique.push(out[m]);
    }
    out = unique;
  }
  return { items: out, rawCount: rawPool.length };
}

// 对外搜索入口：按页返回（每页 45 条），内部按关键词缓存结果池。
// App 首屏只拉第 1 页，用户下滑时再取第 2、3… 页；池子里已有时直接切片零请求。
async function search(query, page, type) {
  await ensureCookie();
  var q = String(query || '').trim();
  var p = Math.max(1, parseInt(page, 10) || 1);
  var key = q.toLowerCase() + '|' + (type || 'music');
  var session = searchSessions.get(key);
  if (!session) {
    session = { pool: [], seen: {}, nextRawPage: 1, exhausted: false };
    searchSessions.set(key, session);
  }
  var need = p * SEARCH_PAGE_OUT;
  var loops = 0;
  while (
    session.pool.length < need &&
    !session.exhausted &&
    session.nextRawPage <= SEARCH_MAX_RAW_PAGES &&
    loops < SEARCH_MAX_RAW_PAGES
  ) {
    loops++;
    var rawPage = session.nextRawPage;
    var pack;
    try {
      pack = await fetchSearchPool(q, rawPage, type);
    } catch (e) {
      // 请求失败不推进页码：用户重试/加载更多时重新取这一页
      session.nextRawPage = rawPage;
      throw e;
    }
    session.nextRawPage = rawPage + 1;
    var chunk = (pack && pack.items) || [];
    if (!pack || !pack.rawCount) {
      session.exhausted = true;
    }
    for (var i = 0; i < chunk.length; i++) {
      var item = chunk[i];
      if (!item || session.seen[item.id]) continue;
      session.seen[item.id] = 1;
      session.pool.push(item);
    }
    // 结果池达到上限后停止继续取页；剩余需求下次翻页再算
    if (session.nextRawPage > SEARCH_MAX_RAW_PAGES) session.exhausted = true;
  }
  return session.pool.slice((p - 1) * SEARCH_PAGE_OUT, p * SEARCH_PAGE_OUT);
}

// ==================== 分P列表（合集展开用）====================
// 返回 bvid 的分P数组（element: {cid, page, part, duration}），带缓存。
async function getPages(bvid) {
  if (!bvid) return [];
  var cached = pageCache.get(bvid);
  if (cached) return cached;
  var res = await biliGet(API.pagelist, { bvid: bvid, jsonp: 'jsonp' }, H.play);
  var pages = (res && res.data && res.data.data) || [];
  if (pages.length) pageCache.set(bvid, pages);
  return pages;
}

// ==================== 播放地址 ====================
async function getCid(item) {
  if (item.cid) return item.cid;
  if (item._cid) return item._cid;
  var key = item.bvid || item.id;
  var cached = cidCache.get(key);
  if (cached) return cached;

  var bvid = item.bvid || (String(item.id || '').indexOf('BV') === 0 ? item.id : '');
  var cid = '';
  if (bvid) {
    var res = await biliGet(API.pagelist, { bvid: bvid, jsonp: 'jsonp' }, H.play);
    var pages = (res && res.data && res.data.data) || [];
    if (pages.length) cid = pages[0].cid;
  }
  if (!cid && item.aid) {
    var res2 = await biliGet(API.pagelist, { aid: item.aid, jsonp: 'jsonp' }, H.play);
    var p2 = (res2 && res2.data && res2.data.data) || [];
    if (p2.length) cid = p2[0].cid;
  }
  if (cid) cidCache.set(key, cid);
  return cid;
}

async function getMediaSource(musicItem, quality) {
  var bvid = musicItem.bvid || (String(musicItem.id || '').indexOf('BV') === 0 ? musicItem.id : '');
  var cid = await getCid(musicItem);
  if (!cid || !bvid) return null;

  // 播放地址缓存：同一 bvid+cid 在 30 分钟内直接复用，零请求
  var cacheKey = bvid + '|' + cid;
  var cached = mediaCache.get(cacheKey);
  if (cached) return cached;

  var res = await biliGet(API.playurl, {
    bvid: bvid, cid: cid, qn: 16, fnval: 16, fnver: 0, fourk: 0,
  }, H.play, true);
  var data = (res && res.data && res.data.data) || {};
  var url = '';

  // 优先 dash 纯音频流，选最高码率；backup_url 兜底
  var audios = (data.dash || {}).audio || [];
  if (audios.length) {
    var best = audios[0];
    for (var i = 1; i < audios.length; i++) {
      if ((audios[i].id || 0) > (best.id || 0)) best = audios[i];
    }
    url = best.baseUrl || best.base_url || '';
    if (!url && best.backup_url && best.backup_url.length) url = best.backup_url[0];
  }
  if (!url) { // 回退 durl（音视频合流）
    var durl = data.durl || [];
    if (durl.length) {
      url = durl[0].url || '';
      if (!url && durl[0].backup_url && durl[0].backup_url.length) url = durl[0].backup_url[0];
    }
  }
  if (!url) return null;

  var source = { url: url, headers: { Referer: 'https://www.bilibili.com/video/' + bvid, 'User-Agent': UA } };
  mediaCache.set(cacheKey, source);
  saveMediaCache();
  return source;
}

// ==================== 歌词三源融合 ====================
function titleSimilar(a, b) {
  var norm = function (s) {
    return String(s || '').toLowerCase()
      .replace(/[\s()（）[\]【】\-—_:：,.，。!！?？'"]/g, '')
      .replace(/feat.*|ft.*|cover.*|翻唱.*|现场.*|live.*/i, '');
  };
  var x = norm(a), y = norm(b);
  if (!x || !y) return false;
  if (x === y) return true;
  if (x.length >= 2 && y.indexOf(x) >= 0) return true;
  if (y.length >= 2 && x.indexOf(y) >= 0) return true;
  return false;
}

function lrcTitle(lrc) {
  var m = RE.lrcTi.exec(String(lrc || ''));
  return m ? m[1].trim() : '';
}

function validLrc(lrc, title, name) {
  return hasText(lrc) && titleSimilar(lrcTitle(lrc) || title, name);
}

async function lyricFromNetease(name) {
  try {
    var res = await httpGet(API.neteaseSearch, {
      headers: H.netease, params: { s: name, limit: 8, type: 1, offset: 0 },
    });
    var songs = ((asObject(res && res.data).result || {}).songs) || [];
    var picked = null;
    for (var i = 0; i < songs.length; i++) {
      if (titleSimilar(songs[i].name, name)) { picked = songs[i]; break; }
    }
    if (picked && picked.id) {
      var lr = await httpGet(API.neteaseLyric, {
        headers: H.netease, params: { id: picked.id, lv: 1, kv: 1, tv: -1 },
      });
      var ld = asObject(lr && lr.data);
      var lrc = (ld.lrc && ld.lrc.lyric) || '';
      if (validLrc(lrc, picked.name, name)) {
        return { lyric: lrc, trans: (ld.tlyric && ld.tlyric.lyric) || '' };
      }
    }
  } catch (e) { /* 下一源 */ }
  return null;
}

async function lyricFromKugou(name) {
  try {
    var res = await httpGet(API.kugouSearch, {
      headers: H.kugou,
      params: { keyword: name, page: 1, pagesize: 5, platform: 'WebFilter', format: 'json' },
    });
    var lists = ((asObject(res && res.data).data || {}).lists) || [];
    var picked = null;
    for (var i = 0; i < lists.length; i++) {
      if (titleSimilar(lists[i].SongName, name)) { picked = lists[i]; break; }
    }
    if (picked && picked.FileHash) {
      var durMs = (parseInt(picked.Duration, 10) || 200) * 1000;
      var lr = await httpGet(API.kugouLyric, {
        headers: H.kugouLyric, params: { cmd: 100, hash: picked.FileHash, timelength: durMs },
      });
      var lrc = typeof (lr && lr.data) === 'string' ? lr.data.replace(/^\uFEFF/, '') : '';
      if (validLrc(lrc, picked.SongName, name)) return { lyric: lrc, trans: '' };
    }
  } catch (e) { /* 下一源 */ }
  return null;
}

async function lyricFromLrclib(name, artist) {
  try {
    var res = await httpGet(API.lrclib, {
      headers: H.lrclib, params: { track_name: name, artist_name: artist },
    });
    var arr = asObject(res && res.data);
    for (var i = 0; i < (Array.isArray(arr) ? arr.length : 0); i++) {
      if (titleSimilar(arr[i].trackName, name)) {
        var plain = arr[i].plainLyrics || '';
        if (hasText(plain)) return { lyric: plain, trans: arr[i].syncedLyrics || '' };
      }
    }
  } catch (e) { /* 静默 */ }
  return null;
}

async function getLyric(musicItem) {
  var name = String(musicItem.title || cleanSongName(musicItem.rawTitle || '') || '').trim();
  if (!name) return { lyric: '' };
  var cached = lyricCache.get(name);
  if (cached !== undefined) return cached;

  // 三源并发，谁先返回有效歌词就用谁
  var tasks = [lyricFromNetease(name), lyricFromKugou(name), lyricFromLrclib(name, musicItem.artist || '')];
  var result = { lyric: '' };
  try {
    var results = await Promise.all(tasks.map(function (p) { return p.catch(function () { return null; }); }));
    for (var i = 0; i < results.length; i++) {
      if (results[i] && hasText(results[i].lyric)) { result = results[i]; break; }
    }
  } catch (e) { /* 兜底 */ }
  lyricCache.set(name, result); // 空结果也缓存，避免重复请求
  return result;
}


  // ==================== YSP 音源注册 ====================
  yuune.defineSource({
    id: 'yuune.bilibili',
    name: 'B站免费音源',
    version: '4.2.0',
    author: '予音原生音源',
    description: 'B站翻唱/AI/无损音乐 + 作品主题曲/片尾曲/插曲/OST 定向召回 · 多P合集展开 · 三源歌词 · 原生并发点击即播',
    search: search,
    resolve: function (musicItem, quality) {
      return getMediaSource(musicItem, quality);
    },
    lyrics: function (musicItem) {
      return getLyric(musicItem).then(function (result) {
        return result && result.lyric ? result.lyric : '';
      });
    },
  });
})(window.yuune);
