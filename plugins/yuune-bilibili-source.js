/**
 * 予音原生音源 · B站免费音源 (YSP v1 · Yuune Source Protocol)
 * ==================================================================
 * 第一方音源，运行于予音自有音源运行时，不依赖 MusicFree 或任何第三方插件规范。
 *
 * 契约：yuune.defineSource({ id, name, version, search, resolve, lyrics, collection })
 * 能力：
 *  - 搜索：智能三模式（具体歌名 / 作品IP 定向召回 / 榜单场景合集），
 *    正向音乐体裁过滤 + 体裁加权排序 + 歌名去重；合集只返回一行，不展开占位。
 *  - 合集：collection(bvid) 返回该视频的全部分P曲目，供 App 二级合集页展示。
 *  - 播放：dash 纯音频直链 + Referer / User-Agent 透传，30min 地址缓存。
 *  - 歌词：网易云 → 酷狗 → LRCLIB 三源融合 + 标题相似度校验 + LRU 缓存。
 *  - 网络：直接调用 yuune.http 原生桥接；WBI 签名搜索 + 全链路串行调度 + 自适应限速，降低 412 风险。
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
  nav: 'https://api.bilibili.com/x/web-interface/nav',
  search: 'https://api.bilibili.com/x/web-interface/search/type',
  wbiSearch: 'https://api.bilibili.com/x/web-interface/wbi/search/type',
  pagelist: 'https://api.bilibili.com/x/player/pagelist',
  playurl: 'https://api.bilibili.com/x/player/playurl',
  neteaseSearch: 'https://music.163.com/api/search/get/web',
  neteaseLyric: 'https://music.163.com/api/song/lyric',
  kugouSearch: 'https://songsearch.kugou.com/song_search_v2',
  kugouLyric: 'https://m.kugou.com/app/i/krc.php',
  lrclib: 'https://lrclib.net/api/search',
};

var H_COMMON = { Accept: 'application/json, text/plain, */*', 'Accept-Language': 'zh-CN,zh;q=0.9' };
var H = {
  // 站点接口（spi / nav）：与官网首页的 XHR 请求头一致
  site: { 'User-Agent': UA, Accept: H_COMMON.Accept, 'Accept-Language': H_COMMON['Accept-Language'], Referer: 'https://www.bilibili.com/', Origin: 'https://www.bilibili.com' },
  // 搜索：与网页端 search.bilibili.com 发起的同源搜索请求一致
  search: { 'User-Agent': UA, Accept: H_COMMON.Accept, 'Accept-Language': H_COMMON['Accept-Language'], Referer: 'https://search.bilibili.com/', Origin: 'https://search.bilibili.com' },
  play: { 'User-Agent': UA, Accept: H_COMMON.Accept, 'Accept-Language': H_COMMON['Accept-Language'], Referer: 'https://www.bilibili.com/', Origin: 'https://www.bilibili.com' },
  netease: { 'User-Agent': UA, Referer: 'https://music.163.com/' },
  kugou: { 'User-Agent': UA, Referer: 'https://www.kugou.com/' },
  kugouLyric: { 'User-Agent': UA_KUGOU_LYRIC, Referer: 'https://m.kugou.com/' },
  lrclib: { 'User-Agent': UA },
};

var PAGE_SIZE = 50;              // B站搜索支持 page_size=50，一次请求即可填满首屏
var CACHE_TTL = 10 * 60 * 1000; // 通用缓存 10 分钟
var LYRIC_CACHE_MAX = 60;
var CID_CACHE_MAX = 200;
var MEDIA_TTL = 30 * 60 * 1000; // 播放地址缓存 30 分钟（B站 dash 链接约 2 小时有效）
var MEDIA_CACHE_MAX = 200;

