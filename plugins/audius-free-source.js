/**
 * 予音 Yuune · 免费正版音源插件 v4（MusicFree 兼容格式）
 * ------------------------------------------------------------------
 * 数据源：Audius —— 去中心化音乐平台，音乐人自主上传并授权免费在线收听。
 * 歌词：LRCLIB —— 公共同步歌词库。
 *
 * v4 优化（针对「搜索半分钟才出结果」「歌源少」）：
 *  1. 搜索秒开：移除 v3 在 search 阶段的逐曲网络探测（沙箱桥接请求被串行化，
 *     探测 20 首 ≈ 50s）。改为纯本地启发式规则预判风险，零网络开销。
 *     探测/校验下沉到 getMediaSource（点击时才发生，且带节点轮换兜底）。
 *  2. 歌源扩容：limit 提升到 50；同一关键词自动合并「前排多页」结果（并发），
 *     去重后一次返回，显著增加可搜到的曲目数量。
 *  3. 保留：节点缓存 + 失败轮换、封面/时长/歌手、歌词多级匹配。
 *
 * 设计原则：
 *  - 只收录「可完整免费收听」的曲目，过滤付费门控内容。不含 VIP 破解逻辑。
 *  - 标题命中「疑似搬运/侵权高风险」特征的曲目会被降权或剔除（这类内容常被
 *    平台限流导致 403，且版权归属不清），不进入结果。
 *
 * 导入方式：予音 App → 我的 → 音源插件 → 导入本地文件，选择本 .js 文件。
 * ------------------------------------------------------------------
 */

