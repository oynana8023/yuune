import {
  fetchLyricsWithPlugin,
  getByPath,
  interpolate,
  parseDurationValue,
  parsePluginManifestText,
  resolveWithPlugin,
  searchWithPlugin,
  validateManifest,
  withTimeout,
  type FetchLike,
  type PluginManifest,
} from '../src/core/plugins/pluginRuntime';

const manifest: PluginManifest = {
  id: 'demo-src',
  name: 'Demo Source',
  version: '0.1.0',
  capabilities: ['search', 'resolve', 'lyrics'],
  search: {
    url: 'https://example.test/search?q={{encodedKeyword}}',
    listPath: 'data.list',
    map: {
      id: 'id',
      title: 'name',
      artist: 'artists',
      album: 'album',
      cover: 'pic',
      duration: 'duration',
      url: 'playUrl',
    },
  },
  resolve: {
    url: 'https://example.test/resolve?id={{id}}',
    method: 'POST',
    body: '{"id":"{{id}}"}',
    map: { url: 'data.url', cover: 'data.cover' },
  },
  lyrics: {
    url: 'https://example.test/lyrics?id={{id}}',
    map: { lrc: 'data.lrc' },
  },
};

function createFetch(routes: Record<string, unknown>): FetchLike {
  return async (input: string) => {
    const key = input.replace('https://example.test', '');
    if (!(key in routes)) {
      return { ok: false, status: 404, json: async () => ({}) };
    }
    return { ok: true, status: 200, json: async () => routes[key] };
  };
}

describe('plugin helpers', () => {
  it('interpolates placeholders with fallback to empty string', () => {
    expect(
      interpolate('a?q={{keyword}}&id={{missing}}', { keyword: '晴天' }),
    ).toBe('a?q=晴天&id=');
  });

  it('reads nested paths including array indexes', () => {
    const data = { data: { list: [{ name: '晴天' }] } };
    expect(getByPath(data, 'data.list.0.name')).toBe('晴天');
    expect(getByPath(data, 'data.list[0].name')).toBe('晴天');
    expect(getByPath(data, '')).toBe(data);
    expect(getByPath(data, 'data.missing')).toBeUndefined();
  });

  it('parses durations from numbers and colon strings', () => {
    expect(parseDurationValue(245000)).toBe(245000);
    expect(parseDurationValue(245)).toBe(245000);
    expect(parseDurationValue('4:29')).toBe(269000);
    expect(parseDurationValue('invalid')).toBe(0);
  });

  it('times out hanging source requests', async () => {
    await expect(
      withTimeout(new Promise(() => {}), 10, '请求超时'),
    ).rejects.toThrow('请求超时');
    await expect(withTimeout(Promise.resolve('ok'), 500)).resolves.toBe('ok');
  });
});

describe('manifest validation', () => {
  it('accepts a valid manifest', () => {
    const parsed = parsePluginManifestText(JSON.stringify(manifest));
    expect(parsed.id).toBe('demo-src');
    expect(parsed.capabilities).toEqual(['search', 'resolve', 'lyrics']);
  });

  it('rejects invalid JSON and incomplete manifests', () => {
    expect(() => parsePluginManifestText('{bad')).toThrow('JSON');
    expect(() => validateManifest({ id: 'x' })).toThrow();
    expect(() =>
      validateManifest({
        id: 'valid-id',
        name: 'N',
        version: '1.0.0',
        capabilities: ['download'],
      }),
    ).toThrow('不支持的能力');
    expect(() =>
      validateManifest({
        id: 'valid-id',
        name: 'N',
        version: '1.0.0',
        capabilities: ['search'],
        search: {
          url: 'https://example.test',
          listPath: 'data',
          map: { id: 'id' },
        },
      }),
    ).toThrow('title');
  });
});

describe('plugin runtime requests', () => {
  it('maps search results into plugin tracks', async () => {
    const fetchImpl = createFetch({
      '/search?q=%E6%99%B4%E5%A4%A9': {
        data: {
          list: [
            {
              id: 's1',
              name: '晴天',
              artists: '周杰伦',
              album: '叶惠美',
              pic: 'https://img.test/s1.jpg',
              duration: '4:29',
            },
            { id: '', name: '缺少 id' },
          ],
        },
      },
    });
    const tracks = await searchWithPlugin(manifest, '晴天', fetchImpl);
    expect(tracks).toHaveLength(1);
    expect(tracks[0]).toMatchObject({
      id: 'plugin:demo-src:s1',
      source: 'plugin',
      title: '晴天',
      artist: '周杰伦',
      album: '叶惠美',
      duration: 269000,
      artworkUri: 'https://img.test/s1.jpg',
      pluginId: 'demo-src',
      uri: '',
    });
    expect(tracks[0].raw?.id).toBe('s1');
  });

  it('resolves a playable url and updates cover', async () => {
    const fetchImpl = createFetch({
      '/resolve?id=s1': {
        data: {
          url: 'https://cdn.test/s1.mp3',
          cover: 'https://img.test/new.jpg',
        },
      },
    });
    const resolved = await resolveWithPlugin(
      manifest,
      {
        id: 'plugin:demo-src:s1',
        source: 'plugin',
        title: '晴天',
        artist: '周杰伦',
        album: '叶惠美',
        duration: 269000,
        uri: '',
        pluginId: 'demo-src',
        raw: { id: 's1' },
      },
      fetchImpl,
    );
    expect(resolved.uri).toBe('https://cdn.test/s1.mp3');
    expect(resolved.artworkUri).toBe('https://img.test/new.jpg');
  });

  it('throws when plugin lacks resolve capability and has no direct url', async () => {
    const searchOnly: PluginManifest = {
      id: 'only-search',
      name: 'Only Search',
      version: '0.1.0',
      capabilities: ['search'],
      search: manifest.search,
    };
    await expect(
      resolveWithPlugin(searchOnly, {
        id: 'plugin:only-search:1',
        source: 'plugin',
        title: 'T',
        artist: 'A',
        album: '',
        duration: 0,
        uri: '',
        pluginId: 'only-search',
      }),
    ).rejects.toThrow('不支持解析播放地址');
  });

  it('fetches lyrics with plugin', async () => {
    const fetchImpl = createFetch({
      '/lyrics?id=s1': { data: { lrc: '[00:01.00]故事的小黄花' } },
    });
    const lrc = await fetchLyricsWithPlugin(
      manifest,
      {
        id: 'plugin:demo-src:s1',
        source: 'plugin',
        title: '晴天',
        artist: '周杰伦',
        album: '',
        duration: 0,
        uri: '',
        pluginId: 'demo-src',
        raw: { id: 's1' },
      },
      fetchImpl,
    );
    expect(lrc).toContain('故事的小黄花');
  });

  it('throws on non-ok responses', async () => {
    const fetchImpl = createFetch({});
    await expect(searchWithPlugin(manifest, 'x', fetchImpl)).rejects.toThrow(
      '404',
    );
  });
});
