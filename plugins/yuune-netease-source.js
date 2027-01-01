/**
 * 予音原生音源 · 网易云公开音源 (YSP v1 · Yuune Source Protocol)
 * ==================================================================
 * 第一方音源，运行于予音自有音源运行时，作为第三个内置音源：
 * 专门补足「网页上点开就能匿名播放」的正式曲库 —— 网易云网页播放器
 * 不登录就能播的免费歌曲，本音源走完全相同的公开直链通道播放，
 * 因此它是自动匹配失败之后最有效的第二道兜底（第二次筛选）。
 *
 * 契约：yuune.defineSource({ id, name, version, search, resolve, lyrics })
 * 能力：
 *  - 搜索：music.163.com 公开搜索接口（无需登录）。
 *  - 播放：song/media/outer/url 公开外链，与网页播放器匿名播放同源；
 *    解析时用 Range 预检确认最终响应是音频（免费可播），
 *    需要会员 / 无版权的歌直接如实报错，绝不伪装成播放失败。
 *  - 歌词：music.163.com 公开歌词接口。
 *  - 网络：只走 yuune.http 原生桥接（桥内自动跟随 302 重定向）。
 *
 * 合规：只聚合公开可匿名播放的内容，不破解 VIP、不绕过任何登录 / 加密。
 */
(function (yuune) {
  'use strict';

  var UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
    '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

  var API = {
    search: 'https://music.163.com/api/search/get/web',
    lyric: 'https://music.163.com/api/song/lyric',
    outerUrl: 'https://music.163.com/song/media/outer/url',
  };

  var PAGE_SIZE = 20;

  function baseHeaders() {
    return {
      'User-Agent': UA,
      Referer: 'https://music.163.com/',
      Cookie: 'os=pc; appver=2.9.7',
    };
  }

  /** 轻量 GET：走 YSP 原生网络桥接（自动跟随 302），返回 { status, text, headers } */
  async function httpGet(url, config) {
    var cfg = config || {};
    var res = await yuune.http(url, {
      method: cfg.method || 'GET',
      headers: cfg.headers || baseHeaders(),
      timeout: cfg.timeout || 12000,
    });
    var text = res && typeof res.text === 'string' ? res.text : '';
    var data = text;
    try {
      data = JSON.parse(text);
    } catch (e) {
      /* 保留纯文本 */
    }
    var headerMap = {};
    if (res && res.headers && typeof res.headers === 'object') {
      var keys = Object.keys(res.headers);
      for (var i = 0; i < keys.length; i++) {
        headerMap[keys[i].toLowerCase()] = String(res.headers[keys[i]]);
      }
    }
    return {
      status: (res && res.status) || 0,
      text: text,
      data: data,
      contentType: headerMap['content-type'] || '',
    };
  }

  /** 网易云风控/限流的响应码：如实上抛，让 App 提示稍后再试，而不是静默当成「没这首歌」 */
  function assertNotBlocked(data) {
    var code = data && typeof data === 'object' ? Number(data.code) : 0;
    if (code === 405) {
      throw new Error('网易云搜索被限流 (405)，请稍后再试');
    }
    if (code === -462 || code === 460 || code === -460) {
      throw new Error('网易云触发风控验证 (-462)，请稍后再试');
    }
  }

  function joinArtists(song) {
    var list = Array.isArray(song.artists) ? song.artists : [];
    var names = [];
    for (var i = 0; i < list.length; i++) {
      var name = list[i] && list[i].name ? String(list[i].name).trim() : '';
      if (name && names.indexOf(name) < 0) {
        names.push(name);
      }
    }
    return names.join('/');
  }

  function mapSong(song) {
    if (!song || song.id == null || !song.name) {
      return null;
    }
    var album = song.album || {};
    var item = {
      id: String(song.id),
      title: String(song.name),
      artist: joinArtists(song) || '未知歌手',
      album: album.name ? String(album.name) : '',
      duration: Number(song.duration) > 0 ? Number(song.duration) : 0,
      artwork: album.picUrl ? String(album.picUrl) : '',
    };
    if (song.fee != null) {
      item.fee = String(song.fee);
    }
    return item;
  }

  async function search(keyword, page) {
    var safePage = Math.max(1, Math.round(Number(page) || 1));
    var offset = (safePage - 1) * PAGE_SIZE;
    var query = API.search +
      '?s=' + encodeURIComponent(String(keyword || '')) +
      '&type=1&limit=' + PAGE_SIZE + '&offset=' + offset;
    var res = await httpGet(query, { timeout: 15000 });
    assertNotBlocked(res.data);
    var result = res.data && res.data.result ? res.data.result : null;
    var songs = result && Array.isArray(result.songs) ? result.songs : [];
    var mapped = [];
    for (var i = 0; i < songs.length; i++) {
      var item = mapSong(songs[i]);
      if (item) {
        mapped.push(item);
      }
    }
    return mapped;
  }

  /**
   * 解析播放地址：与网页播放器匿名播放完全同源的公开外链。
   * 先用 1KB Range 预检：跟随 302 之后若不是音频，说明这首歌
   * 需要会员 / 暂无版权（网页端同样播不了），如实报错而不是让播放器黑屏。
   */
  async function resolve(musicItem) {
    var id = musicItem && musicItem.id != null ? String(musicItem.id) : '';
    if (!/^\d+$/.test(id)) {
      throw new Error('网易云音源缺少有效的歌曲 id');
    }
    var outer = API.outerUrl + '?id=' + id + '.mp3';
    var probe;
    try {
      probe = await httpGet(outer, {
        headers: {
          'User-Agent': UA,
          Referer: 'https://music.163.com/',
          Range: 'bytes=0-1023',
        },
        timeout: 12000,
      });
    } catch (e) {
      throw new Error('网易云直链预检失败：' + (e && e.message ? e.message : '网络异常'));
    }
    var type = String(probe.contentType || '').toLowerCase();
    var playable =
      (probe.status === 200 || probe.status === 206) &&
      type.indexOf('audio') >= 0;
    if (!playable) {
      throw new Error('这首歌需要网易云会员或暂无版权（网页端也无法匿名播放）');
    }
    return {
      url: outer,
      headers: {
        'User-Agent': UA,
        Referer: 'https://music.163.com/',
      },
    };
  }

  async function lyrics(musicItem) {
    var id = musicItem && musicItem.id != null ? String(musicItem.id) : '';
    if (!/^\d+$/.test(id)) {
      return '';
    }
    try {
      var query = API.lyric + '?id=' + id + '&lv=-1&kv=-1&tv=-1';
      var res = await httpGet(query, { timeout: 10000 });
      assertNotBlocked(res.data);
      var lrc = res.data && res.data.lrc && res.data.lrc.lrc
        ? String(res.data.lrc.lrc)
        : '';
      return lrc;
    } catch (e) {
      return '';
    }
  }

  // ==================== YSP 音源注册 ====================
  yuune.defineSource({
    id: 'yuune.netease',
    name: '网易云公开音源',
    version: '1.0.0',
    author: '予音原生音源',
    description: '网易云公开曲库：网页能匿名播放的歌这里直接能播，自动匹配失败后的第二道兜底',
    capabilities: ['search', 'resolve', 'lyrics'],
    search: search,
    resolve: resolve,
    lyrics: lyrics,
  });
})(window.yuune);
