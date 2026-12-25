/**
 * 网易云免费正版音源 (Netease Free Source) v1.1.0
 * 兼容予音 Yuune / MusicFree 插件格式
 * v1.1.0：补齐 platform 等元信息（过导入校验）；axios 改 require 获取；去掉 URLSearchParams 依赖。
 *
 * 设计原则（合规）：
 *  - 只返回平台标记为「免费、可完整播放」的曲目（fee=0/8 且 有完整播放链接）。
 *  - VIP / 付费 / 试听片段一律不返回（不做任何 VIP 解锁、不绕过付费）。
 *  - 通过网易云客户端公开的 EAPI 接口获取元数据、播放链接、歌词。
 *
 * 能力：
 *  - search：多关键词类型聚合 + 翻页 + 去重 + 免费过滤 + 批量取播放直链 → 点击即播
 *  - getMediaSource：播放链接过期时兜底重新解析
 *  - getLyric：网易云歌词，失败回退 LRCLIB
 *
 * 沙箱依赖：通过 require('axios') 获取网络能力（含 POST）、require('crypto-js') 获取 AES-ECB / MD5。
 */

// ---------- 常量 ----------
var EAPI_KEY = 'e82ckenh8dichen8';
var EAPI_AES_IV = '0102030405060708';
var UA_EAPI =
  'Mozilla/5.0 (Windows NT 10.0; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Safari/537.36 Chrome/91.0.4472.164 NeteaseMusicDesktop/2.10.2.200154';
var EAPI_CONFIG = {
  os: 'iPhone OS',
  appver: '10.0.0',
  osver: '16.2',
  channel: 'distribution',
  deviceId: 'pyncm!',
};
var LRCLIB_SEARCH = 'https://lrclib.net/api/search';

// 最小完整曲目体积阈值（字节）：小于此值基本是试听片段。
var MIN_FULL_SIZE = 1.5 * 1024 * 1024;

// ---------- 工具函数 ----------
function getCrypto() {
  try {
    return require('crypto-js');
  } catch (e) {
    return null;
  }
}

// 沙箱不注入全局 axios，必须通过 require 获取。
function getAxios() {
  return require('axios');
}

// 沙箱不保证 URLSearchParams 存在，手写 form-urlencoded 编码。
function formEncode(pairs) {
  var parts = [];
  for (var k in pairs) {
    if (Object.prototype.hasOwnProperty.call(pairs, k)) {
      parts.push(
        encodeURIComponent(k) + '=' + encodeURIComponent(pairs[k]),
      );
    }
  }
  return parts.join('&');
}

function text(v) {
  if (v === undefined || v === null) return '';
  return String(v);
}

function toHttps(url) {
  var u = text(url);
  return /^http:\/\//i.test(u) ? u.replace(/^http:\/\//i, 'https://') : u;
}

function requestId() {
  return String(
    Math.floor(Math.random() * 10000000) + 20000000,
  );
}

function buildHeader() {
  var h = {};
  for (var k in EAPI_CONFIG) {
    if (Object.prototype.hasOwnProperty.call(EAPI_CONFIG, k)) {
      h[k] = EAPI_CONFIG[k];
    }
  }
  h.requestId = requestId();
  return JSON.stringify(h);
}

function cookieString() {
  var parts = [];
  for (var k in EAPI_CONFIG) {
    if (Object.prototype.hasOwnProperty.call(EAPI_CONFIG, k)) {
      parts.push(k + '=' + EAPI_CONFIG[k]);
    }
  }
  return parts.join('; ');
}

// ---------- EAPI 加密（AES-ECB + MD5，CryptoJS 实现）----------
function eapiEncrypt(apiPath, payloadObj) {
  var C = getCrypto();
  if (!C || !C.AES || !C.MD5) {
    throw new Error('沙箱缺少 crypto-js 的 AES/MD5 能力');
  }
  var textStr = JSON.stringify(payloadObj);
  var plainPath = apiPath.replace('/eapi/', '/api/');
  var digest = C.MD5(
    'nobody' + plainPath + 'use' + textStr + 'md5forencrypt',
  ).toString();
  var data =
    plainPath +
    '-36cd479b6b5-' +
    textStr +
    '-36cd479b6b5-' +
    digest;
  var encrypted = C.AES.encrypt(data, C.enc.Utf8.parse(EAPI_KEY), {
    mode: C.mode.ECB,
    padding: C.pad.Pkcs7,
  }).ciphertext.toString(C.enc.Hex);
  return { params: encrypted };
}

function eapiDecrypt(hexStr) {
  var C = getCrypto();
  if (!C || !C.AES) return null;
  try {
    var decrypted = C.AES.decrypt(
      C.enc.Hex.parse(hexStr),
      C.enc.Utf8.parse(EAPI_KEY),
      { mode: C.mode.ECB, padding: C.pad.Pkcs7 },
    );
    return decrypted.toString(C.enc.Utf8);
  } catch (e) {
    return null;
  }
}

