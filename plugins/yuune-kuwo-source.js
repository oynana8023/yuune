/**
 * 予音原生音源 · 酷我音乐 (YSP v1 · Yuune Source Protocol)
 * ==================================================================
 * 第一方音源，运行于予音自有音源运行时，作为内置 B站免费音源之外的
 * 第二个免费音源：B站是 UGC 翻唱/搬运，酷我补足正式发行业务曲库
 * （华语、韩文、OST 等），两者在搜索、自动匹配、手动换源里并行参与。
 *
 * 契约：yuune.defineSource({ id, name, version, search, resolve })
 * 能力：
 *  - 搜索：search.kuwo.cn 公开搜索接口（pcjson=1 返回标准 JSON）。
 *  - 播放：antiserver.kuwo.cn 公开转链接口，取不到时回退 nmobi 签名接口；
 *    只取公开可播放的 128k MP3，不解析任何 VIP / 付费音质。
 *  - 网络：只走 yuune.http 原生桥接，无第三方依赖。
 *
 * 合规：只聚合公开可播放内容，不破解 VIP / 付费音质。
 */
(function (yuune) {
  'use strict';

  var UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
    '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
  var UA_MOBILE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) ' +
    'AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1';

  var API = {
    search: 'https://search.kuwo.cn/r.s',
    play: 'https://antiserver.kuwo.cn/anti.s',
    playBackup: 'https://nmobi.kuwo.cn/mobi.s',
  };

  var PAGE_SIZE = 20;
  var COVER_BASE = 'https://img4.kuwo.cn/star/albumcover/';

  /** 轻量 GET：走 YSP 原生网络桥接，返回 { status, text, data }，不抛异常 */
  async function httpGet(url, config) {
    var cfg = config || {};
    var res = await yuune.http(url, {
      method: 'GET',
      headers: cfg.headers || {},
      timeout: cfg.timeout || 12000,
    });
    var text = res && typeof res.text === 'string' ? res.text : '';
    var data = text;
    try {
      data = JSON.parse(text);
    } catch (e) {
      /* 保留纯文本 */
    }
    return { status: (res && res.status) || 0, text: text, data: data };
  }

  function cleanText(value) {
    return String(value == null ? '' : value)
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** 秒 → 毫秒（Track.duration 全应用统一为毫秒） */
  function toMilliseconds(value) {
    var sec = parseInt(value, 10) || 0;
    return sec > 0 ? sec * 1000 : 0;
  }

  function coverOf(item) {
    var path = cleanText(item.web_albumpic_short || item.PICPATH || '');
    if (!path) return '';
    if (/^https?:\/\//i.test(path)) return path;
    return COVER_BASE + path.replace(/^\/+/, '');
  }

  function ridOf(item) {
    if (!item) return '';
    var candidates = [item.rid, item.id, item.MUSICRID, item.DC_TARGETID];
    for (var i = 0; i < candidates.length; i++) {
      var raw = String(candidates[i] == null ? '' : candidates[i]).trim();
      if (!raw) continue;
      var hit = /(?:MUSIC_)?(\d+)/.exec(raw);
      if (hit) return hit[1];
    }
    return '';
  }

  // ==================== 搜索 ====================
  async function search(query, page, type) {
    var keyword = String(query || '').trim();
    if (!keyword) return [];
    if (type && type !== 'music') return [];
    var p = Math.max(1, parseInt(page, 10) || 1);
    var pageSize = PAGE_SIZE;
    var url = API.search + '?all=' + encodeURIComponent(keyword) +
      '&ft=music&rformat=json&encoding=utf8&pcjson=1' +
      '&rn=' + pageSize + '&pn=' + ((p - 1) * pageSize);
    var res;
    try {
      res = await httpGet(url, {
        headers: { 'User-Agent': UA, Referer: 'https://www.kuwo.cn/' },
        timeout: 12000,
      });
    } catch (e) {
      return [];
    }
    var body = res && res.data;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch (e2) {
        return [];
      }
    }
    var list = (body && body.abslist) || [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (!it) continue;
      var rid = ridOf(it);
      if (!rid) continue;
      var title = cleanText(it.SONGNAME || it.NAME || '');
      if (!title) continue;
      out.push({
        id: rid,
        rid: rid,
        title: title,
        artist: cleanText(it.ARTIST || '') || '未知歌手',
        album: cleanText(it.ALBUM || ''),
        duration: toMilliseconds(it.DURATION),
        artwork: coverOf(it),
        source: 'kuwo',
      });
    }
    return out;
  }

  // ==================== 播放地址解析 ====================
  async function resolve(item) {
    var rid = ridOf(item);
    if (!rid) return null;

    // 1) antiserver 公开转链：返回纯文本 mp3 地址
    try {
      var res = await httpGet(
        API.play + '?type=convert_url&rid=MUSIC_' + rid + '&format=mp3&response=url',
        {
          headers: { 'User-Agent': UA_MOBILE, Referer: 'https://www.kuwo.cn/' },
          timeout: 12000,
        },
      );
      var url = String((res && res.text) || '').trim();
      if (/^https?:\/\//i.test(url)) {
        return {
          url: url,
          headers: { 'User-Agent': UA_MOBILE, Referer: 'https://www.kuwo.cn/' },
        };
      }
    } catch (e) {
      /* 继续走备用接口 */
    }

    // 2) nmobi 签名转链：JSON { data: { url } }
    try {
      var res2 = await httpGet(
        API.playBackup + '?f=web&user=0&type=convert_url_with_sign&rid=' + rid + '&br=128kmp3',
        {
          headers: { 'User-Agent': 'okhttp/4.10.0' },
          timeout: 12000,
        },
      );
      var payload = res2 && res2.data;
      if (typeof payload === 'string') {
        try {
          payload = JSON.parse(payload);
        } catch (e3) {
          payload = null;
        }
      }
      var fallback = payload && payload.data && payload.data.url ? String(payload.data.url).trim() : '';
      if (/^http:\/\//i.test(fallback) || /^https:\/\//i.test(fallback)) {
        return {
          url: fallback.replace(/^http:\/\//i, 'https://'),
          headers: { 'User-Agent': UA_MOBILE, Referer: 'https://www.kuwo.cn/' },
        };
      }
    } catch (e4) {
      /* 两个接口都没拿到就返回空，由 App 提示未解析到地址 */
    }

    return null;
  }

  // ==================== YSP 音源注册 ====================
  yuune.defineSource({
    id: 'yuune.kuwo',
    name: '酷我音乐',
    version: '1.0.0',
    author: '予音原生音源',
    description: '酷我音乐公开曲库搜索 + 128k MP3 播放地址解析，补足 B站 UGC 之外的正式发行曲目',
    search: search,
    resolve: function (musicItem) {
      return resolve(musicItem);
    },
  });
})(window.yuune);
