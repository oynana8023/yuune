(function () {
  'use strict';

  var plugins = {};

  function errorMessage(error) {
    if (!error) {
      return '插件调用失败';
    }
    if (typeof error === 'string') {
      return error;
    }
    if (error.message) {
      return String(error.message);
    }
    try {
      return JSON.stringify(error);
    } catch (e) {
      return String(error);
    }
  }

  function hostResult(id, ok, payload) {
    try {
      window.YuuneHost.onResult(id, !!ok, payload == null ? '' : String(payload));
    } catch (e) {
      // 桥接不可用时只能忽略
    }
  }

  function nativeRequest(payload) {
    return window.YuuneHost.request(payload);
  }

  var httpCallbackCounter = 0;
  var httpCallbacks = {};

  function nativeRequestAsync(payload) {
    return new Promise(function (resolve) {
      var host = window.YuuneHost;
      if (!host || typeof host.requestAsync !== 'function') {
        try {
          resolve(nativeRequest(payload));
        } catch (e) {
          resolve(JSON.stringify({ status: 0, error: errorMessage(e) }));
        }
        return;
      }
      var fallbackMs = 47000;
      try {
        var parsedPayload = JSON.parse(payload);
        var timeoutValue = Math.max(5000, Math.min(60000, Number(parsedPayload.timeout) || 15000));
        fallbackMs = timeoutValue + 32000;
      } catch (e) {
        // 使用默认兜底时长
      }
      var settled = false;
      var timer = null;
      function finish(raw) {
        if (settled) {
          return;
        }
        settled = true;
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        resolve(raw);
      }
      var id = 'h' + (++httpCallbackCounter);
      httpCallbacks[id] = finish;
      timer = setTimeout(function () {
        if (httpCallbacks[id]) {
          delete httpCallbacks[id];
          finish(JSON.stringify({ status: 0, error: '请求超时，请检查网络后重试' }));
        }
      }, fallbackMs);
      try {
        host.requestAsync(JSON.stringify({ id: id, payload: payload }));
      } catch (e) {
        delete httpCallbacks[id];
        finish(JSON.stringify({ status: 0, error: errorMessage(e) }));
      }
    });
  }

  window.__mfHttpResponse = function (id, raw) {
    var callback = httpCallbacks[id];
    if (!callback) {
      return;
    }
    delete httpCallbacks[id];
    callback(raw);
  };

  function isExtensibleObject(value) {
    return (
      value !== null &&
      (typeof value === 'object' || typeof value === 'function') &&
      Object.isExtensible(value)
    );
  }

  try {
    if (typeof window !== 'undefined' && !window.global) {
      window.global = window;
    }
  } catch (e) {
    // 忽略只读全局对象
  }

  function withDefault(value) {
    if (isExtensibleObject(value) && value.default === undefined) {
      try {
        value.default = value;
      } catch (e) {
        // 忽略不可写的 default
      }
    }
    return value;
  }

  // ---------- URL / headers ----------

  function appendParams(url, params) {
    if (!params || typeof params !== 'object') {
      return url;
    }
    var pairs = [];
    function push(key, value) {
      if (value === undefined || value === null) {
        return;
      }
      if (Array.isArray(value)) {
        value.forEach(function (item) {
          push(key, item);
        });
        return;
      }
      if (typeof value === 'object') {
        pairs.push(
          encodeURIComponent(key) + '=' + encodeURIComponent(JSON.stringify(value))
        );
      } else {
        pairs.push(
          encodeURIComponent(key) + '=' + encodeURIComponent(String(value))
        );
      }
    }
    Object.keys(params).forEach(function (key) {
      push(key, params[key]);
    });
    if (pairs.length === 0) {
      return url;
    }
    return url + (url.indexOf('?') >= 0 ? '&' : '?') + pairs.join('&');
  }

  if (typeof Headers === 'undefined') {
    var HeadersPolyfill = function (init) {
      if (!(this instanceof HeadersPolyfill)) {
        return new HeadersPolyfill(init);
      }
      this._map = {};
      var self = this;
      if (!init) {
        return;
      }
      if (Array.isArray(init)) {
        init.forEach(function (pair) {
          if (Array.isArray(pair) && pair.length >= 2) {
            self.append(pair[0], pair[1]);
          }
        });
      } else if (
        typeof init.forEach === 'function' &&
        typeof init.keys === 'function'
      ) {
        init.forEach(function (value, key) {
          self.append(key, value);
        });
      } else if (typeof init === 'object') {
        Object.keys(init).forEach(function (key) {
          self.append(key, init[key]);
        });
      }
    };
    HeadersPolyfill.prototype._key = function (name) {
      return String(name == null ? '' : name).toLowerCase();
    };
    HeadersPolyfill.prototype.append = function (name, value) {
      var key = this._key(name);
      var text = String(value == null ? '' : value);
      this._map[key] = this._map[key] ? this._map[key] + ', ' + text : text;
    };
    HeadersPolyfill.prototype.set = function (name, value) {
      this._map[this._key(name)] = String(value == null ? '' : value);
    };
    HeadersPolyfill.prototype.get = function (name) {
      var key = this._key(name);
      return Object.prototype.hasOwnProperty.call(this._map, key)
        ? this._map[key]
        : null;
    };
    HeadersPolyfill.prototype.has = function (name) {
      return Object.prototype.hasOwnProperty.call(this._map, this._key(name));
    };
    HeadersPolyfill.prototype.delete = function (name) {
      delete this._map[this._key(name)];
    };
    HeadersPolyfill.prototype.forEach = function (callback, thisArg) {
      var self = this;
      Object.keys(this._map).forEach(function (key) {
        callback.call(thisArg, self._map[key], key, self);
      });
    };
    HeadersPolyfill.prototype.keys = function () {
      return Object.keys(this._map);
    };
    HeadersPolyfill.prototype.values = function () {
      var self = this;
      return Object.keys(this._map).map(function (key) {
        return self._map[key];
      });
    };
    HeadersPolyfill.prototype.entries = function () {
      var self = this;
      var list = Object.keys(this._map).map(function (key) {
        return [key, self._map[key]];
      });
      if (typeof Symbol !== 'undefined' && Symbol.iterator) {
        list[Symbol.iterator] = function () {
          var index = 0;
          return {
            next: function () {
              return index < list.length
                ? { value: list[index++], done: false }
                : { value: undefined, done: true };
            },
          };
        };
      }
      return list;
    };
    window.Headers = HeadersPolyfill;
  }

  if (typeof FormData === 'undefined') {
    var FormDataPolyfill = function () {
      if (!(this instanceof FormDataPolyfill)) {
        return new FormDataPolyfill();
      }
      this._entries = [];
    };
    FormDataPolyfill.prototype._push = function (name, value, filename) {
      this._entries.push({
        name: String(name),
        value: value,
        filename:
          filename === undefined || filename === null ? null : String(filename),
      });
    };
    FormDataPolyfill.prototype.append = function (name, value, filename) {
      this._push(name, value, filename);
    };
    FormDataPolyfill.prototype.set = function (name, value, filename) {
      var key = String(name);
      this._entries = this._entries.filter(function (entry) {
        return entry.name !== key;
      });
      this._push(key, value, filename);
    };
    FormDataPolyfill.prototype.get = function (name) {
      var key = String(name);
      for (var i = 0; i < this._entries.length; i += 1) {
        if (this._entries[i].name === key) {
          return this._entries[i].value;
        }
      }
      return null;
    };
    FormDataPolyfill.prototype.getAll = function (name) {
      var key = String(name);
      return this._entries
        .filter(function (entry) {
          return entry.name === key;
        })
        .map(function (entry) {
          return entry.value;
        });
    };
    FormDataPolyfill.prototype.has = function (name) {
      return this.getAll(name).length > 0;
    };
    FormDataPolyfill.prototype.delete = function (name) {
      var key = String(name);
      this._entries = this._entries.filter(function (entry) {
        return entry.name !== key;
      });
    };
    FormDataPolyfill.prototype.forEach = function (callback, thisArg) {
      var self = this;
      this._entries.forEach(function (entry) {
        callback.call(thisArg, entry.value, entry.name, self);
      });
    };
    FormDataPolyfill.prototype.entries = function () {
      return this._entries.map(function (entry) {
        return [entry.name, entry.value];
      });
    };
    FormDataPolyfill.prototype.keys = function () {
      return this._entries.map(function (entry) {
        return entry.name;
      });
    };
    FormDataPolyfill.prototype.values = function () {
      return this._entries.map(function (entry) {
        return entry.value;
      });
    };
    window.FormData = FormDataPolyfill;
  }

  function normalizeHeaders(...sources) {
    var result = {};
    function addHeader(key, value) {
      if (key === undefined || key === null || value === undefined || value === null) {
        return;
      }
      var name = String(key).trim();
      if (!name) {
        return;
      }
      if (Array.isArray(value)) {
        result[name] = value
          .map(function (item) {
            return String(item);
          })
          .join(', ');
      } else if (typeof value === 'object') {
        try {
          result[name] = JSON.stringify(value);
        } catch (e) {
          result[name] = String(value);
        }
      } else {
        result[name] = String(value);
      }
    }
    function mergeSource(source) {
      if (!source || typeof source !== 'object') {
        return;
      }
      if (typeof Headers !== 'undefined' && source instanceof Headers) {
        try {
          source.forEach(function (value, key) {
            addHeader(key, value);
          });
          return;
        } catch (e) {
          // 回退到通用遍历
        }
      }
      if (Array.isArray(source)) {
        source.forEach(function (pair) {
          if (Array.isArray(pair) && pair.length >= 2) {
            addHeader(pair[0], pair[1]);
          }
        });
        return;
      }
      if (
        (typeof Map !== 'undefined' && source instanceof Map) ||
        (typeof source.forEach === 'function' &&
          typeof source.keys === 'function' &&
          typeof source.get === 'function' &&
          source.__isAxiosHeaders !== true)
      ) {
        try {
          source.forEach(function (value, key) {
            addHeader(key, value);
          });
          return;
        } catch (e) {
          // 回退到 Object.keys
        }
      }
      Object.keys(source).forEach(function (key) {
        var value = source[key];
        var lower = key.toLowerCase();
        if (
          (lower === 'common' ||
            lower === 'get' ||
            lower === 'post' ||
            lower === 'put' ||
            lower === 'patch' ||
            lower === 'delete' ||
            lower === 'head' ||
            lower === 'options') &&
          value &&
          typeof value === 'object' &&
          !Array.isArray(value)
        ) {
          mergeSource(value);
          return;
        }
        addHeader(key, value);
      });
    }
    sources.forEach(mergeSource);
    return result;
  }

  function getHeaderValue(headers, target) {
    if (!headers || typeof headers !== 'object') {
      return '';
    }
    var key = findHeaderKey(headers, target);
    return key ? String(headers[key]) : '';
  }

  function base64ToBytes(text) {
    try {
      var binary = atob(String(text || ''));
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      return bytes;
    } catch (e) {
      return new Uint8Array(0);
    }
  }

  function textToBytes(text) {
    if (typeof TextEncoder !== 'undefined') {
      try {
        return new TextEncoder().encode(String(text || ''));
      } catch (e) {
        // 回退到手动 UTF-8 编码
      }
    }
    var value = String(text || '');
    var encoded = unescape(encodeURIComponent(value));
    var bytes = new Uint8Array(encoded.length);
    for (var i = 0; i < encoded.length; i += 1) {
      bytes[i] = encoded.charCodeAt(i);
    }
    return bytes;
  }

  function bytesToBase64(bytes) {
    if (!bytes || bytes.length === 0) {
      return '';
    }
    var binary = '';
    var chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(
        null,
        Array.prototype.slice.call(bytes, i, i + chunk)
      );
    }
    return btoa(binary);
  }

  function bytesToArrayBuffer(bytes) {
    if (typeof ArrayBuffer === 'undefined') {
      return bytes;
    }
    if (!bytes || bytes.byteLength === 0) {
      return new ArrayBuffer(0);
    }
    return bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength
    );
  }

  function findHeaderKey(headers, target) {
    var lower = target.toLowerCase();
    return Object.keys(headers).find(function (key) {
      return key.toLowerCase() === lower;
    });
  }

  function makeError(message, config, response) {
    var error = new Error(message);
    error.name = 'AxiosError';
    error.isAxiosError = true;
    error.config = config;
    if (response) {
      error.response = response;
    }
    return error;
  }

  function parseResponseBody(raw, responseType) {
    var body = raw.body;
    var contentType = getHeaderValue(raw.headers || {}, 'content-type').toLowerCase();
    if (responseType === 'arraybuffer') {
      var bytes = raw.binary ? base64ToBytes(body) : textToBytes(body);
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    }
    if (responseType === 'blob') {
      var blobBytes = raw.binary ? base64ToBytes(body) : textToBytes(body);
      if (typeof Blob !== 'undefined') {
        return new Blob([blobBytes], { type: contentType || 'application/octet-stream' });
      }
      return blobBytes.buffer.slice(
        blobBytes.byteOffset,
        blobBytes.byteOffset + blobBytes.byteLength
      );
    }
    if (responseType === 'text' || responseType === 'stream') {
      return body;
    }
    if (responseType === 'json') {
      try {
        return JSON.parse(body);
      } catch (e) {
        return body;
      }
    }
    if (
      contentType.indexOf('application/json') >= 0 ||
      contentType.indexOf('+json') >= 0
    ) {
      try {
        return JSON.parse(body);
      } catch (e) {
        return body;
      }
    }
    return body;
  }

  function resolveRequestUrl(config) {
    var url = config.url ? String(config.url) : '';
    var base = config.baseURL ? String(config.baseURL) : '';
    if (base && url && !/^https?:\/\//i.test(url) && url.indexOf('//') !== 0) {
      url = base.replace(/\/+$/, '') + '/' + url.replace(/^\/+/, '');
    }
    if (config.params) {
      var serializer =
        typeof config.paramsSerializer === 'function'
          ? config.paramsSerializer
          : config.paramsSerializer && config.paramsSerializer.serialize;
      if (typeof serializer === 'function') {
        try {
          var serialized = serializer(config.params);
          if (serialized) {
            url += (url.indexOf('?') >= 0 ? '&' : '?') + serialized;
          }
        } catch (e) {
          url = appendParams(url, config.params);
        }
      } else {
        url = appendParams(url, config.params);
      }
    }
    if (url.indexOf('//') === 0) {
      url = 'https:' + url;
    }
    return url;
  }

  function isBinaryData(value) {
    if (
      typeof ArrayBuffer === 'undefined' ||
      !value ||
      typeof value !== 'object'
    ) {
      return false;
    }
    return (
      value instanceof ArrayBuffer ||
      (typeof ArrayBuffer.isView === 'function' && ArrayBuffer.isView(value))
    );
  }

  function prepareRequestBody(data, headers) {
    if (data === undefined || data === null) {
      return Promise.resolve({ body: null, bodyBase64: null });
    }
    if (typeof data === 'string') {
      return Promise.resolve({ body: data, bodyBase64: null });
    }
    if (
      typeof URLSearchParams !== 'undefined' &&
      data instanceof URLSearchParams
    ) {
      if (!findHeaderKey(headers, 'content-type')) {
        headers['Content-Type'] = 'application/x-www-form-urlencoded';
      }
      return Promise.resolve({ body: data.toString(), bodyBase64: null });
    }
    if (typeof FormData !== 'undefined' && data instanceof FormData) {
      return serializeFormData(data).then(function (multipart) {
        if (!findHeaderKey(headers, 'content-type')) {
          headers['Content-Type'] = multipart.contentType;
        }
        return {
          body: null,
          bodyBase64: bytesToBase64(multipart.bytes),
        };
      });
    }
    if (isBinaryData(data)) {
      return Promise.resolve({
        body: null,
        bodyBase64: bytesToBase64(resolveFetchBytes(data)),
      });
    }
    if (typeof Blob !== 'undefined' && data instanceof Blob) {
      return readBlobBytes(data).then(function (bytes) {
        if (!findHeaderKey(headers, 'content-type') && data.type) {
          headers['Content-Type'] = data.type;
        }
        return {
          body: null,
          bodyBase64: bytesToBase64(bytes),
        };
      });
    }
    var json;
    try {
      json = JSON.stringify(data);
    } catch (e) {
      json = String(data);
    }
    if (!findHeaderKey(headers, 'content-type')) {
      headers['Content-Type'] = 'application/json';
    }
    return Promise.resolve({ body: json, bodyBase64: null });
  }

  function requestNative(config) {
    config = config || {};
    return new Promise(function (resolve, reject) {
      if (config.cancelToken && config.cancelToken.reason) {
        reject(config.cancelToken.reason);
        return;
      }
      var url = resolveRequestUrl(config);
      if (!url) {
        reject(makeError('请求地址为空', config));
        return;
      }
      if (url.indexOf('http://') !== 0 && url.indexOf('https://') !== 0) {
        reject(makeError('仅支持 http(s) 网络请求', config));
        return;
      }
      var method = String(config.method || 'GET').toUpperCase();
      var headers = normalizeHeaders(config.headers || {});
      if (config.auth && config.auth.username !== undefined) {
        try {
          var basic = btoa(
            String(config.auth.username) + ':' + String(config.auth.password || '')
          );
          if (!findHeaderKey(headers, 'authorization')) {
            headers.Authorization = 'Basic ' + basic;
          }
        } catch (e) {
          // 忽略非 ASCII 凭据
        }
      }
      var responseType = config.responseType;
      var binary = responseType === 'arraybuffer' || responseType === 'blob';
      var preparePromise;
      try {
        preparePromise = prepareRequestBody(config.data, headers);
      } catch (e) {
        reject(makeError(errorMessage(e), config));
        return;
      }
      preparePromise.then(
        function (prepared) {
          var payload = JSON.stringify({
            url: url,
            method: method,
            headers: headers,
            body: prepared.body,
            bodyBase64: prepared.bodyBase64,
            timeout: config.timeout || 15000,
            binary: binary,
          });
          var requestPromise = nativeRequestAsync(payload);
          if (config.cancelToken && config.cancelToken.promise) {
            requestPromise = Promise.race([
              requestPromise,
              config.cancelToken.promise.then(function (reason) {
                throw reason;
              }),
            ]);
          }
          requestPromise.then(
            function (rawText) {
              var raw;
              try {
                raw = JSON.parse(rawText);
              } catch (e) {
                reject(makeError('网络响应格式错误', config));
                return;
              }
              if (!raw || raw.status === 0 || raw.error) {
                reject(makeError((raw && raw.error) || '网络请求失败', config));
                return;
              }
              var response = {
                data: parseResponseBody(raw, responseType),
                status: raw.status,
                statusText: String(raw.status),
                headers: raw.headers || {},
                config: config,
                request: {},
              };
              var validate =
                typeof config.validateStatus === 'function'
                  ? config.validateStatus
                  : function (status) {
                      return status >= 200 && status < 300;
                    };
              var valid = false;
              try {
                valid = !!validate(raw.status);
              } catch (e) {
                valid = raw.status >= 200 && raw.status < 300;
              }
              if (valid) {
                resolve(response);
              } else {
                reject(
                  makeError(
                    'Request failed with status code ' + raw.status,
                    config,
                    response
                  )
                );
              }
            },
            function (error) {
              reject(
                error && error.isAxiosError
                  ? error
                  : makeError(errorMessage(error), config)
              );
            }
          );
        },
        function (error) {
          reject(makeError(errorMessage(error), config));
        }
      );
    });
  }

  // ---------- axios 兼容层 ----------

  function mergeConfig(base, extra) {
    var result = {};
    Object.keys(base || {}).forEach(function (key) {
      result[key] = base[key];
    });
    Object.keys(extra || {}).forEach(function (key) {
      if (key === 'headers') {
        result.headers = normalizeHeaders(
          (base && base.headers) || {},
          extra.headers || {}
        );
      } else if (extra[key] !== undefined) {
        result[key] = extra[key];
      }
    });
    if (!result.headers) {
      result.headers = {};
    }
    return result;
  }

  function createInterceptorManager() {
    var handlers = [];
    return {
      use: function (fulfilled, rejected) {
        var id = handlers.length;
        handlers.push({ fulfilled: fulfilled, rejected: rejected });
        return id;
      },
      eject: function (id) {
        if (id >= 0 && id < handlers.length) {
          handlers[id] = null;
        }
      },
      _handlers: handlers,
    };
  }

  function createAxios(defaults) {
    var instance = function (config) {
      return instance.request(config);
    };
    instance.defaults = mergeConfig({ headers: {} }, defaults || {});
    instance.interceptors = {
      request: createInterceptorManager(),
      response: createInterceptorManager(),
    };
    instance.request = function (config) {
      var merged = mergeConfig(instance.defaults, config || {});
      var chain = Promise.resolve(merged);
      (instance.interceptors.request._handlers || []).forEach(function (handler) {
        if (!handler) {
          return;
        }
        chain = chain.then(
          function (cfg) {
            if (handler.fulfilled) {
              var next = handler.fulfilled(cfg);
              return next === undefined ? cfg : next;
            }
            return cfg;
          },
          function (error) {
            if (handler.rejected) {
              return handler.rejected(error);
            }
            throw error;
          }
        );
      });
      var promise = chain.then(function (cfg) {
        return requestNative(cfg);
      });
      (instance.interceptors.response._handlers || []).forEach(function (handler) {
        if (!handler) {
          return;
        }
        promise = promise.then(
          function (response) {
            return handler.fulfilled ? handler.fulfilled(response) : response;
          },
          function (error) {
            if (handler.rejected) {
              var recovered = handler.rejected(error);
              if (recovered !== undefined) {
                return recovered;
              }
            }
            throw error;
          }
        );
      });
      return promise;
    };
    ['get', 'delete', 'head', 'options'].forEach(function (method) {
      instance[method] = function (url, config) {
        return instance.request(
          Object.assign({}, config || {}, { url: url, method: method.toUpperCase() })
        );
      };
    });
    ['post', 'put', 'patch'].forEach(function (method) {
      instance[method] = function (url, data, config) {
        return instance.request(
          Object.assign({}, config || {}, {
            url: url,
            data: data,
            method: method.toUpperCase(),
          })
        );
      };
    });
    instance.create = function (config) {
      return createAxios(mergeConfig(instance.defaults, config || {}));
    };
    instance.getUri = function (config) {
      return resolveRequestUrl(mergeConfig(instance.defaults, config || {}));
    };
    return instance;
  }

  function CancelToken(executor) {
    var resolvePromise;
    this.promise = new Promise(function (resolve) {
      resolvePromise = resolve;
    });
    var token = this;
    if (typeof executor === 'function') {
      executor(function (message) {
        if (token.reason) {
          return;
        }
        var error = new Error(message || 'canceled');
        error.name = 'CanceledError';
        error.__CANCEL__ = true;
        token.reason = error;
        resolvePromise(error);
      });
    }
  }
  CancelToken.source = function () {
    var cancel;
    var token = new CancelToken(function (c) {
      cancel = c;
    });
    return { token: token, cancel: cancel };
  };

  function isCancel(value) {
    return !!(value && value.__CANCEL__);
  }

  var axios = createAxios({ headers: {} });
  axios.AxiosError = Error;
  axios.CancelToken = CancelToken;
  axios.Cancel = function (message) {
    var error = new Error(message || 'canceled');
    error.name = 'CanceledError';
    error.__CANCEL__ = true;
    return error;
  };
  axios.isAxiosError = function (error) {
    return !!(error && error.isAxiosError);
  };
  axios.isCancel = isCancel;
  axios.all = function (promises) {
    return Promise.all(promises);
  };
  axios.spread = function (fn) {
    return function (values) {
      return fn.apply(null, values);
    };
  };
  withDefault(axios);

  // ---------- cheerio 兼容层（基于 DOMParser） ----------

  function parseHtmlDocument(html, options) {
    if (typeof DOMParser === 'undefined') {
      return null;
    }
    var xmlMode = !!(options && (options.xmlMode || options.xml));
    return new DOMParser().parseFromString(
      String(html == null ? '' : html),
      xmlMode ? 'application/xml' : 'text/html'
    );
  }

  function wrapNodes(nodes) {
    var elements = Array.prototype.slice.call(nodes || []);
    var api = function (selector, context) {
      return queryWithin(elements, selector, context, api._document);
    };
    api._elements = elements;
    api._document = api._document || null;
    api.length = elements.length;
    elements.forEach(function (element, index) {
      api[index] = element;
    });

    function wrapResult(list) {
      var wrapped = wrapNodes(list);
      wrapped._document = api._document;
      return wrapped;
    }

    function collect(parentTraversal) {
      var found = [];
      elements.forEach(function (element) {
        if (!element) {
          return;
        }
        parentTraversal(element).forEach(function (node) {
          if (node && found.indexOf(node) < 0) {
            found.push(node);
          }
        });
      });
      return found;
    }

    api.each = function (fn) {
      elements.forEach(function (element, index) {
        fn.call(element, index, element);
      });
      return api;
    };
    api.get = function (index) {
      if (index === undefined) {
        return elements.slice();
      }
      return elements[index < 0 ? elements.length + index : index];
    };
    api.toArray = function () {
      return elements.slice();
    };
    api.eq = function (index) {
      var element = elements[index < 0 ? elements.length + index : index];
      var wrapped = wrapNodes(element ? [element] : []);
      wrapped._document = api._document;
      return wrapped;
    };
    api.first = function () {
      return api.eq(0);
    };
    api.last = function () {
      return api.eq(elements.length - 1);
    };
    api.text = function (value) {
      if (value !== undefined) {
        var text = String(value == null ? '' : value);
        elements.forEach(function (element) {
          if (element) {
            element.textContent = text;
          }
        });
        return api;
      }
      return elements
        .map(function (element) {
          return element ? element.textContent || '' : '';
        })
        .join('');
    };
    api.html = function (value) {
      if (value !== undefined) {
        var markup = String(value == null ? '' : value);
        elements.forEach(function (element) {
          if (element) {
            element.innerHTML = markup;
          }
        });
        return api;
      }
      return elements[0] ? elements[0].innerHTML : null;
    };
    api.attr = function (name, value) {
      var element = elements[0];
      if (!element || !element.getAttribute || name == null) {
        return undefined;
      }
      if (value !== undefined) {
        elements.forEach(function (target) {
          if (target && target.setAttribute) {
            if (value === null) {
              target.removeAttribute(String(name));
            } else {
              target.setAttribute(String(name), String(value));
            }
          }
        });
        return api;
      }
      var current = element.getAttribute(String(name));
      return current === null ? undefined : current;
    };
    api.removeAttr = function (name) {
      elements.forEach(function (element) {
        if (element && element.removeAttribute) {
          element.removeAttribute(String(name));
        }
      });
      return api;
    };
    api.prop = function (name) {
      var element = elements[0];
      return element ? element[name] : undefined;
    };
    api.data = function (name) {
      var element = elements[0];
      if (!element) {
        return undefined;
      }
      if (name === undefined) {
        return element.dataset || {};
      }
      var key = String(name);
      if (element.dataset && element.dataset[key] !== undefined) {
        return element.dataset[key];
      }
      return element.getAttribute('data-' + key) || undefined;
    };
    api.val = function () {
      var element = elements[0];
      return element ? element.value : undefined;
    };
    api.find = function (selector) {
      var found = [];
      elements.forEach(function (element) {
        if (element && element.querySelectorAll) {
          Array.prototype.slice
            .call(element.querySelectorAll(selector))
            .forEach(function (node) {
              if (found.indexOf(node) < 0) {
                found.push(node);
              }
            });
        }
      });
      var wrapped = wrapNodes(found);
      wrapped._document = api._document;
      return wrapped;
    };
    api.children = function (selector) {
      var found = [];
      elements.forEach(function (element) {
        Array.prototype.forEach.call((element && element.children) || [], function (child) {
          if (!selector || (child.matches && child.matches(selector))) {
            found.push(child);
          }
        });
      });
      var wrapped = wrapNodes(found);
      wrapped._document = api._document;
      return wrapped;
    };
    api.parent = function () {
      var found = [];
      elements.forEach(function (element) {
        var parent = element && element.parentElement;
        if (parent && found.indexOf(parent) < 0) {
          found.push(parent);
        }
      });
      var wrapped = wrapNodes(found);
      wrapped._document = api._document;
      return wrapped;
    };
    api.closest = function (selector) {
      var found = [];
      elements.forEach(function (element) {
        var match = element && element.closest ? element.closest(selector) : null;
        if (match && found.indexOf(match) < 0) {
          found.push(match);
        }
      });
      var wrapped = wrapNodes(found);
      wrapped._document = api._document;
      return wrapped;
    };
    api.filter = function (selector) {
      var kept;
      if (typeof selector === 'function') {
        kept = elements.filter(function (element, index) {
          return selector.call(element, index, element);
        });
      } else if (selector && selector.nodeType) {
        kept = elements.filter(function (element) {
          return element === selector;
        });
      } else if (selector && selector._elements) {
        kept = elements.filter(function (element) {
          return selector._elements.indexOf(element) >= 0;
        });
      } else {
        kept = elements.filter(function (element) {
          return element.matches && element.matches(String(selector));
        });
      }
      var wrapped = wrapNodes(kept);
      wrapped._document = api._document;
      return wrapped;
    };
    api.hasClass = function (className) {
      var element = elements[0];
      if (!element || !element.classList) {
        return false;
      }
      return String(className)
        .split(/\s+/)
        .filter(Boolean)
        .every(function (name) {
          return element.classList.contains(name);
        });
    };
    api.addClass = function (className) {
      var names = String(className || '')
        .split(/\s+/)
        .filter(Boolean);
      elements.forEach(function (element) {
        if (element && element.classList) {
          names.forEach(function (name) {
            element.classList.add(name);
          });
        }
      });
      return api;
    };
    api.removeClass = function (className) {
      var names = String(className || '')
        .split(/\s+/)
        .filter(Boolean);
      elements.forEach(function (element) {
        if (!element || !element.classList) {
          return;
        }
        if (!className) {
          element.removeAttribute('class');
          return;
        }
        names.forEach(function (name) {
          element.classList.remove(name);
        });
      });
      return api;
    };
    api.toggleClass = function (className, force) {
      var names = String(className || '')
        .split(/\s+/)
        .filter(Boolean);
      elements.forEach(function (element) {
        if (!element || !element.classList) {
          return;
        }
        names.forEach(function (name) {
          if (force === undefined) {
            element.classList.toggle(name);
          } else if (force) {
            element.classList.add(name);
          } else {
            element.classList.remove(name);
          }
        });
      });
      return api;
    };
    api.css = function (name, value) {
      var element = elements[0];
      if (!element || !name) {
        return undefined;
      }
      var key = String(name);
      if (value !== undefined) {
        elements.forEach(function (target) {
          if (target && target.style) {
            target.style[key] = String(value);
          }
        });
        return api;
      }
      if (element.style && element.style[key]) {
        return element.style[key];
      }
      if (element.style && element.style.getPropertyValue) {
        return element.style.getPropertyValue(key) || undefined;
      }
      return undefined;
    };
    api.next = function (selector) {
      return wrapResult(
        collect(function (element) {
          return element.nextElementSibling ? [element.nextElementSibling] : [];
        }).filter(function (node) {
          return !selector || (node.matches && node.matches(String(selector)));
        })
      );
    };
    api.prev = function (selector) {
      return wrapResult(
        collect(function (element) {
          return element.previousElementSibling
            ? [element.previousElementSibling]
            : [];
        }).filter(function (node) {
          return !selector || (node.matches && node.matches(String(selector)));
        })
      );
    };
    api.siblings = function (selector) {
      return wrapResult(
        collect(function (element) {
          if (!element.parentElement) {
            return [];
          }
          return Array.prototype.slice.call(element.parentElement.children);
        }).filter(function (node) {
          if (elements.indexOf(node) >= 0) {
            return false;
          }
          return !selector || (node.matches && node.matches(String(selector)));
        })
      );
    };
    api.parents = function (selector) {
      return wrapResult(
        collect(function (element) {
          var chain = [];
          var cursor = element.parentElement;
          while (cursor && cursor.nodeType === 1) {
            chain.push(cursor);
            cursor = cursor.parentElement;
          }
          return chain;
        }).filter(function (node) {
          return !selector || (node.matches && node.matches(String(selector)));
        })
      );
    };
    api.contents = function () {
      return wrapResult(
        collect(function (element) {
          return Array.prototype.slice.call(element.childNodes || []);
        })
      );
    };
    api.is = function (selector) {
      if (!selector) {
        return false;
      }
      if (typeof selector === 'function') {
        return elements.some(function (element, index) {
          return selector.call(element, index, element);
        });
      }
      if (selector._elements) {
        return elements.some(function (element) {
          return selector._elements.indexOf(element) >= 0;
        });
      }
      if (selector.nodeType) {
        return elements.indexOf(selector) >= 0;
      }
      return elements.some(function (element) {
        return !!(element && element.matches && element.matches(String(selector)));
      });
    };
    api.not = function (selector) {
      return wrapResult(
        elements.filter(function (element, index) {
          if (!selector) {
            return true;
          }
          if (typeof selector === 'function') {
            return !selector.call(element, index, element);
          }
          if (selector._elements) {
            return selector._elements.indexOf(element) < 0;
          }
          if (selector.nodeType) {
            return element !== selector;
          }
          return !(element && element.matches && element.matches(String(selector)));
        })
      );
    };
    api.has = function (selector) {
      return elements.some(function (element) {
        return !!(
          element &&
          element.querySelector &&
          element.querySelector(selector)
        );
      });
    };
    api.slice = function (start, end) {
      return wrapResult(elements.slice(start, end));
    };
    api.remove = function (selector) {
      var targets = selector ? api.filter(selector)._elements : elements;
      targets.forEach(function (element) {
        if (element && element.parentNode) {
          element.parentNode.removeChild(element);
        }
      });
      return api;
    };
    api.empty = function () {
      elements.forEach(function (element) {
        if (element) {
          element.innerHTML = '';
        }
      });
      return api;
    };
    function insertContent(content, prepend) {
      elements.forEach(function (element) {
        if (!element) {
          return;
        }
        var nodes = null;
        if (content && content._elements) {
          nodes = content._elements;
        } else if (content && content.nodeType) {
          nodes = [content];
        }
        if (nodes) {
          var frag = element.ownerDocument.createDocumentFragment();
          nodes.forEach(function (node) {
            frag.appendChild(node.cloneNode(true));
          });
          if (prepend && element.firstChild) {
            element.insertBefore(frag, element.firstChild);
          } else {
            element.appendChild(frag);
          }
          return;
        }
        var markup = String(content == null ? '' : content);
        if (prepend) {
          element.innerHTML = markup + element.innerHTML;
        } else {
          element.innerHTML = element.innerHTML + markup;
        }
      });
      return api;
    }
    api.append = function (content) {
      return insertContent(content, false);
    };
    api.prepend = function (content) {
      return insertContent(content, true);
    };
    api.clone = function () {
      return wrapResult(
        elements.map(function (element) {
          return element ? element.cloneNode(true) : element;
        })
      );
    };
    api.map = function (fn) {
      var mapped = [];
      elements.forEach(function (element, index) {
        var value = fn.call(element, index, element);
        if (value !== null && value !== undefined) {
          mapped.push(value);
        }
      });
      return {
        get: function () {
          return mapped;
        },
        toArray: function () {
          return mapped;
        },
        length: mapped.length,
      };
    };
    return api;
  }

  function queryWithin(rootElements, selector, context, doc) {
    if (selector === undefined || selector === null) {
      selector = 'root';
    }
    if (selector && selector.nodeType) {
      var single = wrapNodes([selector]);
      single._document = doc;
      return single;
    }
    if (selector && selector._elements) {
      var existing = wrapNodes(selector._elements);
      existing._document = doc;
      return existing;
    }
    if (Array.isArray(selector)) {
      var listed = wrapNodes(selector);
      listed._document = doc;
      return listed;
    }
    if (typeof selector === 'string' && selector.trim().charAt(0) === '<') {
      var ownerDoc = doc || (typeof document !== 'undefined' ? document : null);
      var container = ownerDoc ? ownerDoc.createElement('div') : null;
      if (container) {
        container.innerHTML = selector;
        var created = wrapNodes(container.childNodes);
        created._document = ownerDoc;
        return created;
      }
    }
    if (typeof selector !== 'string') {
      return wrapNodes([]);
    }
    if (selector === 'root') {
      var rootNodes = doc && doc.documentElement ? [doc.documentElement] : rootElements;
      var rootWrapped = wrapNodes(rootNodes);
      rootWrapped._document = doc;
      return rootWrapped;
    }
    var scope =
      context && context._elements && context._elements[0]
        ? context._elements[0]
        : doc;
    if (!scope || !scope.querySelectorAll) {
      return wrapNodes([]);
    }
    var nodes;
    try {
      nodes = Array.prototype.slice.call(scope.querySelectorAll(selector));
    } catch (e) {
      nodes = [];
    }
    var wrapped = wrapNodes(nodes);
    wrapped._document = doc;
    return wrapped;
  }

  function cheerioLoad(html, options) {
    var doc = parseHtmlDocument(html, options) || document;
    function $(selector, context) {
      return queryWithin([doc.documentElement], selector, context, doc);
    }
    $.root = function () {
      return queryWithin([doc.documentElement], 'root', null, doc);
    };
    $.text = function () {
      return doc.body
        ? doc.body.textContent || ''
        : (doc.documentElement && doc.documentElement.textContent) || '';
    };
    $.html = function (selector) {
      if (selector !== undefined) {
        return $(selector).html();
      }
      if (doc.body) {
        return doc.body.innerHTML;
      }
      if (doc.documentElement) {
        if (typeof XMLSerializer !== 'undefined') {
          try {
            return new XMLSerializer().serializeToString(doc.documentElement);
          } catch (e) {
            // 回退到 outerHTML
          }
        }
        return doc.documentElement.outerHTML || '';
      }
      return '';
    };
    $.xml = function () {
      return $.html();
    };
    $.contains = function (container, contained) {
      return !!(container && contained && container.contains && container.contains(contained));
    };
    return $;
  }

  var cheerio = {
    load: cheerioLoad,
    html: function (html) {
      return cheerioLoad(html).html();
    },
    text: function (html) {
      return cheerioLoad(html).text();
    },
  };
  withDefault(cheerio);

  // ---------- 轻量兼容库 ----------

  var he = {
    decode: function (value) {
      var text = String(value == null ? '' : value);
      if (typeof document !== 'undefined') {
        var textarea = document.createElement('textarea');
        textarea.innerHTML = text;
        return textarea.value;
      }
      return text;
    },
    encode: function (value) {
      return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#x27;');
    },
  };
  withDefault(he);

  var qs = {
    parse: function (text) {
      var output = {};
      String(text || '')
        .replace(/^\?/, '')
        .split('&')
        .forEach(function (pair) {
          if (!pair) {
            return;
          }
          var index = pair.indexOf('=');
          var rawKey = index >= 0 ? pair.slice(0, index) : pair;
          var rawValue = index >= 0 ? pair.slice(index + 1) : '';
          var key = rawKey;
          var value = rawValue;
          try {
            key = decodeURIComponent(rawKey.replace(/\+/g, ' '));
            value = decodeURIComponent(rawValue.replace(/\+/g, ' '));
          } catch (e) {
            // 保留原值
          }
          if (output[key] === undefined) {
            output[key] = value;
          } else if (Array.isArray(output[key])) {
            output[key].push(value);
          } else {
            output[key] = [output[key], value];
          }
        });
      return output;
    },
    stringify: function (input) {
      var parts = [];
      function add(key, value) {
        if (value === undefined || value === null) {
          return;
        }
        if (Array.isArray(value)) {
          value.forEach(function (item) {
            add(key, item);
          });
          return;
        }
        if (typeof value === 'object') {
          parts.push(
            encodeURIComponent(key) +
              '=' +
              encodeURIComponent(JSON.stringify(value))
          );
        } else {
          parts.push(
            encodeURIComponent(key) + '=' + encodeURIComponent(String(value))
          );
        }
      }
      Object.keys(input || {}).forEach(function (key) {
        add(key, input[key]);
      });
      return parts.join('&');
    },
  };
  withDefault(qs);

  function pad2(value) {
    return value < 10 ? '0' + value : String(value);
  }

  function createDayjs(input) {
    var date = input instanceof Date ? new Date(input.getTime()) : new Date(input === undefined || input === null ? Date.now() : input);
    var api = {
      _date: date,
      isValid: function () {
        return !isNaN(date.getTime());
      },
      valueOf: function () {
        return date.getTime();
      },
      unix: function () {
        return Math.floor(date.getTime() / 1000);
      },
      toDate: function () {
        return new Date(date.getTime());
      },
      toISOString: function () {
        return date.toISOString();
      },
      format: function (pattern) {
        var fmt = pattern || 'YYYY-MM-DD HH:mm:ss';
        return fmt
          .replace(/YYYY/g, String(date.getFullYear()))
          .replace(/YY/g, String(date.getFullYear()).slice(-2))
          .replace(/MM/g, pad2(date.getMonth() + 1))
          .replace(/DD/g, pad2(date.getDate()))
          .replace(/HH/g, pad2(date.getHours()))
          .replace(/mm/g, pad2(date.getMinutes()))
          .replace(/ss/g, pad2(date.getSeconds()));
      },
      add: function (amount, unit) {
        var next = new Date(date.getTime());
        var key = String(unit || 'millisecond').toLowerCase();
        if (key.indexOf('day') === 0) {
          next.setDate(next.getDate() + amount);
        } else if (key.indexOf('hour') === 0) {
          next.setHours(next.getHours() + amount);
        } else if (key.indexOf('minute') === 0) {
          next.setMinutes(next.getMinutes() + amount);
        } else if (key.indexOf('second') === 0) {
          next.setSeconds(next.getSeconds() + amount);
        } else if (key.indexOf('month') === 0) {
          next.setMonth(next.getMonth() + amount);
        } else if (key.indexOf('year') === 0) {
          next.setFullYear(next.getFullYear() + amount);
        } else {
          next.setTime(next.getTime() + amount);
        }
        return createDayjs(next);
      },
      startOf: function (unit) {
        var next = new Date(date.getTime());
        var key = String(unit || 'day').toLowerCase();
        if (key.indexOf('month') === 0) {
          next.setDate(1);
          next.setHours(0, 0, 0, 0);
        } else if (key.indexOf('year') === 0) {
          next.setMonth(0, 1);
          next.setHours(0, 0, 0, 0);
        } else if (key.indexOf('hour') === 0) {
          next.setMinutes(0, 0, 0);
        } else {
          next.setHours(0, 0, 0, 0);
        }
        return createDayjs(next);
      },
    };
    api.subtract = function (amount, unit) {
      return api.add(-amount, unit);
    };
    return api;
  }

  function dayjs(input) {
    return createDayjs(input);
  }
  withDefault(dayjs);

  function normalizeBig(value) {
    if (value && typeof value === 'object' && value._value !== undefined) {
      return value._value;
    }
    try {
      return BigInt(value);
    } catch (e) {
      return BigInt(0);
    }
  }

  function createBigInteger(value) {
    var number;
    try {
      number = BigInt(value);
    } catch (e) {
      number = BigInt(0);
    }
    function wrap(next) {
      return createBigInteger(next);
    }
    return {
      _value: number,
      add: function (other) {
        return wrap(number + normalizeBig(other));
      },
      subtract: function (other) {
        return wrap(number - normalizeBig(other));
      },
      multiply: function (other) {
        return wrap(number * normalizeBig(other));
      },
      divide: function (other) {
        return wrap(number / normalizeBig(other));
      },
      mod: function (other) {
        return wrap(number % normalizeBig(other));
      },
      pow: function (exponent) {
        var times = Math.max(0, Number(exponent) || 0);
        var result = BigInt(1);
        for (var i = 0; i < times; i += 1) {
          result = result * number;
        }
        return wrap(result);
      },
      compare: function (other) {
        var target = normalizeBig(other);
        return number < target ? -1 : number > target ? 1 : 0;
      },
      equals: function (other) {
        return number === normalizeBig(other);
      },
      isZero: function () {
        return number === BigInt(0);
      },
      toString: function (radix) {
        return number.toString(radix || 10);
      },
      toJSNumber: function () {
        return Number(number);
      },
      valueOf: function () {
        return Number(number);
      },
    };
  }

  function bigInt(value) {
    return createBigInteger(value);
  }
  bigInt.zero = createBigInteger(0);
  bigInt.one = createBigInteger(1);
  withDefault(bigInt);

  var webdav = {
    createClient: function () {
      function unsupported() {
        return Promise.reject(new Error('WebDAV 源暂未适配，请使用其它 MusicFree 音源'));
      }
      return {
        getDirectoryContents: unsupported,
        getFileContents: unsupported,
        putFileContents: unsupported,
        createDirectory: unsupported,
        deleteFile: unsupported,
      };
    },
  };
  withDefault(webdav);

  var cookieShim = {
    get: function () {
      return Promise.resolve(null);
    },
    set: function () {
      return Promise.resolve();
    },
    flush: function () {
      return Promise.resolve();
    },
  };
  withDefault(cookieShim);

  function forwardConsole(level) {
    return function () {
      try {
        if (
          typeof window !== 'undefined' &&
          window.console &&
          typeof window.console[level] === 'function'
        ) {
          window.console[level].apply(window.console, arguments);
        }
      } catch (e) {
        // 忽略日志输出异常
      }
    };
  }
  var consoleShim = {
    log: forwardConsole('log'),
    info: forwardConsole('info'),
    debug: forwardConsole('debug'),
    warn: forwardConsole('warn'),
    error: forwardConsole('error'),
    trace: forwardConsole('trace'),
  };

  var fsShim = {
    existsSync: function () {
      return false;
    },
    readFileSync: function () {
      throw new Error('沙箱不支持读取本地文件');
    },
    writeFileSync: function () {},
    promises: {
      readFile: function () {
        return Promise.reject(new Error('沙箱不支持读取本地文件'));
      },
      writeFile: function () {
        return Promise.resolve();
      },
    },
  };

  var asyncStorageShim = {
    getItem: function () {
      return Promise.resolve(null);
    },
    setItem: function () {
      return Promise.resolve();
    },
    removeItem: function () {
      return Promise.resolve();
    },
    multiGet: function (keys) {
      return Promise.resolve(
        (keys || []).map(function (key) {
          return [key, null];
        })
      );
    },
  };

  var urlShim = {
    URL: typeof URL !== 'undefined' ? URL : function (value) {
      return { href: String(value), toString: function () { return String(value); } };
    },
    URLSearchParams: typeof URLSearchParams !== 'undefined' ? URLSearchParams : undefined,
    parse: function (value) {
      try {
        var parsed = new URL(String(value));
        return {
          protocol: parsed.protocol,
          host: parsed.host,
          hostname: parsed.hostname,
          port: parsed.port,
          pathname: parsed.pathname,
          search: parsed.search,
          query: parsed.search ? parsed.search.replace(/^\?/, '') : '',
          hash: parsed.hash,
          href: parsed.href,
        };
      } catch (e) {
        return { href: String(value), pathname: String(value), query: '' };
      }
    },
    format: function (obj) {
      if (obj && typeof obj === 'object' && obj.protocol && obj.host) {
        return (
          obj.protocol +
          '//' +
          obj.host +
          (obj.pathname || '') +
          (obj.search || (obj.query ? '?' + obj.query : ''))
        );
      }
      return typeof obj === 'string' ? obj : '';
    },
    resolve: function () {
      try {
        return new URL(
          Array.prototype.slice.call(arguments).join('/').replace(/\/+/g, '/')
        ).toString();
      } catch (e) {
        return Array.prototype.slice.call(arguments).join('/');
      }
    },
  };

  function getCryptoLib() {
    return typeof CryptoJS !== 'undefined' ? CryptoJS : {};
  }

  function encodeDigest(bytes, encoding) {
    var lib = getCryptoLib();
    if (!bytes || !lib.enc) {
      return '';
    }
    var enc = String(encoding || 'hex').toLowerCase();
    if (enc === 'base64') {
      return bytes.toString(lib.enc.Base64);
    }
    if (enc === 'utf8' || enc === 'utf-8') {
      return bytes.toString(lib.enc.Utf8);
    }
    return bytes.toString(lib.enc.Hex);
  }

  function bytesToWordArray(bytes) {
    var lib = getCryptoLib();
    if (!lib.lib || !lib.lib.WordArray) {
      return null;
    }
    var words = [];
    for (var i = 0; i < bytes.length; i += 1) {
      words[i >>> 2] = (words[i >>> 2] || 0) | ((bytes[i] & 0xff) << (24 - (i % 4) * 8));
    }
    return lib.lib.WordArray.create(words, bytes.length);
  }

  function toWordArray(data) {
    var lib = getCryptoLib();
    if (
      data &&
      typeof data === 'object' &&
      typeof data.sigBytes === 'number' &&
      data.words
    ) {
      return data;
    }
    if (data && typeof data === 'object') {
      var bytes = null;
      if (typeof ArrayBuffer !== 'undefined') {
        if (data instanceof ArrayBuffer) {
          bytes = new Uint8Array(data);
        } else if (ArrayBuffer.isView && ArrayBuffer.isView(data)) {
          bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        }
      }
      if (!bytes && Array.isArray(data)) {
        bytes = new Uint8Array(data);
      }
      if (!bytes && typeof data.length === 'number') {
        try {
          bytes = new Uint8Array(data);
        } catch (e) {
          bytes = null;
        }
      }
      if (bytes) {
        var wordArray = bytesToWordArray(bytes);
        if (wordArray) {
          return wordArray;
        }
      }
    }
    if (lib.enc && lib.enc.Utf8) {
      return lib.enc.Utf8.parse(String(data == null ? '' : data));
    }
    return data;
  }

  function stringToWordArray(text, encoding) {
    var lib = getCryptoLib();
    if (!lib.enc) {
      return null;
    }
    var value = text == null ? '' : String(text);
    var name = String(encoding || 'utf8')
      .toLowerCase()
      .replace(/[-_]/g, '');
    try {
      if (name === 'hex' && lib.enc.Hex) {
        return lib.enc.Hex.parse(value);
      }
      if (name === 'base64' && lib.enc.Base64) {
        return lib.enc.Base64.parse(value);
      }
      if (name === 'base64url' && lib.enc.Base64url) {
        return lib.enc.Base64url.parse(value);
      }
      if (
        (name === 'latin1' ||
          name === 'binary' ||
          name === 'iso88591') &&
        lib.enc.Latin1
      ) {
        return lib.enc.Latin1.parse(value);
      }
      if ((name === 'utf16le' || name === 'ucs2') && lib.enc.Utf16LE) {
        return lib.enc.Utf16LE.parse(value);
      }
      if ((name === 'utf16be' || name === 'utf16') && lib.enc.Utf16BE) {
        return lib.enc.Utf16BE.parse(value);
      }
      if (name === 'utf8' && lib.enc.Utf8) {
        return lib.enc.Utf8.parse(value);
      }
    } catch (e) {
      // 解析失败时回退到 UTF-8 处理
    }
    return null;
  }

  function createHashLike(algo, keySource) {
    var chunks = [];
    return {
      update: function (data, encoding) {
        if (typeof data === 'string' && encoding) {
          var parsed = stringToWordArray(data, encoding);
          if (parsed) {
            chunks.push(parsed);
            return this;
          }
        }
        chunks.push(toWordArray(data));
        return this;
      },
      digest: function (encoding) {
        var lib = getCryptoLib();
        if (!algo || !lib.lib || !lib.lib.WordArray) {
          return '';
        }
        var combined = lib.lib.WordArray.create();
        chunks.forEach(function (chunk) {
          if (chunk) {
            combined.concat(chunk);
          }
        });
        if (keySource !== undefined) {
          return encodeDigest(algo(combined, toWordArray(keySource)), encoding);
        }
        return encodeDigest(algo(combined), encoding);
      },
    };
  }

  var cryptoShim = {
    createHash: function (algorithm) {
      var lib = getCryptoLib();
      var key = String(algorithm || 'md5').toUpperCase().replace(/-/g, '');
      var algo =
        key === 'SHA256'
          ? lib.SHA256
          : key === 'SHA1'
            ? lib.SHA1
            : key === 'SHA512'
              ? lib.SHA512
              : key === 'MD5'
                ? lib.MD5
                : lib.SHA256;
      return createHashLike(algo);
    },
    createHmac: function (algorithm, key) {
      var lib = getCryptoLib();
      var name = String(algorithm || 'sha256').toUpperCase().replace(/-/g, '');
      var algo =
        name === 'SHA1'
          ? lib.HmacSHA1
          : name === 'MD5'
            ? lib.HmacMD5
            : name === 'SHA512'
              ? lib.HmacSHA512
              : lib.HmacSHA256;
      return createHashLike(algo, key == null ? '' : key);
    },
    randomBytes: function (size) {
      var length = Math.max(0, Number(size) || 0);
      var bytes = new Uint8Array(length);
      var cryptoObj = null;
      try {
        if (typeof window !== 'undefined' && window.crypto) {
          cryptoObj = window.crypto;
        } else if (typeof crypto !== 'undefined') {
          cryptoObj = crypto;
        }
      } catch (e) {
        cryptoObj = null;
      }
      var offset = 0;
      if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
        // WebCrypto 单次最多填充 65536 字节，超出部分分块调用，避免整段退回弱随机
        while (offset < length) {
          var end = Math.min(offset + 65536, length);
          try {
            cryptoObj.getRandomValues(bytes.subarray(offset, end));
            offset = end;
          } catch (e) {
            break;
          }
        }
      }
      for (var i = offset; i < length; i += 1) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
      return bytes;
    },
  };

  function deepClone(value) {
    if (value === null || typeof value !== 'object') {
      return value;
    }
    if (Array.isArray(value)) {
      return value.map(deepClone);
    }
    var output = {};
    Object.keys(value).forEach(function (key) {
      output[key] = deepClone(value[key]);
    });
    return output;
  }

  function lodashGet(object, path, defaultValue) {
    if (object === null || object === undefined) {
      return defaultValue;
    }
    var parts = Array.isArray(path)
      ? path
      : String(path || '')
          .replace(/\[(\d+)\]/g, '.$1')
          .split('.')
          .filter(Boolean);
    var current = object;
    for (var i = 0; i < parts.length; i += 1) {
      if (current === null || current === undefined) {
        return defaultValue;
      }
      current = current[parts[i]];
    }
    return current === undefined ? defaultValue : current;
  }

  function lodashSet(object, path, value) {
    if (!object || typeof object !== 'object') {
      return object;
    }
    var parts = Array.isArray(path)
      ? path
      : String(path || '')
          .replace(/\[(\d+)\]/g, '.$1')
          .split('.')
          .filter(Boolean);
    var current = object;
    for (var i = 0; i < parts.length - 1; i += 1) {
      var key = parts[i];
      if (!current[key] || typeof current[key] !== 'object') {
        current[key] = {};
      }
      current = current[key];
    }
    if (parts.length > 0) {
      current[parts[parts.length - 1]] = value;
    }
    return object;
  }

  function lodashMerge(target, source) {
    if (!source || typeof source !== 'object') {
      return target;
    }
    Object.keys(source).forEach(function (key) {
      var value = source[key];
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        if (!target[key] || typeof target[key] !== 'object') {
          target[key] = {};
        }
        lodashMerge(target[key], value);
      } else if (Array.isArray(value)) {
        target[key] = deepClone(value);
      } else if (value !== undefined) {
        target[key] = value;
      }
    });
    return target;
  }

  var lodash = {
    get: lodashGet,
    set: lodashSet,
    has: function (object, path) {
      var marker = {};
      return lodashGet(object, path, marker) !== marker;
    },
    merge: lodashMerge,
    assign: function (target) {
      var args = Array.prototype.slice.call(arguments, 1);
      args.forEach(function (source) {
        if (source && typeof source === 'object') {
          Object.keys(source).forEach(function (key) {
            target[key] = source[key];
          });
        }
      });
      return target;
    },
    extend: function (target) {
      return lodash.assign.apply(null, arguments);
    },
    defaults: function (target) {
      var args = Array.prototype.slice.call(arguments, 1);
      args.forEach(function (source) {
        if (source && typeof source === 'object') {
          Object.keys(source).forEach(function (key) {
            if (target[key] === undefined) {
              target[key] = source[key];
            }
          });
        }
      });
      return target;
    },
    pick: function (object, keys) {
      var output = {};
      var list = Array.isArray(keys) ? keys : Array.prototype.slice.call(arguments, 1);
      list.forEach(function (key) {
        if (object && object[key] !== undefined) {
          output[key] = object[key];
        }
      });
      return output;
    },
    omit: function (object, keys) {
      var output = {};
      var list = Array.isArray(keys) ? keys : Array.prototype.slice.call(arguments, 1);
      Object.keys(object || {}).forEach(function (key) {
        if (list.indexOf(key) < 0) {
          output[key] = object[key];
        }
      });
      return output;
    },
    cloneDeep: deepClone,
    clone: function (value) {
      if (Array.isArray(value)) {
        return value.slice();
      }
      if (value && typeof value === 'object') {
        return lodash.assign({}, value);
      }
      return value;
    },
    isArray: Array.isArray,
    isObject: function (value) {
      return value !== null && (typeof value === 'object' || typeof value === 'function');
    },
    isPlainObject: function (value) {
      return !!value && typeof value === 'object' && !Array.isArray(value);
    },
    isString: function (value) {
      return typeof value === 'string';
    },
    isNumber: function (value) {
      return typeof value === 'number' && !isNaN(value);
    },
    isFunction: function (value) {
      return typeof value === 'function';
    },
    isUndefined: function (value) {
      return value === undefined;
    },
    isNil: function (value) {
      return value === null || value === undefined;
    },
    isEmpty: function (value) {
      if (value === null || value === undefined) {
        return true;
      }
      if (typeof value === 'string' || Array.isArray(value)) {
        return value.length === 0;
      }
      if (typeof value === 'object') {
        return Object.keys(value).length === 0;
      }
      return false;
    },
    each: function (collection, iteratee) {
      if (Array.isArray(collection)) {
        collection.forEach(function (item, index) {
          iteratee(item, index, collection);
        });
      } else if (collection && typeof collection === 'object') {
        Object.keys(collection).forEach(function (key) {
          iteratee(collection[key], key, collection);
        });
      }
      return collection;
    },
    forEach: function (collection, iteratee) {
      return lodash.each(collection, iteratee);
    },
    map: function (collection, iteratee) {
      var output = [];
      lodash.each(collection, function (item, index) {
        output.push(iteratee ? iteratee(item, index) : item);
      });
      return output;
    },
    filter: function (collection, predicate) {
      var output = [];
      lodash.each(collection, function (item, index) {
        var keep =
          typeof predicate === 'function'
            ? predicate(item, index)
            : predicate && typeof predicate === 'object'
              ? Object.keys(predicate).every(function (key) {
                  return item && item[key] === predicate[key];
                })
              : !!item;
        if (keep) {
          output.push(item);
        }
      });
      return output;
    },
    find: function (collection, predicate) {
      var found;
      lodash.each(collection, function (item, index) {
        if (found !== undefined) {
          return;
        }
        var hit =
          typeof predicate === 'function'
            ? predicate(item, index)
            : predicate && typeof predicate === 'object'
              ? Object.keys(predicate).every(function (key) {
                  return item && item[key] === predicate[key];
                })
              : item === predicate;
        if (hit) {
          found = item;
        }
      });
      return found;
    },
    some: function (collection, predicate) {
      return lodash.filter(collection, predicate).length > 0;
    },
    every: function (collection, predicate) {
      var list = lodash.map(collection, function (item) {
        return item;
      });
      return list.every(function (item, index) {
        return typeof predicate === 'function' ? predicate(item, index) : !!item;
      });
    },
    includes: function (collection, value) {
      if (typeof collection === 'string') {
        return collection.indexOf(String(value)) >= 0;
      }
      return lodash.map(collection, function (item) {
        return item;
      }).indexOf(value) >= 0;
    },
    keys: function (object) {
      return Object.keys(object || {});
    },
    values: function (object) {
      return Object.keys(object || {}).map(function (key) {
        return object[key];
      });
    },
    toArray: function (collection) {
      if (Array.isArray(collection)) {
        return collection.slice();
      }
      if (collection && typeof collection === 'object') {
        return lodash.values(collection);
      }
      return collection === null || collection === undefined ? [] : [collection];
    },
    size: function (collection) {
      return lodash.toArray(collection).length;
    },
    uniq: function (array) {
      var output = [];
      (array || []).forEach(function (item) {
        if (output.indexOf(item) < 0) {
          output.push(item);
        }
      });
      return output;
    },
    uniqBy: function (array, iteratee) {
      var seen = [];
      var output = [];
      (array || []).forEach(function (item) {
        var key = typeof iteratee === 'function' ? iteratee(item) : item[iteratee];
        if (seen.indexOf(key) < 0) {
          seen.push(key);
          output.push(item);
        }
      });
      return output;
    },
    compact: function (array) {
      return (array || []).filter(Boolean);
    },
    flatten: function (array) {
      var output = [];
      (array || []).forEach(function (item) {
        if (Array.isArray(item)) {
          output = output.concat(item);
        } else {
          output.push(item);
        }
      });
      return output;
    },
    flattenDeep: function (array) {
      var output = [];
      (array || []).forEach(function (item) {
        if (Array.isArray(item)) {
          output = output.concat(lodash.flattenDeep(item));
        } else {
          output.push(item);
        }
      });
      return output;
    },
    chunk: function (array, size) {
      var length = Math.max(1, Number(size) || 1);
      var output = [];
      var list = array || [];
      for (var i = 0; i < list.length; i += length) {
        output.push(list.slice(i, i + length));
      }
      return output;
    },
    groupBy: function (array, iteratee) {
      var output = {};
      (array || []).forEach(function (item) {
        var key =
          typeof iteratee === 'function'
            ? iteratee(item)
            : item && item[iteratee];
        if (!output[key]) {
          output[key] = [];
        }
        output[key].push(item);
      });
      return output;
    },
    sortBy: function (array, iteratee) {
      return (array || []).slice().sort(function (a, b) {
        var av = typeof iteratee === 'function' ? iteratee(a) : a && a[iteratee];
        var bv = typeof iteratee === 'function' ? iteratee(b) : b && b[iteratee];
        if (av === bv) {
          return 0;
        }
        return av > bv ? 1 : -1;
      });
    },
    debounce: function (fn, wait) {
      var timer;
      return function () {
        var args = arguments;
        var context = this;
        clearTimeout(timer);
        timer = setTimeout(function () {
          fn.apply(context, args);
        }, wait || 0);
      };
    },
    throttle: function (fn, wait) {
      var last = 0;
      return function () {
        var now = Date.now();
        if (now - last >= (wait || 0)) {
          last = now;
          return fn.apply(this, arguments);
        }
      };
    },
    escape: he.encode,
    trim: function (value) {
      return String(value == null ? '' : value).trim();
    },
    startsWith: function (value, target) {
      return String(value == null ? '' : value).indexOf(String(target)) === 0;
    },
    endsWith: function (value, target) {
      var text = String(value == null ? '' : value);
      var suffix = String(target);
      return text.indexOf(suffix, text.length - suffix.length) !== -1;
    },
    slice: function (array, start, end) {
      return (array || []).slice(start, end);
    },
    take: function (array, count) {
      return (array || []).slice(0, count);
    },
    drop: function (array, count) {
      return (array || []).slice(count);
    },
    first: function (array) {
      return array && array.length ? array[0] : undefined;
    },
    last: function (array) {
      return array && array.length ? array[array.length - 1] : undefined;
    },
    identity: function (value) {
      return value;
    },
    noop: function () {},
    random: function (min, max) {
      if (max === undefined) {
        max = min;
        min = 0;
      }
      return Math.floor(Math.random() * (max - min + 1)) + min;
    },
    times: function (count, iteratee) {
      var output = [];
      for (var i = 0; i < count; i += 1) {
        output.push(typeof iteratee === 'function' ? iteratee(i) : iteratee);
      }
      return output;
    },
    range: function (start, end, step) {
      if (end === undefined) {
        end = start;
        start = 0;
      }
      var stride = step === undefined ? (end >= start ? 1 : -1) : step;
      var output = [];
      if (stride > 0) {
        for (var i = start; i < end; i += stride) {
          output.push(i);
        }
      } else if (stride < 0) {
        for (var j = start; j > end; j += stride) {
          output.push(j);
        }
      }
      return output;
    },
    memoize: function (fn) {
      var cache = {};
      return function (key) {
        if (cache[key] === undefined) {
          cache[key] = fn.apply(this, arguments);
        }
        return cache[key];
      };
    },
  };
  withDefault(lodash);

  function createRequire() {
    var cryptoLib = getCryptoLib();
    var modules = {
      cheerio: cheerio,
      'crypto-js': cryptoLib,
      crypto: cryptoShim,
      dayjs: dayjs,
      moment: dayjs,
      'big-integer': bigInt,
      qs: qs,
      he: he,
      webdav: webdav,
      '@react-native-cookies/cookies': cookieShim,
      '@react-native-async-storage/async-storage': asyncStorageShim,
      axios: axios,
      lodash: lodash,
      url: urlShim,
      fs: fsShim,
    };
    return function require(name) {
      var rawName = String(name || '');
      var normalized = rawName.indexOf('node:') === 0 ? rawName.slice(5) : rawName;
      if (Object.prototype.hasOwnProperty.call(modules, normalized)) {
        return withDefault(modules[normalized]);
      }
      if (normalized.indexOf('crypto-js/') === 0) {
        return withDefault(cryptoLib);
      }
      if (normalized.indexOf('lodash/') === 0) {
        return withDefault(lodash);
      }
      // 未知模块返回空对象，避免插件因可选依赖直接加载失败
      return withDefault({});
    };
  }

  // ---------- 插件装载与调用 ----------

  function parseJsonOr(value, fallback) {
    try {
      var parsed = JSON.parse(value);
      return parsed === undefined || parsed === null ? fallback : parsed;
    } catch (e) {
      return fallback;
    }
  }

  var METHOD_NAMES = [
    'search',
    'getMediaSource',
    'getMusicInfo',
    'getLyric',
    'getAlbumInfo',
    'getArtistWorks',
    'getPlaylistInfo',
    'getTopLists',
    'getTopListDetail',
    'getRecommendPlaylistTags',
    'getRecommendPlaylistsByTag',
    'getMusicComments',
    'importMusicItem',
    'importPlaylist',
  ];

  function loadPlugin(payload) {
    var pluginId = String(payload.pluginId || '');
    var source = String(payload.source || '');
    if (!pluginId) {
      throw new Error('缺少插件 id');
    }
    if (!source.trim()) {
      throw new Error('插件内容为空');
    }
    var envData = parseJsonOr(payload.env, {});
    var lang = envData.lang || envData.language || 'zh-CN';
    var userVariables =
      envData.userVariables && typeof envData.userVariables === 'object'
        ? envData.userVariables
        : {};
    var envStorageKey = 'yuune_mf_env_' + pluginId;
    try {
      var storedEnv = JSON.parse(localStorage.getItem(envStorageKey) || 'null');
      if (storedEnv && typeof storedEnv === 'object') {
        Object.keys(storedEnv).forEach(function (key) {
          if (userVariables[key] === undefined) {
            userVariables[key] = storedEnv[key];
          }
        });
      }
    } catch (e) {
      // 忽略不可用的本地存储
    }
    function persistEnv() {
      try {
        localStorage.setItem(envStorageKey, JSON.stringify(env.userVariables));
      } catch (e) {
        // 忽略持久化失败
      }
    }
    var env = {
      appVersion: envData.appVersion || '0.9.0',
      os: envData.os || 'android',
      lang: lang,
      language: lang,
      userVariables: userVariables,
      getUserVariables: function () {
        return env.userVariables;
      },
      setUserVariables: function (next) {
        if (next && typeof next === 'object') {
          env.userVariables = next;
          persistEnv();
        }
        return env.userVariables;
      },
      get: function (key) {
        return env.userVariables[key];
      },
      set: function (key, value) {
        env.userVariables[String(key)] = value;
        persistEnv();
        return value;
      },
      delete: function (key) {
        delete env.userVariables[String(key)];
        persistEnv();
      },
    };
    var processObj = {
      platform: env.os,
      version: env.appVersion,
      env: env,
      argv: ['node', 'musicfree-plugin.js'],
      versions: { node: '18.0.0', v8: '10.0.0' },
      browser: false,
      cwd: function () {
        return '/';
      },
      nextTick: function (callback) {
        Promise.resolve().then(function () {
          callback();
        });
      },
    };
    var moduleObj = { exports: {} };
    var pluginRequire = createRequire();
    var factory = Function(
      "'use strict';return function(require,__musicfree_require,module,exports,console,env,URL,process){" +
        source +
        '\n}'
    )();
    var urlCtor =
      typeof URL !== 'undefined'
        ? URL
        : function (value) {
            return { toString: function () { return String(value); } };
          };
    factory(
      pluginRequire,
      pluginRequire,
      moduleObj,
      moduleObj.exports,
      consoleShim,
      env,
      urlCtor,
      processObj
    );
    var exported = moduleObj.exports;
    var definition =
      exported && exported.default !== undefined ? exported.default : exported;
    if (
      !definition ||
      (typeof definition !== 'object' && typeof definition !== 'function')
    ) {
      throw new Error('插件没有导出有效内容');
    }
    var platformValue =
      typeof definition.platform === 'string'
        ? definition.platform
        : typeof definition.name === 'string'
          ? definition.name
          : typeof definition.title === 'string'
            ? definition.title
            : '';
    if (!platformValue.trim()) {
      throw new Error('不是有效的 MusicFree 插件：缺少 platform');
    }
    var methodMap = {};
    var ignoredMethodNames = {
      constructor: true,
      hasOwnProperty: true,
      isPrototypeOf: true,
      propertyIsEnumerable: true,
      toLocaleString: true,
      toString: true,
      valueOf: true,
      __defineGetter__: true,
      __defineSetter__: true,
      __lookupGetter__: true,
      __lookupSetter__: true,
    };
    function collectMethods(target) {
      if (!target) {
        return;
      }
      var names = [];
      try {
        names = Object.getOwnPropertyNames(target);
      } catch (e) {
        names = [];
      }
      names.forEach(function (name) {
        if (ignoredMethodNames[name]) {
          return;
        }
        try {
          if (typeof target[name] === 'function') {
            methodMap[name] = true;
          }
        } catch (e) {
          // 忽略不可访问的属性
        }
      });
    }
    collectMethods(definition);
    if (definition && typeof definition === 'object') {
      var proto = Object.getPrototypeOf(definition);
      if (proto && proto !== Object.prototype) {
        collectMethods(proto);
      }
    }
    var methods = Array.isArray(METHOD_NAMES)
      ? METHOD_NAMES.filter(function (name) {
          return methodMap[name];
        })
      : [];
    Object.keys(methodMap).forEach(function (name) {
      if (methods.indexOf(name) < 0) {
        methods.push(name);
      }
    });
    if (methods.length === 0) {
      throw new Error('插件没有实现任何可调用的方法');
    }
    plugins[pluginId] = { definition: definition };
    var version = definition.version;
    return {
      platform: platformValue.trim(),
      version:
        typeof version === 'string' || typeof version === 'number'
          ? String(version)
          : '0.0.1',
      author: typeof definition.author === 'string' ? definition.author : '',
      description:
        typeof definition.description === 'string'
          ? definition.description
          : '',
      srcUrl: typeof definition.srcUrl === 'string' ? definition.srcUrl : '',
      primaryKey: Array.isArray(definition.primaryKey)
        ? definition.primaryKey
        : [],
      supportedSearchType: Array.isArray(definition.supportedSearchType)
        ? definition.supportedSearchType
        : [],
      methods: methods,
    };
  }

  function stringifyResult(result) {
    if (result === undefined) {
      return 'null';
    }
    try {
      return JSON.stringify(result);
    } catch (e) {
      return JSON.stringify(String(result));
    }
  }

  window.__mfLoad = function (payloadJson) {
    var payload = parseJsonOr(payloadJson, null);
    if (!payload || !payload.id) {
      return;
    }
    try {
      var meta = loadPlugin(payload);
      hostResult(payload.id, true, JSON.stringify(meta));
    } catch (error) {
      hostResult(payload.id, false, errorMessage(error));
    }
  };

  window.__mfInvoke = function (payloadJson) {
    var payload = parseJsonOr(payloadJson, null);
    if (!payload || !payload.id) {
      return;
    }
    Promise.resolve()
      .then(function () {
        var plugin = plugins[payload.pluginId];
        if (!plugin) {
          throw new Error('插件尚未加载');
        }
        var fn = plugin.definition[payload.method];
        if (typeof fn !== 'function') {
          throw new Error('插件不支持方法：' + payload.method);
        }
        var args = parseJsonOr(payload.args, []);
        if (!Array.isArray(args)) {
          args = [args];
        }
        return fn.apply(plugin.definition, args);
      })
      .then(function (result) {
        hostResult(payload.id, true, stringifyResult(result));
      })
      .catch(function (error) {
        hostResult(payload.id, false, errorMessage(error));
      });
  };

  // 为直接使用 fetch 的插件提供走原生代理的实现，绕过 WebView CORS 限制
  function resolveFetchBytes(data) {
    if (data === undefined || data === null) {
      return new Uint8Array(0);
    }
    if (typeof ArrayBuffer !== 'undefined') {
      if (data instanceof ArrayBuffer) {
        return new Uint8Array(data);
      }
      if (ArrayBuffer.isView && ArrayBuffer.isView(data)) {
        return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      }
    }
    if (typeof data === 'string') {
      return textToBytes(data);
    }
    try {
      return textToBytes(JSON.stringify(data));
    } catch (e) {
      return textToBytes(String(data));
    }
  }

  function normalizeCharsetName(name) {
    var value = String(name || '')
      .trim()
      .toLowerCase()
      .replace(/^["']|["']$/g, '');
    if (!value) {
      return '';
    }
    if (
      value === 'gb2312' ||
      value === 'gbk' ||
      value === 'x-gbk' ||
      value === 'gb_2312-80' ||
      value === 'cp936'
    ) {
      return 'gb18030';
    }
    if (value === 'utf8' || value === 'utf-8') {
      return 'utf-8';
    }
    return value;
  }

  function sniffCharsetLabel(bytes, contentType) {
    var declared = /charset\s*=\s*["']?\s*([\w.:-]+)/i.exec(
      String(contentType || '')
    );
    if (declared && declared[1]) {
      return normalizeCharsetName(declared[1]);
    }
    var headLength = Math.min(bytes.length, 4096);
    var head = '';
    for (var i = 0; i < headLength; i += 1) {
      head += String.fromCharCode(bytes[i]);
    }
    var meta =
      /<meta[^>]+charset\s*=\s*["']?\s*([\w.:-]+)/i.exec(head) ||
      /<\?xml[^>]+encoding\s*=\s*["']\s*([\w.:-]+)/i.exec(head);
    if (meta && meta[1]) {
      return normalizeCharsetName(meta[1]);
    }
    return '';
  }

  function decodeBytesWithLabel(bytes, label, fatal) {
    if (typeof TextDecoder === 'undefined' || !label) {
      return null;
    }
    try {
      return new TextDecoder(label, { fatal: !!fatal }).decode(bytes);
    } catch (e) {
      return null;
    }
  }

  function decodeFetchText(bytes, contentType) {
    if (!bytes || bytes.length === 0) {
      return '';
    }
    if (
      bytes.length >= 3 &&
      bytes[0] === 0xef &&
      bytes[1] === 0xbb &&
      bytes[2] === 0xbf
    ) {
      var utf8Bom = decodeBytesWithLabel(bytes.subarray(3), 'utf-8');
      if (utf8Bom !== null) {
        return utf8Bom;
      }
    }
    if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
      var utf16le = decodeBytesWithLabel(bytes.subarray(2), 'utf-16le');
      if (utf16le !== null) {
        return utf16le;
      }
    }
    if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
      var utf16be = decodeBytesWithLabel(bytes.subarray(2), 'utf-16be');
      if (utf16be !== null) {
        return utf16be;
      }
    }
    var label = sniffCharsetLabel(bytes, contentType);
    if (label) {
      var declaredText = decodeBytesWithLabel(bytes, label);
      if (declaredText !== null) {
        return declaredText;
      }
    }
    // 未声明编码时先严格按 UTF-8 解码；非法 UTF-8 再尝试 GB18030 兜底
    var strictUtf8 = decodeBytesWithLabel(bytes, 'utf-8', true);
    if (strictUtf8 !== null) {
      return strictUtf8;
    }
    var gbText = decodeBytesWithLabel(bytes, 'gb18030');
    if (gbText !== null && gbText.indexOf('\ufffd') === -1) {
      return gbText;
    }
    var fallbackUtf8 = decodeBytesWithLabel(bytes, 'utf-8');
    if (fallbackUtf8 !== null) {
      return fallbackUtf8;
    }
    var binary = '';
    for (var i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    try {
      return decodeURIComponent(escape(binary));
    } catch (e) {
      return binary;
    }
  }

  function createFetchResponse(rawResponse, requestUrl) {
    var headerMap = rawResponse.headers || {};
    var contentTypeHeader = getHeaderValue(headerMap, 'content-type');
    var bodyBytes = resolveFetchBytes(rawResponse.data);
    var bodyTextCache = null;
    var bodyUsed = false;
    function getBodyText() {
      if (bodyTextCache === null) {
        bodyTextCache = decodeFetchText(bodyBytes, contentTypeHeader);
      }
      return bodyTextCache;
    }
    var headers = {
      get: function (name) {
        var key = findHeaderKey(headerMap, name);
        return key ? String(headerMap[key]) : null;
      },
      has: function (name) {
        return findHeaderKey(headerMap, name) !== undefined;
      },
      forEach: function (callback) {
        Object.keys(headerMap).forEach(function (key) {
          callback(String(headerMap[key]), key, headers);
        });
      },
      entries: function () {
        var list = Object.keys(headerMap).map(function (key) {
          return [key, String(headerMap[key])];
        });
        if (typeof Symbol !== 'undefined' && Symbol.iterator) {
          list[Symbol.iterator] = function () {
            var index = 0;
            return {
              next: function () {
                return index < list.length
                  ? { value: list[index++], done: false }
                  : { value: undefined, done: true };
              },
            };
          };
        }
        return list;
      },
      keys: function () {
        return Object.keys(headerMap);
      },
      values: function () {
        return Object.keys(headerMap).map(function (key) {
          return String(headerMap[key]);
        });
      },
    };
    function consume() {
      bodyUsed = true;
    }
    function copyBuffer() {
      return bytesToArrayBuffer(bodyBytes);
    }
    var responseObject = {
      ok: rawResponse.status >= 200 && rawResponse.status < 300,
      status: rawResponse.status,
      statusText: rawResponse.statusText || String(rawResponse.status),
      url: requestUrl || '',
      redirected: false,
      type: 'basic',
      headers: headers,
      text: function () {
        consume();
        return Promise.resolve(getBodyText());
      },
      json: function () {
        consume();
        return new Promise(function (resolve, reject) {
          try {
            resolve(JSON.parse(getBodyText()));
          } catch (e) {
            reject(e);
          }
        });
      },
      arrayBuffer: function () {
        consume();
        return Promise.resolve(copyBuffer());
      },
      blob: function () {
        consume();
        var contentType = headers.get('content-type') || 'text/plain';
        if (typeof Blob !== 'undefined') {
          return Promise.resolve(
            new Blob([bodyBytes.slice()], { type: contentType })
          );
        }
        return Promise.resolve({
          size: bodyBytes.length,
          type: contentType,
          arrayBuffer: function () {
            return Promise.resolve(copyBuffer());
          },
          text: function () {
            return Promise.resolve(getBodyText());
          },
        });
      },
      clone: function () {
        return createFetchResponse(rawResponse, requestUrl);
      },
    };
    try {
      Object.defineProperty(responseObject, 'bodyUsed', {
        get: function () {
          return bodyUsed;
        },
      });
    } catch (e) {
      responseObject.bodyUsed = false;
    }
    return responseObject;
  }

  if (typeof window.Response === 'undefined') {
    var ResponsePolyfill = function (body, init) {
      init = init || {};
      var headerPlain = normalizeHeaders(init.headers || {});
      var mergedHeaders = {};
      Object.keys(headerPlain).forEach(function (key) {
        mergedHeaders[key] = headerPlain[key];
      });
      return createFetchResponse(
        {
          status: init.status || 200,
          statusText: init.statusText || '',
          headers: mergedHeaders,
          data: bytesToArrayBuffer(resolveFetchBytes(body)),
        },
        init.url || ''
      );
    };
    window.Response = ResponsePolyfill;
  }

  function concatByteChunks(chunks) {
    var total = 0;
    chunks.forEach(function (chunk) {
      total += chunk.length;
    });
    var output = new Uint8Array(total);
    var offset = 0;
    chunks.forEach(function (chunk) {
      output.set(chunk, offset);
      offset += chunk.length;
    });
    return output;
  }

  function readBlobBytes(blob) {
    if (blob && typeof blob.arrayBuffer === 'function') {
      try {
        return Promise.resolve(blob.arrayBuffer()).then(
          function (buffer) {
            return new Uint8Array(buffer);
          },
          function () {
            return readBlobViaFileReader(blob);
          }
        );
      } catch (e) {
        // 回退到 FileReader
      }
    }
    return readBlobViaFileReader(blob);
  }

  function readBlobViaFileReader(blob) {
    return new Promise(function (resolve) {
      if (typeof FileReader === 'undefined') {
        resolve(new Uint8Array(0));
        return;
      }
      try {
        var reader = new FileReader();
        reader.onload = function () {
          try {
            resolve(new Uint8Array(reader.result));
          } catch (e) {
            resolve(new Uint8Array(0));
          }
        };
        reader.onerror = function () {
          resolve(new Uint8Array(0));
        };
        reader.readAsArrayBuffer(blob);
      } catch (e) {
        resolve(new Uint8Array(0));
      }
    });
  }

  function isBlobLike(value) {
    if (!value || typeof value !== 'object') {
      return false;
    }
    if (typeof Blob !== 'undefined' && value instanceof Blob) {
      return true;
    }
    return (
      typeof value.arrayBuffer === 'function' &&
      typeof value.size === 'number' &&
      typeof value.slice === 'function'
    );
  }

  function isFileEntry(value) {
    if (!value || typeof value !== 'object') {
      return false;
    }
    return isBlobLike(value) || typeof value.name === 'string';
  }

  function dataUriToBytes(uri) {
    var comma = uri.indexOf(',');
    if (comma < 0) {
      return textToBytes(uri);
    }
    var meta = uri.slice(5, comma);
    var payload = uri.slice(comma + 1);
    if (/;base64/i.test(meta)) {
      try {
        return base64ToBytes(decodeURIComponent(payload));
      } catch (e) {
        return base64ToBytes(payload);
      }
    }
    try {
      return textToBytes(decodeURIComponent(payload));
    } catch (e) {
      return textToBytes(payload);
    }
  }

  function bytesFromValue(value) {
    if (value === undefined || value === null) {
      return new Uint8Array(0);
    }
    if (typeof value === 'string') {
      return textToBytes(value);
    }
    if (isBinaryData(value)) {
      return resolveFetchBytes(value);
    }
    if (Array.isArray(value)) {
      return new Uint8Array(value);
    }
    return textToBytes(String(value));
  }

  function readFileEntry(value, filenameOverride) {
    var filename =
      filenameOverride ||
      (value && typeof value.name === 'string' ? value.name : '') ||
      'file';
    var contentType =
      (value && typeof value.type === 'string' && value.type) ||
      (value && typeof value.mime === 'string' && value.mime) ||
      'application/octet-stream';
    var bytesPromise;
    if (isBlobLike(value)) {
      bytesPromise = readBlobBytes(value);
      if (!filenameOverride && value && typeof value.name === 'string') {
        filename = value.name;
      }
      if (value && typeof value.type === 'string' && value.type) {
        contentType = value.type;
      }
    } else if (typeof value.arrayBuffer === 'function') {
      bytesPromise = Promise.resolve()
        .then(function () {
          return value.arrayBuffer();
        })
        .then(
          function (buffer) {
            return new Uint8Array(buffer);
          },
          function () {
            return new Uint8Array(0);
          }
        );
    } else if (typeof value.base64 === 'string') {
      bytesPromise = Promise.resolve(base64ToBytes(value.base64));
    } else if (typeof value.uri === 'string' && value.uri.indexOf('data:') === 0) {
      bytesPromise = Promise.resolve(dataUriToBytes(value.uri));
      if (!value.type && !value.mime) {
        var mimeMatch = /^data:([^;,]+)/i.exec(value.uri);
        if (mimeMatch && mimeMatch[1]) {
          contentType = mimeMatch[1];
        }
      }
    } else if (value.bytes !== undefined) {
      bytesPromise = Promise.resolve(bytesFromValue(value.bytes));
    } else if (value.buffer !== undefined) {
      bytesPromise = Promise.resolve(bytesFromValue(value.buffer));
    } else if (value.data !== undefined) {
      bytesPromise = Promise.resolve(bytesFromValue(value.data));
    } else if (value.content !== undefined) {
      bytesPromise = Promise.resolve(bytesFromValue(value.content));
    } else {
      bytesPromise = Promise.resolve(new Uint8Array(0));
    }
    return bytesPromise.then(function (bytes) {
      return {
        bytes: bytes,
        filename: filename,
        contentType: contentType,
      };
    });
  }

  function collectFormDataEntries(formData) {
    var entries = [];
    if (formData && Array.isArray(formData._entries)) {
      formData._entries.forEach(function (entry) {
        if (Array.isArray(entry)) {
          entries.push({
            name: entry[0],
            value: entry[1],
            filename: entry.length > 2 ? entry[2] : null,
          });
        } else if (entry && typeof entry === 'object') {
          entries.push({
            name: entry.name,
            value: entry.value,
            filename: entry.filename === undefined ? null : entry.filename,
          });
        }
      });
      return entries;
    }
    if (formData && typeof formData.forEach === 'function') {
      formData.forEach(function (value, key) {
        entries.push({
          name: key,
          value: value,
          filename:
            value && typeof value === 'object' && typeof value.name === 'string'
              ? value.name
              : null,
        });
      });
    } else if (formData && typeof formData.entries === 'function') {
      try {
        var iterator = formData.entries();
        var step = iterator.next();
        while (!step.done) {
          var entryValue = step.value[1];
          entries.push({
            name: step.value[0],
            value: entryValue,
            filename:
              entryValue &&
              typeof entryValue === 'object' &&
              typeof entryValue.name === 'string'
                ? entryValue.name
                : null,
          });
          step = iterator.next();
        }
      } catch (e) {
        // 忽略不可遍历的 FormData
      }
    }
    return entries;
  }

  function escapeFormHeader(value) {
    return String(value == null ? '' : value)
      .replace(/\r|\n/g, '')
      .replace(/"/g, '%22');
  }

  function serializeFormData(formData) {
    var boundary =
      '----YuuneFormBoundary' + Math.random().toString(16).slice(2);
    var entries = collectFormDataEntries(formData);
    var parts = entries.map(function (entry) {
      var name = escapeFormHeader(entry.name);
      var value = entry.value;
      var contentDisposition =
        '--' +
        boundary +
        '\r\nContent-Disposition: form-data; name="' +
        name +
        '"';
      if (!isFileEntry(value)) {
        var text = String(value == null ? '' : value);
        return Promise.resolve([
          textToBytes(contentDisposition + '\r\n\r\n' + text + '\r\n'),
        ]);
      }
      return readFileEntry(value, entry.filename).then(function (file) {
        var header =
          contentDisposition +
          '; filename="' +
          escapeFormHeader(file.filename) +
          '"\r\nContent-Type: ' +
          file.contentType +
          '\r\n\r\n';
        return [textToBytes(header), file.bytes, textToBytes('\r\n')];
      });
    });
    return Promise.all(parts).then(function (partList) {
      var chunks = [];
      partList.forEach(function (chunksInPart) {
        chunksInPart.forEach(function (chunk) {
          chunks.push(chunk);
        });
      });
      chunks.push(textToBytes('--' + boundary + '--\r\n'));
      return {
        bytes: concatByteChunks(chunks),
        contentType: 'multipart/form-data; boundary=' + boundary,
      };
    });
  }

  try {
    if (typeof window.fetch !== 'function' || window.fetch.__yuuneNative !== true) {
      var nativeFetch = function (input, init) {
        init = init || {};
        var isRequestObject =
          input && typeof input === 'object' && typeof input.url === 'string';
        var url = typeof input === 'string'
          ? input
          : isRequestObject
            ? input.url
            : String(input == null ? '' : input);
        var headers = normalizeHeaders(
          isRequestObject ? input.headers || {} : {},
          init.headers || {}
        );
        var method = String(
          init.method || (isRequestObject && input.method) || 'GET'
        ).toUpperCase();
        return requestNative({
          url: url,
          method: method,
          headers: headers,
          data: init.body,
          timeout: 15000,
          responseType: 'arraybuffer',
          validateStatus: function () {
            return true;
          },
        }).then(function (response) {
          return createFetchResponse(response, url);
        });
      };
      nativeFetch.__yuuneNative = true;
      try {
        Object.defineProperty(window, 'fetch', {
          value: nativeFetch,
          configurable: true,
          writable: true,
        });
      } catch (e) {
        window.fetch = nativeFetch;
      }
    }
  } catch (e) {
    // 忽略 fetch 覆盖失败
  }

  try {
    window.__DEV__ = false;
  } catch (e) {
    // 忽略只读全局
  }
})();
