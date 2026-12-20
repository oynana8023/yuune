/* eslint-env node, jest */
/* global globalThis */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const assetDir = path.join(
  __dirname,
  '..',
  'android',
  'app',
  'src',
  'main',
  'assets',
  'musicfree',
);
const cryptoJsCode = fs.readFileSync(
  path.join(assetDir, 'crypto-js.min.js'),
  'utf8',
);
const runtimeCode = fs.readFileSync(path.join(assetDir, 'runtime.js'), 'utf8');

const PLUGIN_SOURCE = `
var crypto = require('crypto');
var axios = require('axios');
module.exports = {
  platform: '测试音源',
  version: '1.0.0',
  author: 'tester',
  supportedSearchType: ['music'],
  hash: function () {
    return {
      md5Hex: crypto.createHash('md5').update('68656c6c6f', 'hex').digest('hex'),
      md5Latin1: crypto.createHash('md5').update('\\xe9', 'latin1').digest('hex'),
      md5Base64: crypto.createHash('md5').update('aGVsbG8=', 'base64').digest('hex'),
      sha256: crypto.createHash('sha256').update('hello').digest('hex'),
      hmacHex: crypto.createHmac('sha256', 'key').update('68656c6c6f', 'hex').digest('hex'),
      chained: crypto.createHash('md5').update('6865', 'hex').update('6c6c6f', 'hex').digest('hex')
    };
  },
  responseOffset: function () {
    var source = new Uint8Array([0, 1, 2, 3, 250]);
    var view = source.subarray(1, 4);
    var res = new Response(view, { status: 201, headers: { 'x-demo': 'ok' } });
    return res.arrayBuffer().then(function (buf) {
      return {
        bytes: Array.from(new Uint8Array(buf)),
        status: res.status,
        ok: res.ok,
        header: res.headers.get('x-demo')
      };
    });
  },
  fetchCharset: function () {
    return fetch('https://test.local/gbk-header').then(function (r) { return r.text(); }).then(function (t1) {
      return fetch('https://test.local/gbk-meta').then(function (r) { return r.text(); }).then(function (t2) {
        return fetch('https://test.local/gbk-sniff').then(function (r) { return r.text(); }).then(function (t3) {
          return fetch('https://test.local/utf8').then(function (r) { return r.text(); }).then(function (t4) {
            return { t1: t1, t2: t2, t3: t3, t4: t4 };
          });
        });
      });
    });
  },
  upload: function () {
    var fd = new FormData();
    fd.append('field', '值');
    fd.append('file', new Blob([new Uint8Array([1, 2, 3, 250])], { type: 'application/octet-stream' }), 'demo.bin');
    fd.append('doc', { name: 'doc.txt', data: 'hi' });
    return fetch('https://test.local/upload', { method: 'POST', body: fd }).then(function (res) {
      return res.json();
    });
  },
  axiosUpload: function () {
    var fd = new FormData();
    fd.append('file', new Blob([new Uint8Array([9, 8, 7])]), 'a.bin');
    return axios.post('https://test.local/axios-upload', fd).then(function (res) {
      return res.data;
    });
  },
  random: function () {
    var out = crypto.randomBytes(70000);
    var allSame = true;
    for (var i = 0; i < out.length; i += 1) {
      if (out[i] !== 0x5a) {
        allSame = false;
        break;
      }
    }
    return {
      length: out.length,
      allSame: allSame,
      calls: window.__randCalls.slice()
    };
  }
};
`;