(function () {
  'use strict';

  var axios = require('axios');

  var APP_NAME = 'YuuneFreeSource';
  var NODE_LIST_URL = 'https://api.audius.co';
  var FALLBACK_NODES = [
    'https://discoveryprovider.audius.co',
    'https://discoveryprovider2.audius.co',
    'https://discoveryprovider3.audius.co',
  ];

  var PAGE_SIZE = 50; // 单页条数（Audius 上限内取较大值）
  var EXTRA_PAGES = 1; // 首屏之外额外并发拉取的页数，用于扩容结果

  var nodeCache = { list: null, at: 0 };
  var NODE_CACHE_TTL = 5 * 60 * 1000;
  var inflightNodeFetch = null;

  function normalizeNode(host) {
    return String(host || '').replace(/\/+$/, '');
  }

  function withAppName(path) {
    var sep = path.indexOf('?') >= 0 ? '&' : '?';
    return path + sep + 'app_name=' + encodeURIComponent(APP_NAME);
  }

  // ---------- 节点管理 ----------

  function getNodes() {
    var now = Date.now();
    if (nodeCache.list && nodeCache.list.length && now - nodeCache.at < NODE_CACHE_TTL) {
      return Promise.resolve(nodeCache.list);
    }
    if (inflightNodeFetch) {
      return inflightNodeFetch;
    }
    inflightNodeFetch = axios
      .get(NODE_LIST_URL, { timeout: 6000 })
      .then(function (res) {
        var data = res && res.data;
        var list = data && Array.isArray(data.data) ? data.data : [];
        var nodes = list.map(normalizeNode).filter(function (n) {
          return /^https?:\/\//i.test(n);
        });
        if (!nodes.length) {
          nodes = FALLBACK_NODES.slice();
        }
        // 把已知稳定的节点排到前面，减少探测失败重试。
        nodes.sort(function (a, b) {
          var pa = FALLBACK_NODES.indexOf(a) >= 0 ? 0 : 1;
          var pb = FALLBACK_NODES.indexOf(b) >= 0 ? 0 : 1;
          return pa - pb;
        });
        nodeCache = { list: nodes, at: Date.now() };
        return nodes;
      })
      .catch(function () {
        var nodes = FALLBACK_NODES.slice();
        nodeCache = { list: nodes, at: Date.now() };
        return nodes;
      })
      .then(function (nodes) {
        inflightNodeFetch = null;
        return nodes;
      });
    return inflightNodeFetch;
  }

  function requestAcrossNodes(buildPath, extraConfig) {
    return getNodes().then(function (nodes) {
      var ordered = nodes.concat(
        FALLBACK_NODES.filter(function (n) {
          return nodes.indexOf(n) < 0;
        }),
      );
      var lastError = null;

      function attempt(index) {
        if (index >= ordered.length) {
          return Promise.reject(lastError || new Error('所有 Audius 节点均不可用'));
        }
        var url = ordered[index] + buildPath(ordered[index]);
        var config = Object.assign({ timeout: 8000 }, extraConfig || {});
        return axios
          .get(url, config)
          .then(function (res) {
            return { data: res && res.data, node: ordered[index] };
          })
          .catch(function (err) {
            lastError = err;
            return attempt(index + 1);
          });
      }
      return attempt(0);
    });
  }

  // ---------- 字段规范化 ----------

  function text(value) {
    if (typeof value === 'string') {
      return value.trim();
    }
    if (typeof value === 'number' || typeof value === 'boolean') {
      return String(value);
    }
    return '';
  }

  function pickCover(artwork) {
    if (!artwork || typeof artwork !== 'object') {
      return '';
    }
    var candidate =
      artwork['1000x1000'] || artwork['480x480'] || artwork['150x150'] || '';
    if (candidate && candidate.indexOf('//') === 0) {
      candidate = 'https:' + candidate;
    }
    return text(candidate);
  }

  function artistName(track) {
    var user = track && track.user;
    if (user && typeof user === 'object') {
      return text(user.name) || text(user.handle) || '未知歌手';
    }
    return '未知歌手';
  }

  function isFreelyPlayable(track) {
    if (!track || typeof track !== 'object') {
      return false;
    }
    if (track.is_streamable !== true) {
      return false;
    }
    if (track.is_stream_gated === true || track.is_download_gated === true) {
      return false;
    }
    if (track.is_available === false || track.is_delete === true) {
      return false;
    }
    if (track.is_unlisted === true) {
      return false;
    }
    return text(track.id).length > 0;
  }

  // ---------- 风险预判（纯本地，零网络开销） ----------

  // 命中这些特征的标题多为「用户搬运的商业录音」，版权归属不清且常被平台限流 403。
  // 这类内容与「正规免费授权」定位不符，直接剔除，既提速又降低点击失败率。
  var RISK_ARTIST_PATTERN =
    /(周\s*杰\s*伦|林\s*俊\s*杰|蔡\s*依\s*林|五\s*月\s*天|陈\s*奕\s*迅|张\s*学\s*友|刘\s*德\s*华|Taylor\s?Swift|Ed\s?Sheeran|Billie\s?Eilish|Drake|周\s*深|毛\s*不\s*易|邓\s*紫\s*棋)/i;
  var COVER_PATTERN =
    /(cover|翻唱|伴奏|纯音乐|inst\.?|instrumental|karaoke|卡拉OK|升调|降调)/i;

  function riskScore(track) {
    var title = text(track.title);
    var score = 0;
    // Audius 是音乐人自主上传平台，商业巨星的正式录音不会在此上架。
    // 标题含知名商业歌手名 → 几乎必为用户搬运（版权存疑、常被限流 403）。
    if (RISK_ARTIST_PATTERN.test(title)) {
      score += 3;
    }
    // 明显的翻唱/伴奏/纯音乐搬运标记。
    if (COVER_PATTERN.test(title)) {
      score += 1;
    }
    return score;
  }

  function streamUrl(node, id) {
    return (
      normalizeNode(node || FALLBACK_NODES[0]) +
      '/v1/tracks/' +
      encodeURIComponent(id) +
      '/stream?app_name=' +
      encodeURIComponent(APP_NAME)
    );
  }

  // ---------- 播放可用性校验（下沉到 getMediaSource，带节点轮换） ----------

  // Range 只取 1 字节，避免下载整首。沙箱桥接请求会被串行，故只在点击单曲时调用。
  function probePlayable(url) {
    return axios
      .get(url, {
        timeout: 3500,
        headers: { Range: 'bytes=0-0' },
      })
      .then(function (res) {
        var status = res && res.status;
        return status >= 200 && status < 300;
      })
      .catch(function () {
        return false;
      });
  }

  function streamOk(node, id) {
    return probePlayable(streamUrl(node, id));
  }

  // ---------- 歌词多级匹配 ----------

  // 清理歌名：去歌手前缀、Live/翻唱/伴奏等后缀、括号内容、多余空格。
  function cleanSongTitle(title, artist) {
    var t = text(title);
    var a = text(artist);

    var dash = /^(.{1,30}?)\s*[-–—]\s*(.{1,120})$/.exec(t);
    if (dash) {
      var left = dash[1].trim();
      var right = dash[2].trim();
      var aTokens = a.replace(/[^\u4e00-\u9fa5a-z0-9]/gi, '').toLowerCase();
      var lTokens = left.replace(/[^\u4e00-\u9fa5a-z0-9]/gi, '').toLowerCase();
      if (aTokens && (aTokens.indexOf(lTokens) >= 0 || lTokens.indexOf(aTokens) >= 0)) {
        t = right;
      }
    }

    t = t
      .replace(/[\(（\[【][^)）\]】]*\)）\]】]/g, ' ')
      .replace(/\s*[-–—]?\s*(Live|现场|翻唱|cover|伴奏|inst\.?|instrumental|remix|版)\s*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    return t || text(title);
  }

  function parseLrcFrom(data) {
    if (!data || typeof data !== 'object') {
      return '';
    }
    return text(data.syncedLyrics) || text(data.plainLyrics) || '';
  }

  function lyricGet(title, artist) {
    var url =
      'https://lrclib.net/api/get?track_name=' +
      encodeURIComponent(title) +
      '&artist_name=' +
      encodeURIComponent(artist);
    return axios
      .get(url, {
        timeout: 8000,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'YuuneFreeSource/4.0 (MusicFree plugin)',
        },
      })
      .then(function (res) {
        return parseLrcFrom(res && res.data);
      })
      .catch(function () {
        return '';
      });
  }

  function lyricSearch(query) {
    var url = 'https://lrclib.net/api/search?q=' + encodeURIComponent(query);
    return axios
      .get(url, {
        timeout: 8000,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'YuuneFreeSource/4.0 (MusicFree plugin)',
        },
      })
      .then(function (res) {
        var data = res && res.data;
        if (!Array.isArray(data) || !data.length) {
          return '';
        }
        for (var i = 0; i < data.length && i < 5; i += 1) {
          var lrc = parseLrcFrom(data[i]);
          if (lrc) {
            return lrc;
          }
        }
        return '';
      })
      .catch(function () {
        return '';
      });
  }

  function fetchLyrics(title, artist) {
    var clean = cleanSongTitle(title, artist);
    return lyricGet(clean, artist).then(function (lrc) {
      if (lrc) {
        return lrc;
      }
      return lyricGet(clean, '').then(function (lrc2) {
        if (lrc2) {
          return lrc2;
        }
        return lyricSearch(clean + ' ' + artist).then(function (lrc3) {
          if (lrc3) {
            return lrc3;
          }
          return lyricSearch(clean);
        });
      });
    });
  }

  // ---------- 曲目规范化 ----------

  function normalizeTrack(raw, node) {
    var id = text(raw.id);
    var durationSec = Number(raw.duration);
    return {
      id: id,
      title: text(raw.title) || '未命名曲目',
      artist: artistName(raw),
      album: text(raw.album) || '',
      artwork: pickCover(raw.artwork),
      duration: isFinite(durationSec) && durationSec > 0 ? durationSec * 1000 : 0,
      url: streamUrl(node, id),
      permalink: text(raw.permalink),
      license: text(raw.license),
      playCount: Number(raw.play_count) || 0,
      _risk: riskScore(raw),
    };
  }

  function byQuality(a, b) {
    // 低风险优先，其次按封面/时长完整度，再按热度。
    var ra = a._risk || 0;
    var rb = b._risk || 0;
    if (ra !== rb) {
      return ra - rb;
    }
    var aScore = (a.artwork ? 2 : 0) + (a.duration > 0 ? 1 : 0);
    var bScore = (b.artwork ? 2 : 0) + (b.duration > 0 ? 1 : 0);
    if (aScore !== bScore) {
      return bScore - aScore;
    }
    return (b.playCount || 0) - (a.playCount || 0);
  }

  // ---------- 插件定义（MusicFree 规范） ----------

  var plugin = {
    platform: '予音·免费正版（Audius）',
    version: '4.0.0',
    author: 'Yuune Community',
    description:
      '免费正版音源：仅收录音乐人授权、可完整在线收听的曲目（Audius），自动过滤付费门控与疑似搬运内容；搜索秒开、点击即播，歌词由 LRCLIB 提供。免注册、免密钥。',
    srcUrl: 'https://github.com/oynana8023/yuune',
    primaryKey: ['id'],
    supportedSearchType: ['music'],

    search: function (keyword, page, type) {
      var query = text(keyword);
      if (!query) {
        return Promise.resolve([]);
      }
      var currentPage = Number(page) > 0 ? Number(page) : 1;
      var offset = (currentPage - 1) * PAGE_SIZE;
      var seen = Object.create(null);
      var tracks = [];
      var pickedNode = FALLBACK_NODES[0];

      function pathFor(off) {
        return (
          '/v1/tracks/search?query=' +
          encodeURIComponent(query) +
          '&limit=' +
          PAGE_SIZE +
          '&offset=' +
          off
        );
      }

      // 首页必取；额外页并发拉取扩容（失败不影响首页结果）。
      var offsets = [offset];
      for (var p = 1; p <= EXTRA_PAGES; p += 1) {
        offsets.push(offset + p * PAGE_SIZE);
      }

      var requests = offsets.map(function (off) {
        return requestAcrossNodes(function () {
          return withAppName(pathFor(off));
        }).catch(function () {
          return null;
        });
      });

      return Promise.all(requests).then(function (results) {
        results.forEach(function (result) {
          if (!result) {
            return;
          }
          var data = result && result.data;
          var list = data && Array.isArray(data.data) ? data.data : [];
          if (list.length && pickedNode === FALLBACK_NODES[0]) {
            pickedNode = result.node || pickedNode;
          }
          for (var i = 0; i < list.length; i += 1) {
            var raw = list[i];
            if (!isFreelyPlayable(raw)) {
              continue;
            }
            var id = text(raw.id);
            if (seen[id]) {
              continue;
            }
            seen[id] = true;
            tracks.push(normalizeTrack(raw, pickedNode));
          }
        });

        tracks.sort(byQuality);
        // 剔除高风险搬运曲目（版权归属不清、常被限流 403），不做补位。
        var clean = tracks.filter(function (t) {
          return t._risk < 3;
        });
        return clean.map(function (t) {
          delete t._risk;
          return t;
        });
      });
    },

    getMediaSource: function (musicItem, quality) {
      var id = musicItem && text(musicItem.id);
      if (!id) {
        return Promise.reject(new Error('缺少曲目 ID'));
      }
      var existing = musicItem && text(musicItem.url);
      // 若搜索结果已带 http 直链，正常情况 yuune 不会调用这里（点击即播）。
      // 一旦被调用（如需要重新解析），做真实性校验并在失败时换节点。
      if (/^https?:\/\//i.test(existing)) {
        return streamOk((musicItem && musicItem._node) || FALLBACK_NODES[0], id).then(function (
          ok,
        ) {
          if (ok) {
            return existing;
          }
          return getNodes().then(function (nodes) {
            var candidates = (nodes || []).concat(FALLBACK_NODES);
            var tried = Object.create(null);
            var ordered = candidates.filter(function (n) {
              if (tried[n]) {
                return false;
              }
              tried[n] = true;
              return true;
            });
            var idx = 0;
            function next() {
              if (idx >= ordered.length) {
                return Promise.reject(new Error('该曲目当前不可播放（可能已被平台限制）'));
              }
              var node = ordered[idx++];
              return streamOk(node, id).then(function (good) {
                if (good) {
                  return streamUrl(node, id);
                }
                return next();
              });
            }
            return next();
          });
        });
      }
      return getNodes().then(function (nodes) {
        return streamUrl((nodes && nodes[0]) || FALLBACK_NODES[0], id);
      });
    },

    getLyric: function (musicItem) {
      var title = musicItem && text(musicItem.title);
      var artist = musicItem && text(musicItem.artist);
      if (!title) {
        return Promise.resolve('');
      }
      return fetchLyrics(title, artist);
    },
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = plugin;
  }
  return plugin;
})();