// ===== 请求节奏与风控恢复（v4.4）=====
// 风控是服务端按「请求量 × 频率 × 请求特征 × 指纹」综合判定的，任何客户端都无法保证永不触发。
// 工程上能做且有效的是：把请求量压到接近正常用户、特征贴近网页端、被限流时立刻降速而不是硬撞。
//  1) 搜索 page_size=50 一次填满首屏，下滑才懒加载下一页；WBI 签名（wts + w_rid）+ buvid 指纹；
//  2) 所有 B站请求（含 spi / nav / 搜索 / 分P / 播放地址）走同一串行调度器 + 自适应间隔；
//  3) 命中 412/429：换新指纹 + 退避重试（最多 2 次），同时整体放慢节奏；连续成功后逐步恢复；
//  4) 不做长时间全局熔断，避免「一次风控导致几分钟不能用」。
var GAP_SEARCH_MS = 280;         // 搜索 / 分P 等接口的基础最小间隔（约 3.5 请求/秒）
var GAP_PLAY_MS = 170;           // 播放地址 / cid 解析（点歌要快，可稍密）
var RETRY_BASE_MS = 800;         // 网络抖动退避基数
var COOKIE_TTL = 6 * 60 * 60 * 1000; // buvid3 指纹复用 6 小时
var WBI_TTL = 12 * 60 * 60 * 1000;   // WBI 密钥缓存 12 小时
var RISK_RETRY_DELAYS = [900, 1800]; // 412 后换指纹 + 重新签名的退避间隔（最多 2 次）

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
  // 红线：有声书 / 广播剧 / 播客等有声内容不是歌曲（喜马拉雅等来源的转载分集是换源搜索最大干扰项）
  audioBook: /(有声书|广播剧|播客|听书|评书|喜马拉雅|小说|演播|懒人畅听|蜻蜓\s*fm)/i,
  // 分集编号（「121集」「第47话」「第12章」）是连载内容特征，歌曲标题不会这样写
  episodeNo: /\d{1,4}\s*集|第\s*\d{1,4}\s*[章话回]/,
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
var pageCache = LRU(CID_CACHE_MAX);   // bvid → 分P列表（合集页用），命中零请求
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
var _cidSaveAt = 0;
function saveCidCache() {
  if (Date.now() - _cidSaveAt < 1200) return;
  _cidSaveAt = Date.now();
  try {
    writeStore('bili_cid_v1', JSON.stringify(cidCache.entries().slice(-120)));
  } catch (e) { /* 忽略 */ }
}
(function restoreCidCache() {
  var raw = readStore('bili_cid_v1');
  if (!raw) return;
  try {
    var arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return;
    for (var i = 0; i < arr.length; i++) {
      var row = arr[i];
      if (!row || !row.key || !row.val) continue;
      if (Date.now() - (row.t || 0) >= CACHE_TTL) continue;
      cidCache.set(String(row.key), String(row.val));
    }
  } catch (e) { /* 忽略 */ }
})();

var _mediaSaveAt = 0;
function saveMediaCache() {
  if (Date.now() - _mediaSaveAt < 800) return; // 批量解析时最多每 0.8s 落盘一次
  _mediaSaveAt = Date.now();
  try {
    writeStore('bili_media_v1', JSON.stringify(mediaCache.entries().slice(-80)));
  } catch (e) { /* 忽略 */ }
}

// 合集：搜索只标记不展开，点击后由 collection(bvid) 拉取全部分P（App 二级合集页）
var COLLECTION_HINT_SEC = 10 * 60;         // 时长超过 10 分钟视为疑似合集
var COLLECTION_MAX = 300;                  // 合集页最多展示的分P数

// v3.5 实体(IP/作品)定向召回：
// 搜「熊出没」这类作品名时，B站默认排序几乎全是动画正片/鬼畜/配音，音乐占比极低。
// 当原始结果音乐占比低于阈值时，并发追加「关键词 + 音乐体裁词」多路检索，
// 把主题曲/片头曲/片尾曲/插曲/OST/原声带捞回来，再统一按强体裁过滤与加权排序。
var ENTITY_SINGLE_HITS_MIN = 8;            // 原始结果可用单曲少于此数 → 触发定向多路召回
var ENTITY_SUFFIXES = ['主题曲', '片尾曲', '插曲', 'OST']; // 定向召回体裁词（串行排队，不并发）
var ENTITY_RETURN_MAX = 120;               // 实体模式结果上限，避免召回结果过多

// v4.2 搜索分页 + 会话缓存：
// App 首屏只展示 45 条，下滑再取下一页。同一关键词的原始结果/召回结果池缓存 5 分钟，
// 翻页与重搜直接切片复用，不再重复打 B站接口（既快又省请求，降低 412 风控概率）。
var SEARCH_PAGE_OUT = 45;                  // 每页返回条数
var SEARCH_SESSION_TTL = 10 * 60 * 1000;   // 搜索会话缓存时长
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

