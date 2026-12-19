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

  function isExtensibleObject(value) {
    return (
      value !== null &&
      (typeof value === 'object' || typeof value === 'function') &&
      Object.isExtensible(value)
    );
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

  function normalizeHeaders(...sources) {
    var result = {};
    sources.forEach(function (source) {
      if (!source || typeof source !== 'object') {
        return;
      }
      Object.keys(source).forEach(function (key) {
        var value = source[key];
        if (value === undefined || value === null) {
          return;
        }
        if (key.toLowerCase() === 'common' && typeof value === 'object') {
          result = Object.assign(result, value);
          return;
        }
        result[key] = value;
      });
    });
    return result;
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
    var contentType = '';
    var headers = raw.headers || {};
    Object.keys(headers).forEach(function (key) {
      if (key.toLowerCase() === 'content-type') {
        contentType = String(headers[key]).toLowerCase();
      }
    });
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
      url = appendParams(url, config.params);
    }
    if (url.indexOf('//') === 0) {
      url = 'https:' + url;
    }
    return url;
  }

  function requestNative(config) {
    config = config || {};
    return new Promise(function (resolve, reject) {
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
      var data = config.data;
      var body = null;
      if (data !== undefined && data !== null) {
        var contentTypeKey = findHeaderKey(headers, 'content-type');
        if (typeof data === 'string') {
          body = data;
        } else if (
          typeof URLSearchParams !== 'undefined' &&
          data instanceof URLSearchParams
        ) {
          body = data.toString();
          if (!contentTypeKey) {
            headers['Content-Type'] = 'application/x-www-form-urlencoded';
          }
        } else {
          body = JSON.stringify(data);
          if (!contentTypeKey) {
            headers['Content-Type'] = 'application/json';
          }
        }
      }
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
      var payload = JSON.stringify({
        url: url,
        method: method,
        headers: headers,
        body: body,
        timeout: config.timeout || 15000,
      });
      var rawText;
      try {
        rawText = nativeRequest(payload);
      } catch (e) {
        reject(makeError(errorMessage(e), config));
        return;
      }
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
        data: parseResponseBody(raw, config.responseType),
        status: raw.status,
        statusText: String(raw.status),
        headers: raw.headers || {},
        config: config,
        request: {},
      };
      if (raw.status >= 200 && raw.status < 300) {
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

  var axios = createAxios({ headers: {} });
  axios.AxiosError = Error;
  axios.isAxiosError = function (error) {
    return !!(error && error.isAxiosError);
  };
  axios.isCancel = function () {
    return false;
  };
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

  var consoleShim = {
    log: function () {},
    info: function () {},
    debug: function () {},
    warn: function () {},
    error: function () {},
    trace: function () {},
  };

  function createRequire() {
    var modules = {
      cheerio: cheerio,
      'crypto-js': typeof CryptoJS !== 'undefined' ? CryptoJS : {},
      dayjs: dayjs,
      'big-integer': bigInt,
      qs: qs,
      he: he,
      webdav: webdav,
      '@react-native-cookies/cookies': cookieShim,
      axios: axios,
    };
    return function require(name) {
      if (Object.prototype.hasOwnProperty.call(modules, name)) {
        return withDefault(modules[name]);
      }
      throw new Error('不支持的模块: ' + name);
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
    var userVariables =
      envData.userVariables && typeof envData.userVariables === 'object'
        ? envData.userVariables
        : {};
    var env = {
      appVersion: envData.appVersion || '0.9.0',
      os: envData.os || 'android',
      lang: envData.lang || 'zh-CN',
      userVariables: userVariables,
      getUserVariables: function () {
        return env.userVariables;
      },
    };
    var processObj = {
      platform: env.os,
      version: env.appVersion,
      env: env,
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
    if (
      typeof definition.platform !== 'string' ||
      !definition.platform.trim()
    ) {
      throw new Error('不是有效的 MusicFree 插件：缺少 platform');
    }
    var methods = METHOD_NAMES.filter(function (name) {
      return typeof definition[name] === 'function';
    });
    if (methods.length === 0) {
      throw new Error('插件没有实现任何可调用的方法');
    }
    plugins[pluginId] = { definition: definition };
    var version = definition.version;
    return {
      platform: definition.platform.trim(),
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
  try {
    if (typeof window.fetch !== 'function' || window.fetch.__yuuneNative !== true) {
      var nativeFetch = function (input, init) {
        init = init || {};
        var url = typeof input === 'string' ? input : String(input && input.url ? input.url : input);
        var headers = normalizeHeaders(init.headers || {});
        var method = String(init.method || 'GET').toUpperCase();
        return requestNative({
          url: url,
          method: method,
          headers: headers,
          data: init.body,
          timeout: 15000,
        }).then(function (response) {
          var bodyText =
            typeof response.data === 'string'
              ? response.data
              : JSON.stringify(response.data);
          var headerMap = response.headers || {};
          return {
            ok: response.status >= 200 && response.status < 300,
            status: response.status,
            statusText: response.statusText,
            headers: {
              get: function (name) {
                var key = findHeaderKey(headerMap, name);
                return key ? String(headerMap[key]) : null;
              },
            },
            text: function () {
              return Promise.resolve(bodyText);
            },
            json: function () {
              return Promise.resolve(JSON.parse(bodyText));
            },
          };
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