function createRuntime() {
  const calls = [];
  const results = new Map();
  const waiters = new Map();

  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    TextEncoder: globalThis.TextEncoder,
    TextDecoder: globalThis.TextDecoder,
    atob: globalThis.atob,
    btoa: globalThis.btoa,
    Blob: globalThis.Blob,
    URL: globalThis.URL,
    URLSearchParams: globalThis.URLSearchParams,
  };
  const context = vm.createContext(sandbox);
  vm.runInContext(
    'globalThis.window = globalThis; globalThis.self = globalThis;',
    context,
  );
  const win = context.window;

  win.localStorage = {
    _store: {},
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(this._store, key)
        ? this._store[key]
        : null;
    },
    setItem(key, value) {
      this._store[key] = String(value);
    },
    removeItem(key) {
      delete this._store[key];
    },
  };

  function base64(bytes) {
    return Buffer.from(bytes).toString('base64');
  }

  function respond(payload) {
    const url = payload.url || '';
    if (url.indexOf('/axios-upload') >= 0) {
      return {
        status: 200,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ok: true, via: 'axios' }),
      };
    }
    if (url.indexOf('/upload') >= 0) {
      return {
        status: 200,
        headers: { 'content-type': 'application/json' },
        body: base64(Buffer.from(JSON.stringify({ ok: true, upload: true }))),
        binary: true,
      };
    }
    if (url.indexOf('/gbk-header') >= 0) {
      return {
        status: 200,
        headers: { 'content-type': 'text/html; charset=gbk' },
        body: base64([0xc4, 0xe3, 0xba, 0xc3]),
        binary: true,
      };
    }
    if (url.indexOf('/gbk-meta') >= 0) {
      return {
        status: 200,
        headers: { 'content-type': 'text/html' },
        body: base64(
          Buffer.concat([
            Buffer.from('<meta charset="gbk"><p>', 'latin1'),
            Buffer.from([0xc4, 0xe3, 0xba, 0xc3]),
          ]),
        ),
        binary: true,
      };
    }
    if (url.indexOf('/gbk-sniff') >= 0) {
      return {
        status: 200,
        headers: { 'content-type': 'text/html' },
        body: base64([0xc4, 0xe3, 0xba, 0xc3]),
        binary: true,
      };
    }
    if (url.indexOf('/utf8') >= 0) {
      return {
        status: 200,
        headers: { 'content-type': 'text/plain' },
        body: base64(Buffer.from('予音', 'utf8')),
        binary: true,
      };
    }
    return {
      status: 200,
      headers: { 'content-type': 'text/plain' },
      body: base64(Buffer.from('ok')),
      binary: true,
    };
  }

  win.YuuneHost = {
    request() {
      throw new Error('sync request should not be used in tests');
    },
    requestAsync(payload) {
      const outer = JSON.parse(payload);
      const inner = JSON.parse(outer.payload);
      calls.push(inner);
      const response = respond(inner);
      setImmediate(() => {
        win.__mfHttpResponse(outer.id, JSON.stringify(response));
      });
    },
    onResult(id, ok, payload) {
      results.set(id, { ok, payload });
      const waiter = waiters.get(id);
      if (waiter) {
        waiters.delete(id);
        waiter(results.get(id));
      }
    },
  };

  vm.runInContext(cryptoJsCode, context);
  vm.runInContext(runtimeCode, context);

  win.__randCalls = [];
  win.crypto = {
    getRandomValues(arr) {
      if (arr.length > 65536) {
        throw new Error('QuotaExceededError');
      }
      win.__randCalls.push(arr.length);
      for (let i = 0; i < arr.length; i += 1) {
        arr[i] = 0x5a;
      }
      return arr;
    },
  };

  function waitFor(id) {
    if (results.has(id)) {
      return Promise.resolve(results.get(id));
    }
    return new Promise(resolve => waiters.set(id, resolve));
  }

  async function loadPlugin() {
    win.__mfLoad(
      JSON.stringify({
        id: 'load1',
        pluginId: 'p1',
        source: PLUGIN_SOURCE,
        env: JSON.stringify({
          appVersion: '0.29.4',
          os: 'android',
          lang: 'zh-CN',
          userVariables: {},
        }),
      }),
    );
    const res = await waitFor('load1');
    if (!res.ok) {
      throw new Error('load plugin failed: ' + res.payload);
    }
  }

  async function invoke(method, args = []) {
    const id = 'inv-' + method + '-' + Math.random().toString(16).slice(2);
    win.__mfInvoke(
      JSON.stringify({
        id,
        pluginId: 'p1',
        method,
        args: JSON.stringify(args),
      }),
    );
    const res = await waitFor(id);
    if (!res.ok) {
      throw new Error('invoke ' + method + ' failed: ' + res.payload);
    }
    return JSON.parse(res.payload);
  }

  return { calls, loadPlugin, invoke };
}