// 歌手名里不该出现的版本词/搬运词
var RE_ARTIST_BAD = /(完整版|高清版|超清|无损|高音质|Hi-?Res|Hires|4K|8K|1080P|60\s*帧|歌词|钢琴|吉他|古筝|纯音乐|伴奏|翻唱|翻自|现场版?|演唱会|Live|女声|男声|合唱|串烧|合集|专辑|单曲|循环|治愈|经典|怀旧|日语|粤语|国语|华语|英文|原唱|官方|字幕|中字|试听|纯享|DJ|Remix|音乐|歌曲|搬运|修复|补档|剪辑|混剪|投稿|翻录|重制|母带|音源|歌单|车载|抖音|热歌|版)/i;

// B 站音源的 author 是 UP 主名而不是演唱者：标题里能可靠分离出真实歌手时用它，
// 分离不出返回空串，由调用方回退 UP 主名——宁可不猜，也不把「高音质」「搬运」当成歌手。
function guessArtist(rawTitle, songName) {
  var raw = decodeHtml(String(rawTitle || '')).trim();
  var name = String(songName || '').trim();
  if (!raw || !name || name.length > 30) return '';
  var rest;
  var book = raw.match(/《\s*([^》]{1,40})》/);
  if (book) {
    rest = raw.slice(0, book.index) + ' ' + raw.slice(book.index + book[0].length);
  } else if (raw.indexOf(name) >= 0) {
    rest = raw.split(name).join(' ');
  } else {
    return '';
  }
  // 括号只去掉符号、保留内容：歌手名常写在【】（）里
  rest = rest.replace(/[【】[\]()（）《》<>「」『』]/g, ' ');
  rest = rest.replace(RE.junkWord, ' ');
  var isArtist = function (s) {
    if (!s || s.length > 20) return false;
    if (s.split(' ').length > 3) return false;
    if (RE_ARTIST_BAD.test(s)) return false;
    return /^[\u4e00-\u9fa5A-Za-z][\u4e00-\u9fa5A-Za-z .·&']{0,19}$/.test(s);
  };
  var segs = rest.split(/[-–—_|｜·:：!！?？。，,、~～/\n]+/);
  for (var i = 0; i < segs.length; i++) {
    var whole = segs[i].replace(/\s+/g, ' ').trim();
    if (isArtist(whole)) return whole;
    var words = whole.split(' ');
    for (var j = 0; j < words.length; j++) {
      if (isArtist(words[j])) return words[j];
    }
  }
  return '';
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

  // 红线：有声书 / 广播剧 / 播客等有声内容不是歌曲，任何模式都过滤；
  // 标题/tag 自带强音乐体裁词时豁免（避免误杀「小说改编主题曲」这类真音乐）
  var audioBookHit = RE.audioBook.test(t) || RE.audioBook.test(tagStr) || RE.audioBook.test(descStr);
  if (
    audioBookHit &&
    mode !== 'collection' &&
    !RE.strongMusic.test(t) &&
    !RE.strongMusic.test(tagStr) &&
    !RE.strongMusic.test(descStr)
  ) {
    return false;
  }
  // 分集编号（「121集」「第47话」）是连载内容特征，单曲/实体模式强制过滤；
  // 合集模式豁免（歌单合集标题常带集数，且有独立音乐信号把关）
  if (mode !== 'collection' && RE.episodeNo.test(t)) return false;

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

// ==================== 请求入口 ====================
// 所有请求（spi / nav / 搜索 / 分P / 播放地址）统一经过同一串行调度器：
// 单条在途链路 + 自适应最小间隔，避免瞬时并发触发 B站 412。
function sleep(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

var _inflight = {};
function throttledGet(url, config) {
  var params = (config && config.params) || {};
  var key = url + '|' + (params.bvid || '') + '|' + (params.cid || '') + '|' + (params.keyword || '') + '|' + (params.page || '');
  var hit = _inflight[key];
  if (hit) return hit;
  var task = httpGet(url, config);
  _inflight[key] = task;
  var done = function () { if (_inflight[key] === task) delete _inflight[key]; };
  task.then(done, done);
  return task;
}

// ==================== 风控识别与自适应恢复（v4.4）====================
// B站风控有两种形态：HTTP 412/429，或 HTTP 200 + body code 为负。
var RISK_CODES = { '-412': 1, '-403': 1, '-352': 1, '-509': 1, '-799': 1 };
var _riskHits = 0;
var _riskBackoffUntil = 0;
// 自适应限速（AIMD）：受限就整体放慢，连续成功再逐步恢复。
// 固定间隔在风控期会持续撞墙；自适应间隔能尽快把请求压到平台容忍的速率之下。
var GAP_MAX_SCALE = 6;
var _gapScale = 1;
var _successStreak = 0;

// 升级清理旧版本遗留的冷却/旧指纹缓存，避免误伤
try {
  removeStore('bili_circuit_v1');
  removeStore('bili_cookie_v1');
  removeStore('bili_cookie_v2');
} catch (e) { /* 忽略 */ }

function isRiskResponse(res) {
  if (!res) return false;
  if (res.status === 412 || res.status === 429) return true;
  var body = (res && res.data && typeof res.data === 'object') ? res.data : null;
  if (!body) return false;
  if (RISK_CODES[String(body.code)] === 1) return true;
  // 新增风控码兜底：HTTP 200 + 拦截文案同样属于软限流，不能当成空结果
  return /风控|请求被拦截|触发限流|访问过于频繁|too many requests/i.test(String(body.message || ''));
}
function isRiskError(err) {
  if (!err) return false;
  var st = (err.response && err.response.status) || err.status;
  if (st === 412 || st === 429) return true;
  var code = (err.response && err.response.data && err.response.data.code);
  return RISK_CODES[String(code)] === 1;
}
function isRiskFailure(err) {
  return Boolean(err && (err.code === 'RISK' || /风控|受限|412|429|冷却/.test(String(err.message || err))));
}
function riskError(status) {
  var err = new Error('B站接口暂时繁忙，已自动重试，请稍后再试');
  err.code = 'RISK';
  err.status = status || 412;
  return err;
}
function noteRisk() {
  _riskHits++;
  _successStreak = 0;
  _gapScale = Math.min(GAP_MAX_SCALE, Math.round(_gapScale * 1.8 * 100) / 100);
  _riskBackoffUntil = Date.now() + Math.min(3200, 800 + 800 * _riskHits);
  // 旧指纹可能已被标记：下次请求换新 buvid3/buvid4 与 WBI 密钥
  dropCookie();
  dropWbiKey();
  console.warn('[yuune.bilibili] 请求受限，已放慢节奏并更换指纹（第 ' + _riskHits + ' 次，间隔 x' + _gapScale.toFixed(1) + '）');
}
function noteSuccess() {
  _riskHits = 0;
  _riskBackoffUntil = 0;
  _successStreak++;
  if (_successStreak >= 6) {
    _successStreak = 0;
    if (_gapScale > 1) {
      _gapScale = Math.max(1, Math.round(_gapScale * 0.88 * 100) / 100);
    }
  }
}
function waitRiskGate() {
  var wait = _riskBackoffUntil - Date.now();
  if (wait > 0) return sleep(wait);
  return Promise.resolve();
}

// ==================== 请求调度（串行 + 自适应最小间隔）====================
var _reqChain = Promise.resolve();
var _lastReqAt = 0;
function scheduleRequest(gap) {
  var base = Math.max(60, Number(gap) || GAP_SEARCH_MS);
  var g = Math.round(base * _gapScale);
  var task = _reqChain.then(function () {
    var wait = _lastReqAt + g - Date.now();
    if (wait > 0) {
      return sleep(wait).then(function () { _lastReqAt = Date.now(); });
    }
    _lastReqAt = Date.now();
  });
  _reqChain = task.then(function () {}, function () {});
  return task;
}

// ==================== Cookie（buvid3/buvid4 指纹，落盘复用）====================
var COOKIE_KEY = 'bili_cookie_v3';
var cookieString = '';
var cookieReady = null;
var cookieFetchedAt = 0;
var cookieFailAt = 0;

(function restoreCookie() {
  var raw = readStore(COOKIE_KEY);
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
  removeStore(COOKIE_KEY);
}
function randomHex(len) {
  var out = '';
  for (var i = 0; i < len; i++) out += Math.floor(Math.random() * 16).toString(16);
  return out;
}
function makeBlsid() {
  return Date.now().toString(16).toUpperCase().slice(-8) + '_' + randomHex(8).toUpperCase();
}

function fetchCookie() {
  // spi 同样走串行调度，避免冷启动时 spi/nav/search 三个请求并发发出
  return scheduleRequest(GAP_SEARCH_MS)
    .then(function () {
      return throttledGet(API.cookie, {
        headers: H.site,
        validateStatus: function () { return true; },
      });
    })
    .then(function (res) {
      if (res && (res.status === 412 || res.status === 429)) {
        cookieFailAt = Date.now();
        cookieReady = null;
        return cookieString;
      }
      var d = (res && res.data && res.data.data) || {};
      var parts = [];
      if (d.b_3) parts.push('buvid3=' + d.b_3);
      if (d.b_4) parts.push('buvid4=' + d.b_4);
      if (!parts.length) {
        cookieFailAt = Date.now();
        cookieReady = null;
        return cookieString;
      }
      parts.push('b_nut=' + Math.floor(Date.now() / 1000));
      parts.push('b_lsid=' + makeBlsid());
      cookieString = parts.join('; ');
      cookieFetchedAt = Date.now();
      cookieFailAt = 0;
      writeStore(COOKIE_KEY, JSON.stringify({ cookie: cookieString, at: cookieFetchedAt }));
      return cookieString;
    })
    .catch(function () {
      cookieFailAt = Date.now();
      cookieReady = null;
      return cookieString;
    });
}
function ensureCookie() {
  if (cookieString && Date.now() - cookieFetchedAt < COOKIE_TTL) return Promise.resolve(cookieString);
  // 探测失败后 60s 内不重复探测，避免 spi 接口也被频繁命中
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

// ==================== WBI 签名（搜索走 wbi/search/type）====================
// 网页端搜索请求带 wts + w_rid 签名；补齐签名与指纹后更接近正常浏览器流量。
var WBI_KEY = 'bili_wbi_v2';
var WBI_MIXIN_TABLE = [46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52];
var _wbiMixinKey = '';
var _wbiAt = 0;
var _wbiReady = null;

(function restoreWbiKey() {
  var raw = readStore(WBI_KEY);
  if (!raw) return;
  try {
    var saved = JSON.parse(raw);
    if (saved && saved.mixin && saved.at && Date.now() - saved.at < WBI_TTL) {
      _wbiMixinKey = String(saved.mixin);
      _wbiAt = Number(saved.at);
    }
  } catch (e) { /* 忽略 */ }
})();
function dropWbiKey() {
  _wbiMixinKey = '';
  _wbiAt = 0;
  _wbiReady = null;
  removeStore(WBI_KEY);
}
function md5Hex(text) {
  try {
    if (yuune.crypto && typeof yuune.crypto.md5 === 'function') {
      return String(yuune.crypto.md5(String(text)) || '').toLowerCase();
    }
  } catch (e) { /* 忽略 */ }
  return '';
}
function fetchWbiKey() {
  return scheduleRequest(GAP_SEARCH_MS)
    .then(function () {
      return throttledGet(API.nav, {
        headers: withCookie(H.site),
        validateStatus: function () { return true; },
      });
    })
    .then(function (res) {
      var img = (res && res.data && res.data.data && res.data.data.wbi_img) || {};
      var imgKey = String(img.img_url || '').split('/').pop().split('.')[0];
      var subKey = String(img.sub_url || '').split('/').pop().split('.')[0];
      if (!imgKey || !subKey) {
        _wbiReady = null;
        return '';
      }
      var raw = imgKey + subKey;
      var chars = [];
      for (var i = 0; i < WBI_MIXIN_TABLE.length; i++) {
        var ch = raw.charAt(WBI_MIXIN_TABLE[i]);
        if (ch) chars.push(ch);
      }
      var mixin = chars.join('').slice(0, 32);
      if (mixin.length < 32) {
        _wbiReady = null;
        return '';
      }
      _wbiMixinKey = mixin;
      _wbiAt = Date.now();
      writeStore(WBI_KEY, JSON.stringify({ mixin: mixin, at: _wbiAt }));
      return mixin;
    })
    .catch(function () {
      _wbiReady = null;
      return '';
    });
}
function ensureWbiKey() {
  if (_wbiMixinKey && Date.now() - _wbiAt < WBI_TTL) return Promise.resolve(_wbiMixinKey);
  if (!_wbiReady) {
    _wbiReady = fetchWbiKey().then(function (key) {
      if (!key) _wbiReady = null;
      return key;
    });
  }
  return _wbiReady;
}
function signWbiQuery(params) {
  if (!_wbiMixinKey || !md5Hex('x')) return '';
  var withTs = copyHeaders(params);
  withTs.wts = Math.floor(Date.now() / 1000);
  var keys = Object.keys(withTs).sort();
  var parts = [];
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    var v = withTs[k];
    if (v == null) continue;
    var cleaned = String(v).replace(/[!'()*]/g, '');
    parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(cleaned));
  }
  var query = parts.join('&');
  var rid = md5Hex(query + _wbiMixinKey);
  if (!rid) return '';
  return query + '&w_rid=' + rid;
}

// ==================== 统一 B站请求入口 ====================
// options: { gap?: 最小间隔ms, retries?: 网络抖动重试次数(默认1), prepare?: 每次尝试前的异步准备, sign?: 生成当次请求 }
// 412/429：换指纹 + 短退避自动重试（最多 2 次），重试前重新准备指纹并重新签名；失败才抛出友好错误。
async function biliGet(url, params, baseHeaders, options) {
  var opts = options || {};
  var gap = opts.gap || GAP_SEARCH_MS;
  var netLeft = opts.retries != null ? opts.retries : 1;
  var riskLeft = RISK_RETRY_DELAYS.length;
  var riskIndex = 0;
  var lastErr = null;
  while (true) {
    await waitRiskGate();
    if (opts.prepare) {
      await opts.prepare();
    } else {
      await ensureCookie();
    }
    await scheduleRequest(gap);
    var requestUrl = url;
    var requestParams = params || {};
    if (opts.sign) {
      var signed = opts.sign();
      requestUrl = signed.url;
      requestParams = signed.params || {};
    }
    var config = {
      headers: withCookie(baseHeaders),
      params: requestParams,
      validateStatus: function () { return true; },
    };
    var res = null;
    var caught = null;
    try {
      res = await throttledGet(requestUrl, config);
    } catch (e) {
      caught = e;
    }
    if (!caught && res && (res.status === 0 || res.status >= 500)) {
      caught = new Error('HTTP ' + res.status);
      res = null;
    }
    if (!caught && res && !isRiskResponse(res)) {
      noteSuccess();
      return res;
    }
    var risk = caught
      ? (isRiskError(caught) || isRiskResponse(caught.response))
      : true;
    if (risk) {
      noteRisk();
      if (riskLeft > 0) {
        var delay = RISK_RETRY_DELAYS[Math.min(riskIndex, RISK_RETRY_DELAYS.length - 1)];
        riskIndex++;
        riskLeft--;
        await sleep(delay);
        continue;
      }
      throw riskError(res ? (res.status || (res.data && res.data.code)) : (caught && caught.status) || 412);
    }
    lastErr = caught;
    if (netLeft > 0) {
      netLeft--;
      await sleep(RETRY_BASE_MS);
      continue;
    }
    throw lastErr || new Error('网络请求失败');
  }
}

// 搜索原始请求：优先 WBI 签名接口，密钥不可用时才回退未签名接口
async function biliSearchRaw(keyword, rawPage, gap) {
  var params = {
    search_type: 'video',
    keyword: keyword,
    page: rawPage,
    page_size: PAGE_SIZE,
    order: 'totalrank',
    platform: 'pc',
    highlight: 0,
    web_location: '1430654',
  };
  var prepare = async function () {
    await ensureCookie();
    await ensureWbiKey();
  };
  await prepare();
  return biliGet(API.wbiSearch, params, H.search, {
    gap: gap || GAP_SEARCH_MS,
    prepare: prepare,
    // 每次尝试（包括风控后换指纹）都重新签名，避免旧 w_rid 与旧 wts 被重复使用
    sign: function () {
      var query = signWbiQuery(params);
      return query
        ? { url: API.wbiSearch + '?' + query, params: null }
        : { url: API.search, params: params };
    },
  });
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
  var uploader = r.author || (r.owner && r.owner.name) || '';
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
    artist: mode === 'collection'
      ? (r.author || (r.owner && r.owner.name) || 'B站UP主')
      : (guessArtist(rawTitle, songName) || uploader || 'B站UP主'),
    uploader: uploader,
    album: displayTitle,
    artwork: pic,
    duration: dur * 1000,
    rawTitle: rawTitle,
    description: String(desc).slice(0, 400),
    tags: tags,
    playCount: play,
    pubDate: r.pubdate || 0,
    _cid: r.cid || '',
    _isCollection: dur >= COLLECTION_HINT_SEC,   // 合集/长视频：点击进入合集二级页
    _score: scoreItem(rawTitle, tags, songName, play, query, mode),
  };
}

// 合集二级页：取该视频全部分P，每个分P整理成一首可播放曲目（歌名取分P标题）。
// 不做时长过滤：合集里的短曲/间奏也要能看到；真正无标题的分P退化为 P1/P2。
async function collection(bvid) {
  var id = String(bvid || '').trim();
  if (!id) return [];
  var pages = await getPages(id, GAP_SEARCH_MS);
  var out = [];
  for (var i = 0; i < pages.length && out.length < COLLECTION_MAX; i++) {
    var pg = pages[i];
    var partName = decodeHtml(pg.part || ('P' + (i + 1)));
    var cleaned = partName
      .replace(/^\s*\d+\s*[.、．)）:：-]?\s*/, '')
      .replace(RE.decorate, ' ')
      .replace(/《([^》]{1,40})》/g, '$1')
      .replace(/^\s*[.、．)）:：-]\s*/, '')
      .replace(/\s+/g, ' ')
      .trim();
    var realDur = parseInt(pg.duration, 10) || 0;
    out.push({
      id: id + '#' + pg.cid,
      bvid: id,
      cid: pg.cid,
      title: cleaned || partName || ('P' + (i + 1)),
      duration: realDur * 1000,
      rawTitle: partName,
      _part: i + 1,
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
  var merged = [];
  // 顺序排队请求：不再 5 路并发打 search/type，每个后缀之间由调度器保留间隔
  for (var i = 0; i < ENTITY_SUFFIXES.length; i++) {
    try {
      var res = await biliSearchRaw(q + ' ' + ENTITY_SUFFIXES[i], p, GAP_SEARCH_MS);
      var list = ((res && res.data && res.data.data) || {}).result || [];
      merged = merged.concat(list);
    } catch (e) {
      if (isRiskFailure(e)) break; // 已经受限就不再继续尝试，保留已拿到的主结果
    }
  }
  return merged;
}

// 取一页原始搜索结果并整理成音乐条目（allowEntity：仅首屏做作品/IP 定向召回）
async function fetchSearchPool(query, rawPage, type, allowEntity) {
  var q = String(query || '').trim();
  var mode = isCollectionQuery(q) ? 'collection' : 'single';
  var res = await biliSearchRaw(q, rawPage, GAP_SEARCH_MS);
  // HTTP 200 但业务码非零 ≠ 真·没搜到：明确抛错，让上层归类为音源异常/风控，
  // 避免把接口波动误报成「没有找到相关音乐」。
  var body = (res && res.data && typeof res.data === 'object') ? res.data : null;
  var bizCode = body ? body.code : undefined;
  if (bizCode !== undefined && bizCode !== null && String(bizCode) !== '0') {
    if (RISK_CODES[String(bizCode)] === 1 || isRiskResponse(res)) {
      throw riskError(bizCode);
    }
    var bizErr = new Error(
      'B站搜索接口返回异常（code ' + bizCode + '）' +
      (body.message ? '：' + String(body.message).slice(0, 60) : '')
    );
    bizErr.code = 'BIZ_ERROR';
    throw bizErr;
  }
  var list = ((body && body.data) || {}).result || [];

  // v3.5 自适应定向召回：单曲模式下若原始结果可用音乐过少，
  // 说明搜的是"作品/IP 名"而非具体歌名，追加主题曲/片尾曲/插曲/OST 检索（串行节流）。
  var entityMode = false;
  var rawPool = list;
  if (allowEntity !== false &&
      mode === 'single' &&
      countExactSongHits(list, q) < 2 &&
      countSingleHits(list, q) < ENTITY_SINGLE_HITS_MIN) {
    entityMode = true;
    rawPool = list.concat(await entitySupplement(q, rawPage));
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

  // 不再把多P合集展开进搜索结果：合集保持一行，点击后进入二级合集页按需加载分P，
  // 这样一级页面不会被几十上百首分P刷屏，也不会为了展开而额外请求 pagelist。
  var out = [];
  var seenId = {};
  for (var j = 0; j < candidates.length; j++) {
    var c = candidates[j];
    if (seenId[c.id]) continue;
    seenId[c.id] = 1;
    out.push(c);
  }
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

// 对外搜索入口：分页返回（每页 45 条）。
// 关键改动（v4.3）：
//  - 首屏只发 1 次 page_size=50 的搜索请求，不再为了凑满 45 条循环抓多页；
//  - 后续页优先消费上一页的溢出结果（多路召回产出），不足才懒加载下一页 B站结果；
//  - 结果池/分页缓存 5 分钟，翻页与重复搜索直接命中零请求。
async function search(query, page, type) {
  var q = String(query || '').trim();
  if (!q) return [];
  var p = Math.max(1, parseInt(page, 10) || 1);
  var key = q.toLowerCase() + '|' + (type || 'music');
  var session = searchSessions.get(key);
  if (!session) {
    session = {
      pool: [],
      seen: {},
      served: 0,
      pages: {},
      nextRawPage: 1,
      exhausted: false,
      page1Fetched: false,
    };
    searchSessions.set(key, session);
  }
  if (session.pages[p] !== undefined) {
    return session.pages[p];
  }
  if (p === 1) {
    if (!session.page1Fetched) {
      var pack = await fetchSearchPool(q, 1, type, true);
      session.page1Fetched = true;
      session.nextRawPage = 2;
      var items0 = (pack && pack.items) || [];
      for (var i0 = 0; i0 < items0.length; i0++) {
        var it0 = items0[i0];
        if (!it0 || session.seen[it0.id]) continue;
        session.seen[it0.id] = 1;
        session.pool.push(it0);
      }
      if (!pack || !pack.rawCount) session.exhausted = true;
    }
    var first = session.pool.slice(0, SEARCH_PAGE_OUT);
    session.served = Math.max(session.served, first.length);
    session.pages[1] = first;
    return first;
  }
  var out = [];
  if (session.served < session.pool.length) {
    out = session.pool.slice(session.served, session.served + SEARCH_PAGE_OUT);
    session.served += out.length;
  }
  if (out.length > 0) {
    session.pages[p] = out;
    return out;
  }
  // 溢出结果已用完：按需取下一页原始结果（单页 50 条原始结果 → 过滤后通常 30~45 条），
  // 一次只取一页，取到即返回；极端情况下整页被过滤空才再补取一页。
  var tries = 0;
  while (out.length === 0 && tries < 2) {
    if (session.exhausted || session.nextRawPage > SEARCH_MAX_RAW_PAGES) {
      session.exhausted = true;
      break;
    }
    tries++;
    var nextRaw = session.nextRawPage;
    var pack2;
    try {
      pack2 = await fetchSearchPool(q, nextRaw, type, false);
    } catch (e) {
      // 失败不推进页码，用户重试/继续加载时重新取这一页
      throw e;
    }
    session.nextRawPage = nextRaw + 1;
    if (!pack2 || !pack2.rawCount) {
      session.exhausted = true;
      break;
    }
    var items2 = pack2.items || [];
    for (var i2 = 0; i2 < items2.length; i2++) {
      var it2 = items2[i2];
      if (!it2 || session.seen[it2.id]) continue;
      session.seen[it2.id] = 1;
      session.pool.push(it2);
    }
    if (session.nextRawPage > SEARCH_MAX_RAW_PAGES) session.exhausted = true;
    if (session.served < session.pool.length) {
      out = session.pool.slice(session.served, session.served + SEARCH_PAGE_OUT);
      session.served += out.length;
    }
  }
  session.pages[p] = out;
  return out;
}

// ==================== 分P列表（合集二级页用）====================
// 返回 bvid 的分P数组（element: {cid, page, part, duration}），带缓存。
async function getPages(bvid, gap) {
  if (!bvid) return [];
  var cached = pageCache.get(bvid);
  if (cached) return cached;
  var res = await biliGet(API.pagelist, { bvid: bvid, jsonp: 'jsonp' }, H.play, { gap: gap || GAP_SEARCH_MS });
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
    var res = await biliGet(API.pagelist, { bvid: bvid, jsonp: 'jsonp' }, H.play, { gap: GAP_PLAY_MS });
    var pages = (res && res.data && res.data.data) || [];
    if (pages.length) cid = pages[0].cid;
  }
  if (!cid && item.aid) {
    var res2 = await biliGet(API.pagelist, { aid: item.aid, jsonp: 'jsonp' }, H.play, { gap: GAP_PLAY_MS });
    var p2 = (res2 && res2.data && res2.data.data) || [];
    if (p2.length) cid = p2[0].cid;
  }
  if (cid) {
    cidCache.set(key, cid);
    saveCidCache();
  }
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
  }, H.play, { gap: GAP_PLAY_MS });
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
    version: '4.6.2',
    author: '予音原生音源',
    description: 'B站翻唱/AI/无损音乐 + 作品主题曲/片尾曲/插曲/OST 定向召回 · 合集二级页 · 三源歌词 · WBI签名/自适应限速 · 点击即播',
    search: search,
    collection: collection,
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