function parseEapiResponse(rawText) {
  if (rawText === undefined || rawText === null) return {};
  var s = typeof rawText === 'string' ? rawText : String(rawText);
  // 响应有时明文 JSON，有时 AES-ECB 密文（十六进制）。
  try {
    return JSON.parse(s);
  } catch (e) {
    var trimmed = s.replace(/^\s+|\s+$/g, '');
    if (/^[0-9a-fA-F]+$/.test(trimmed)) {
      var dec = eapiDecrypt(trimmed);
      if (dec) {
        try {
          return JSON.parse(dec);
        } catch (e2) {
          /* fall through */
        }
      }
    }
    return {};
  }
}

function eapiRequest(apiPath, payload) {
  var body = eapiEncrypt(apiPath, payload);
  return getAxios()
    .post(
      'https://music.163.com' + apiPath,
      formEncode({ params: body.params }),
      {
        timeout: 12000,
        headers: {
          'User-Agent': UA_EAPI,
          Referer: '',
          Cookie: cookieString(),
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        responseType: 'text',
      },
    )
    .then(function (res) {
      return parseEapiResponse(res && res.data);
    });
}

// ---------- 业务接口 ----------
function cloudSearch(keyword, offset, limit) {
  return eapiRequest('/eapi/cloudsearch/pc', {
    s: keyword,
    type: 1,
    offset: offset,
    limit: limit,
    header: buildHeader(),
  }).then(function (res) {
    var result = res && res.result;
    return {
      songs: (result && result.songs) || [],
      total: (result && result.songCount) || 0,
    };
  });
}

function getPlayUrls(ids) {
  if (!ids || !ids.length) return Promise.resolve([]);
  return eapiRequest('/eapi/song/enhance/player/url', {
    ids: ids,
    encodeType: 'aac',
    br: '320000',
    header: buildHeader(),
  }).then(function (res) {
    return (res && res.data) || [];
  });
}

function getLyricFromNetease(id) {
  return eapiRequest('/eapi/song/lyric', {
    id: String(id),
    cp: false,
    mv: 0,
    lv: -1,
    kv: -1,
    tv: -1,
    header: buildHeader(),
  });
}

// ---------- 兼容性判断 ----------
function isFreeTrack(song) {
  if (!song) return false;
  // fee: 0/8 = 免费；1/4 = VIP/付费；其他保守视为不可用
  if (!(song.fee === 0 || song.fee === 8)) return false;
  var pv = song.privilege || {};
  // 播放等级 none 通常意味着不可播放
  if (pv.plLevel === 'none' && pv.playMaxBrLevel === 'none') return false;
  return true;
}

function isFullPlayable(urlInfo) {
  if (!urlInfo || !urlInfo.url) return false;
  var size = Number(urlInfo.size) || 0;
  // 有体积信息时用体积判定；无体积信息时退回「有 url 即认为可播」。
  if (size > 0) return size >= MIN_FULL_SIZE;
  return true;
}

function normalizeCover(song) {
  var al = song.al || song.album || {};
  var url = al.picUrl || al.cover || song.picUrl || '';
  return toHttps(url);
}

function normalizeArtists(song) {
  var arr = song.ar || song.artists || [];
  if (!Array.isArray(arr)) arr = [];
  return arr
    .map(function (a) {
      return a && a.name;
    })
    .filter(Boolean)
    .join(' / ');
}

function buildTrack(song, urlInfo) {
  var url = toHttps(urlInfo && urlInfo.url);
  return {
    id: String(song.id),
    title: text(song.name),
    artist: normalizeArtists(song) || '未知歌手',
    album: text((song.al || song.album || {}).name),
    artwork: normalizeCover(song),
    duration: Number(song.dt) || 0,
    url: url,
    // MusicFree 可选字段
    songId: String(song.id),
    playUrl: url,
    _fee: song.fee,
  };
}

// ---------- 缓存 ----------
var urlCache = { map: {}, at: 0 };
var URL_CACHE_TTL = 10 * 60 * 1000;

function cacheUrl(id, urlInfo) {
  urlCache.map[id] = {
    url: toHttps(urlInfo.url),
    size: urlInfo.size,
    at: Date.now(),
  };
}

function readCachedUrl(id) {
  var item = urlCache.map[id];
  if (!item) return null;
  if (Date.now() - item.at > URL_CACHE_TTL) {
    delete urlCache.map[id];
    return null;
  }
  return item;
}

// ---------- 插件导出 ----------
module.exports = {
  // ---- MusicFree / 予音 插件元信息（导入校验必需）----
  platform: '网易云免费音源',
  version: '1.1.0',
  author: 'yuune-free-source',
  description:
    '聚合网易云公开曲库中免费、可完整播放的华语歌曲；VIP/付费/试听片段自动过滤。',
  primaryKey: ['id'],
  supportedSearchType: ['music'],

  _source: 'netease-free',
  _version: '1.1.0',

  /**
   * 搜索：聚合多类型/翻页结果，过滤付费，批量取播放直链。
   */
  search: async function (keyword, page, type) {
    page = page || 1;
    keyword = text(keyword).trim();
    if (!keyword) return [];

    var limit = 30;
    // 第一页取两页，扩大免费曲目基数；后续页按页偏移。
    var offsets = page === 1 ? [0, limit] : [(page - 1) * limit * 2];
    var searches = offsets.map(function (off) {
      return cloudSearch(keyword, off, limit).catch(function () {
        return { songs: [], total: 0 };
      });
    });

    var results = await Promise.all(searches);
    var songs = [];
    var seen = {};
    results.forEach(function (r) {
      (r.songs || []).forEach(function (s) {
        if (s && s.id && !seen[s.id]) {
          seen[s.id] = true;
          songs.push(s);
        }
      });
    });

    var freeSongs = songs.filter(isFreeTrack);
    if (!freeSongs.length) return [];

    // 先用缓存，未命中的 id 批量请求播放链接。
    var needIds = [];
    var cached = {};
    freeSongs.forEach(function (s) {
      var c = readCachedUrl(String(s.id));
      if (c && c.url) {
        cached[s.id] = c;
      } else {
        needIds.push(s.id);
      }
    });

    if (needIds.length) {
      var urlInfos = await getPlayUrls(needIds).catch(function () {
        return [];
      });
      (urlInfos || []).forEach(function (info) {
        // 用 ids 顺序无法可靠对应，用 id 匹配
        var sid = info && info.id;
        if (sid && isFullPlayable(info)) {
          cacheUrl(String(sid), info);
          cached[sid] = info;
        }
      });
    }

    var tracks = [];
    freeSongs.forEach(function (s) {
      var info = cached[s.id];
      if (!info || !info.url) return;
      // 二次校验：有体积信息时必须为完整曲目
      if (info.size && info.size < MIN_FULL_SIZE) return;
      tracks.push(buildTrack(s, info));
    });

    // 排序：体积大的（音质高/完整）优先，其次有封面的优先
    tracks.sort(function (a, b) {
      var ac = a.artwork ? 1 : 0;
      var bc = b.artwork ? 1 : 0;
      if (ac !== bc) return bc - ac;
      return 0;
    });

    return tracks;
  },

  /**
   * 播放地址：优先用缓存，过期则重新解析。
   */
  getMediaSource: async function (musicItem, quality) {
    var id =
      text(musicItem.id) ||
      text(musicItem.songId) ||
      text((musicItem.raw && musicItem.raw.id));
    id = id.replace(/^plugin:[^:]+:/, '');
    if (!id) return null;

    var cached = readCachedUrl(id);
    if (cached && cached.url) return cached.url;

    var infos = await getPlayUrls([id]).catch(function () {
      return [];
    });
    var info = (infos || []).find(function (x) {
      return x && isFullPlayable(x);
    });
    if (info && info.url) {
      cacheUrl(id, info);
      return toHttps(info.url);
    }
    return null;
  },

  /**
   * 歌词：网易云 → LRCLIB 兜底。
   */
  getLyric: async function (musicItem) {
    var id =
      text(musicItem.id) ||
      text(musicItem.songId) ||
      text((musicItem.raw && musicItem.raw.id));
    id = id.replace(/^plugin:[^:]+:/, '');

    if (id) {
      var res = await getLyricFromNetease(id).catch(function () {
        return null;
      });
      if (res) {
        var lrc = (res.lrc && res.lrc.lyric) || '';
        var tlrc = (res.tlyric && res.tlyric.lyric) || '';
        if (lrc) {
          return {
            lyric: lrc,
            trans: tlrc || undefined,
          };
        }
      }
    }

    // LRCLIB 兜底：按歌名 + 歌手查
    var title = text(musicItem.title);
    var artist = text(musicItem.artist).split(' / ')[0];
    if (!title) return null;
    try {
      var q = encodeURIComponent(title + ' ' + artist);
      var r = await getAxios().get(
        LRCLIB_SEARCH + '?q=' + q,
        {
          timeout: 10000,
          headers: { 'User-Agent': 'YuuneNeteaseSource/1.0' },
          responseType: 'json',
        },
      );
      var list = (r && r.data) || [];
      if (list.length) {
        var hit =
          list.find(function (x) {
            return x && (x.syncedLyrics || x.plainLyrics);
          }) || list[0];
        return {
          lyric: hit.syncedLyrics || hit.plainLyrics || '',
          trans: undefined,
        };
      }
    } catch (e) {
      /* ignore */
    }
    return null;
  },
};