async function createLoadedRuntime() {
  const runtime = createRuntime();
  await runtime.loadPlugin();
  return runtime;
}

describe('musicfree sandbox runtime regressions', () => {
  it('honors hex/latin1/base64 encodings in crypto update', async () => {
    const runtime = await createLoadedRuntime();
    await expect(runtime.invoke('hash')).resolves.toEqual({
      md5Hex: '5d41402abc4b2a76b9719d911017c592',
      md5Latin1: '3406877694691ddd1dfb0aca54681407',
      md5Base64: '5d41402abc4b2a76b9719d911017c592',
      sha256:
        '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',
      hmacHex:
        '9307b3b915efb5171ff14d8cb55fbcc798c6c0ef1456d66ded1a6aa723a58b7b',
      chained: '5d41402abc4b2a76b9719d911017c592',
    });
  });

  it('respects TypedArray view offsets in Response constructor', async () => {
    const runtime = await createLoadedRuntime();
    await expect(runtime.invoke('responseOffset')).resolves.toEqual({
      bytes: [1, 2, 3],
      status: 201,
      ok: true,
      header: 'ok',
    });
  });

  it('sniffs GBK in fetch responses via header, meta and invalid UTF-8 fallback', async () => {
    const runtime = await createLoadedRuntime();
    await expect(runtime.invoke('fetchCharset')).resolves.toEqual({
      t1: '你好',
      t2: '<meta charset="gbk"><p>你好',
      t3: '你好',
      t4: '予音',
    });
  });

  it('serializes real FormData file bytes for fetch and axios uploads', async () => {
    const runtime = await createLoadedRuntime();

    await expect(runtime.invoke('upload')).resolves.toEqual({
      ok: true,
      upload: true,
    });
    const uploadCall = runtime.calls.find(
      call => call.url === 'https://test.local/upload',
    );
    expect(uploadCall).toBeTruthy();
    expect(uploadCall.bodyBase64).toBeTruthy();
    expect(uploadCall.body).toBeNull();
    expect(
      /^multipart\/form-data; boundary=/.test(
        uploadCall.headers['Content-Type'] ||
          uploadCall.headers['content-type'] ||
          '',
      ),
    ).toBe(true);
    const uploadBody = Buffer.from(uploadCall.bodyBase64, 'base64');
    const uploadText = uploadBody.toString('utf8');
    expect(uploadText).toContain('name="field"');
    expect(uploadText).toContain('值');
    expect(uploadText).toContain('filename="demo.bin"');
    expect(uploadText).toContain('Content-Type: application/octet-stream');
    expect(
      uploadBody.indexOf(Buffer.from([1, 2, 3, 250])),
    ).toBeGreaterThanOrEqual(0);
    expect(uploadText).not.toContain('[file:');
    expect(uploadText).toContain('filename="doc.txt"');
    expect(uploadText).toContain('\r\n\r\nhi\r\n');

    await expect(runtime.invoke('axiosUpload')).resolves.toEqual({
      ok: true,
      via: 'axios',
    });
    const axiosCall = runtime.calls.find(
      call => call.url === 'https://test.local/axios-upload',
    );
    expect(axiosCall).toBeTruthy();
    expect(axiosCall.bodyBase64).toBeTruthy();
    const axiosBody = Buffer.from(axiosCall.bodyBase64, 'base64');
    expect(axiosBody.indexOf(Buffer.from([9, 8, 7]))).toBeGreaterThanOrEqual(0);
    expect(
      /^multipart\/form-data; boundary=/.test(
        axiosCall.headers['Content-Type'] ||
          axiosCall.headers['content-type'] ||
          '',
      ),
    ).toBe(true);
  });

  it('chunks WebCrypto randomBytes beyond the 64KB quota', async () => {
    const runtime = await createLoadedRuntime();
    await expect(runtime.invoke('random')).resolves.toEqual({
      length: 70000,
      allSame: true,
      calls: [65536, 4464],
    });
  });
});
