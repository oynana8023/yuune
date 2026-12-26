/*
 * 予音原生音源运行时 · Yuune Source Protocol (YSP) v1
 * ------------------------------------------------------------------
 * 这是予音自有的音源契约，不依赖任何第三方插件规范。
 * 音源插件通过 yuune.defineSource({...}) 声明能力，直接调用宿主的
 * http / storage / crypto / env 原生能力，无需适配 axios、fetch 等垫片。
 */
(function () {
  'use strict';

  var sources = {};
  var httpSeq = 0;
  var httpPending = {};
  var env = {};

  function parseJsonOr(text, fallback) {
    if (typeof text !== 'string') return fallback;
    try {
      return JSON.parse(text);
    } catch (e) {
      return fallback;
    }
  }

  function errText(error) {
    if (!error) return '音源调用失败';
    if (typeof error === 'string') return error;
    return String(error.message || error);
  }

  /** 把运行时内的关键错误写回宿主运行日志（「我的 → 运行日志」可查看）。 */
  function hostLog(level, tag, message) {
    try {
      if (window.YuuneHost && typeof window.YuuneHost.log === 'function') {
        window.YuuneHost.log(String(level), String(tag), String(message).slice(0, 1200));
      }
    } catch (e) {
      // 日志失败不影响主流程
    }
  }

  function summarizeUrl(url) {
    var text = String(url || '');
    var query = text.indexOf('?');
    if (query < 0) return text;
    return text.slice(0, query) + '?<' + (text.length - query - 1) + 'chars>';
  }

  function hostResult(id, ok, payload) {
    try {
      window.YuuneHost.onResult(id, !!ok, payload == null ? '' : String(payload));
    } catch (e) {
      // 桥接不可用时忽略
    }
  }

  // 原生 requestAsync 的统一回调入口（与宿主桥接约定）
  window.__mfHttpResponse = function (id, raw) {
    var resolve = httpPending[id];
    if (!resolve) return;
    delete httpPending[id];
    resolve(parseJsonOr(raw, { status: 0, error: '响应解析失败' }));
  };

  /**
   * 原生 HTTP 请求：并发、支持自定义请求头与超时。
   * @param {string} url
   * @param {{method?:string, headers?:Object, body?:string, timeout?:number, binary?:boolean}} [options]
   * @returns {Promise<{status:number, ok:boolean, headers:Object, text:string, json:Function}>}
   */
  function http(url, options) {
    var opts = options || {};
    var req = {
      url: String(url || ''),
      method: String(opts.method || 'GET').toUpperCase(),
      headers: opts.headers || {},
      timeout: Math.max(1000, Math.min(60000, Number(opts.timeout) || 15000)),
    };
    if (opts.body != null) req.body = String(opts.body);
    if (opts.binary) req.binary = true;
    var id = 'yhttp' + (++httpSeq);
    // JS 侧兜底超时：即使原生回调丢失，Promise 也不会永久挂起导致播放卡在 loading
    var deadline = req.timeout * 2 + 8000;
    return new Promise(function (resolve) {
      var settled = false;
      var timer = null;
      function finish(value) {
        if (settled) return;
        settled = true;
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        delete httpPending[id];
        resolve(value);
      }
      httpPending[id] = finish;
      timer = setTimeout(function () {
        if (httpPending[id]) {
          hostLog('W', 'YSP/http', '超时 ' + req.method + ' ' + summarizeUrl(req.url) + ' (' + deadline + 'ms)');
          finish({
            status: 0,
            headers: {},
            text: '',
            error: '网络请求超时（' + deadline + 'ms）',
          });
        }
      }, deadline);
      try {
        var host = window.YuuneHost;
        if (!host || typeof host.requestAsync !== 'function') {
          var raw = host && typeof host.request === 'function'
            ? host.request(JSON.stringify(req))
            : '';
          finish(parseJsonOr(raw, {
            status: 0,
            headers: {},
            text: '',
            error: '宿主不支持异步网络请求',
          }));
          return;
        }
        host.requestAsync(
          JSON.stringify({ id: id, payload: JSON.stringify(req), timeout: req.timeout }),
        );
      } catch (e) {
        hostLog('E', 'YSP/http', errText(e));
        finish({ status: 0, headers: {}, text: '', error: errText(e) });
      }
    }).then(function (res) {
      var status = Number(res && res.status) || 0;
      var body = res && res.body != null ? String(res.body) : '';
      var error = res && res.error ? String(res.error) : undefined;
      if (status === 0 || status >= 400) {
        hostLog(
          'W',
          'YSP/http',
          (error ? error : 'HTTP ' + status) + ' ' + req.method + ' ' + summarizeUrl(req.url),
        );
      }
      return {
        status: status,
        ok: status >= 200 && status < 300,
        headers: (res && res.headers) || {},
        text: body,
        error: error,
        json: function () {
          return JSON.parse(body);
        },
      };
    });
  }

  function cryptoApi() {
    var C = window.CryptoJS;
    if (!C) return {};
    function keyed(algo, message, key, isHmac) {
      var m = C.enc.Utf8.parse(String(message == null ? '' : message));
      var out = isHmac
        ? algo(message, C.enc.Utf8.parse(String(key || '')))
        : algo(m);
      return out.toString(C.enc.Hex);
    }
    return {
      md5: function (s) {
        return keyed(C.MD5, s, '', false);
      },
      sha1: function (s) {
        return keyed(C.SHA1, s, '', false);
      },
      sha256: function (s) {
        return keyed(C.SHA256, s, '', false);
      },
      hmacSha1: function (s, k) {
        return keyed(C.HmacSHA1, s, k, true);
      },
      hmacSha256: function (s, k) {
        return keyed(C.HmacSHA256, s, k, true);
      },
      base64: function (s) {
        return C.enc.Base64.stringify(C.enc.Utf8.parse(String(s || '')));
      },
      hex: function (bytes) {
        return C.enc.Hex.stringify(C.lib.WordArray.create(bytes));
      },
    };
  }

  var storageApi = {
    get: function (key) {
      try {
        return window.localStorage.getItem('yuune_src_' + key);
      } catch (e) {
        return null;
      }
    },
    set: function (key, value) {
      try {
        window.localStorage.setItem('yuune_src_' + key, String(value));
        return true;
      } catch (e) {
        return false;
      }
    },
    remove: function (key) {
      try {
        window.localStorage.removeItem('yuune_src_' + key);
      } catch (e) {
        // 忽略
      }
    },
  };

  /** 音源插件注册入口：yuune.defineSource({ id, name, version, capabilities, search, resolve, lyrics, collection }) */
  function defineSource(definition) {
    if (!definition || typeof definition !== 'object') {
      throw new Error('YSP 音源定义必须是对象');
    }
    var id = String(definition.id || '').trim();
    var name = String(definition.name || '').trim();
    var version = String(definition.version || '1.0.0').trim();
    if (!/^[a-z0-9][a-z0-9._-]{1,47}$/i.test(id)) {
      throw new Error('YSP 音源 id 需为 2-48 位字母、数字或 . _ -');
    }
    if (!name) {
      throw new Error('YSP 音源缺少 name');
    }
    var methods = [];
    ['search', 'resolve', 'lyrics', 'collection'].forEach(function (method) {
      if (typeof definition[method] === 'function') methods.push(method);
    });
    if (methods.length === 0) {
      throw new Error('YSP 音源至少需实现 search / resolve / lyrics 之一');
    }
    var def = Object.assign({}, definition, {
      id: id,
      name: name,
      version: version,
      capabilities: methods,
    });
    sources[id] = def;
    return def;
  }

  window.yuune = {
    protocol: 'YSP/1',
    defineSource: defineSource,
    http: http,
    storage: storageApi,
    crypto: cryptoApi(),
    env: env,
    sleep: function (ms) {
      return new Promise(function (resolve) {
        setTimeout(resolve, Math.max(0, Number(ms) || 0));
      });
    },
  };

  window.__yuuneLoad = function (payloadJson) {
    var payload = parseJsonOr(payloadJson, null);
    if (!payload || !payload.id) return;
    try {
      var key = String(payload.pluginId || '');
      env = payload.env || {};
      // 通过 Function 执行插件源码，显式注入 window 与自有 yuune 对象
      var runner = new Function('window', 'yuune', 'module', 'exports', String(payload.source || ''));
      runner(window, window.yuune, { exports: {} }, {});
      var def = sources[key];
      if (!def) {
        // 插件可能用与 pluginId 不同的 id，取最后一次注册的定义
        var ids = Object.keys(sources);
        if (ids.length === 1) def = sources[ids[0]];
      }
      if (!def) throw new Error('音源未调用 yuune.defineSource 注册');
      hostResult(payload.id, true, JSON.stringify({
        id: def.id,
        name: def.name,
        version: def.version,
        author: def.author || undefined,
        description: def.description || undefined,
        capabilities: def.capabilities,
      }));
    } catch (error) {
      hostLog('E', 'YSP/load', errText(error));
      hostResult(payload.id, false, errText(error));
    }
  };

  window.__yuuneInvoke = function (payloadJson) {
    var payload = parseJsonOr(payloadJson, null);
    if (!payload || !payload.id) return;
    Promise.resolve()
      .then(function () {
        var def = sources[payload.pluginId];
        if (!def) def = sources[Object.keys(sources)[0]];
        if (!def) throw new Error('音源尚未加载');
        var fn = def[payload.method];
        if (typeof fn !== 'function') {
          throw new Error('音源不支持方法：' + payload.method);
        }
        var args = parseJsonOr(payload.args, []);
        if (!Array.isArray(args)) args = [args];
        return fn.apply(def, args);
      })
      .then(function (result) {
        hostResult(payload.id, true, JSON.stringify(result == null ? '' : result));
      })
      .catch(function (error) {
        hostLog('E', 'YSP/' + payload.method, errText(error));
        hostResult(payload.id, false, errText(error));
      });
  };
})();
