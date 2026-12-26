import { BUILTIN_YUUNE_SOURCES } from '../src/core/plugins/builtinSources';
import {
  loadYuuneSource,
  looksLikeYuuneSource,
  mapYuuneTrack,
  resolveYuuneTrack,
  searchYuunePlugin,
  fetchYuuneLyrics,
  yuuneItemFromTrack,
} from '../src/core/plugins/yuuneRuntime';
import type { InstalledPlugin, PluginManifest } from '../src/core/plugins/pluginRuntime';

jest.mock('../src/native/bridge', () => ({
  yuuneLoad: jest.fn(),
  yuuneInvoke: jest.fn(),
  appendAppLog: jest.fn(() => Promise.resolve(true)),
}));

import { yuuneLoad, yuuneInvoke } from '../src/native/bridge';

const mockLoad = yuuneLoad as jest.Mock;
const mockInvoke = yuuneInvoke as jest.Mock;

const manifest: PluginManifest = {
  id: 'yuune.bilibili',
  name: 'B站免费音源',
  version: '4.2.0',
  capabilities: ['search', 'resolve', 'lyrics'],
};

const plugin: InstalledPlugin = {
  manifest,
  enabled: true,
  installedAt: 1,
  engine: 'yuune',
  builtin: true,
  source: '予音内置 · B站免费音源',
  yuuneSource: 'yuune.defineSource({ id: "yuune.bilibili" })',
};

beforeEach(() => {
  mockLoad.mockReset();
  mockInvoke.mockReset();
});

describe('YSP v1 予音原生音源协议', () => {
  it('识别 YSP 源码并拒绝声明式 JSON 与 MusicFree 脚本', () => {
    expect(looksLikeYuuneSource('yuune.defineSource({ id: "yuune.bilibili" })')).toBe(true);
    expect(looksLikeYuuneSource('{"id":"demo","capabilities":["search"]}')).toBe(false);
    expect(looksLikeYuuneSource("module.exports = { platform: 'x' };")).toBe(false);
  });

  it('内置第一方音源使用 YSP 契约且包含全部能力', () => {
    expect(BUILTIN_YUUNE_SOURCES.length).toBeGreaterThan(0);
    const bili = BUILTIN_YUUNE_SOURCES.find(item => item.id === 'yuune.bilibili');
    expect(bili).toBeDefined();
    expect(looksLikeYuuneSource(bili!.source)).toBe(true);
    expect(bili!.source).not.toMatch(/require\(['"]axios['"]\)/);
    expect(bili!.source).toContain('yuune.http(');
    // v4.3：WBI 签名搜索 + 详情页足量分页，不再有长时间风控熔断
    expect(bili!.version).toBe('4.4.0');
    expect(bili!.source).toContain('wbi/search/type');
    expect(bili!.source).toContain('PAGE_SIZE = 50');
    expect(bili!.source).toContain('signWbiQuery');
    expect(bili!.source).toContain('bili_cookie_v2');
    expect(bili!.source).not.toContain('CIRCUIT_LEVELS');
  });

  it('加载音源并规范化元信息', async () => {
    mockLoad.mockResolvedValue(JSON.stringify(manifest));
    const loaded = await loadYuuneSource(plugin.yuuneSource!);
    expect(loaded.manifest).toEqual(manifest);
    expect(mockLoad).toHaveBeenCalledWith(
      'yuune.bilibili',
      plugin.yuuneSource,
      expect.stringContaining('0.42.1'),
    );
  });

  it('映射音源条目并保留 pluginRaw 供解析与歌词复用', () => {
    const rawItem = {
      id: 'BV1xx',
      bvid: 'BV1xx',
      title: '森林时光',
      artist: 'くもゆ',
      artwork: '//i0.hdslb.com/a.jpg',
      duration: 181000,
      _cid: '12345',
    };
    const track = mapYuuneTrack(manifest, rawItem);
    expect(track).toMatchObject({
      id: `plugin:${manifest.id}:BV1xx`,
      source: 'plugin',
      title: '森林时光',
      artist: 'くもゆ',
      duration: 181000,
      artworkUri: 'https://i0.hdslb.com/a.jpg',
      pluginId: manifest.id,
    });
    expect(JSON.parse(track!.pluginRaw!)).toMatchObject({ bvid: 'BV1xx', _cid: '12345' });
    expect(yuuneItemFromTrack(track!)).toMatchObject({ bvid: 'BV1xx', _cid: '12345' });
  });

  it('缺失 pluginRaw 时能从 id 中的 #cid 还原 bvid / cid', () => {
    const track = mapYuuneTrack(manifest, {
      id: 'BV1J3411J722#39344734671',
      bvid: 'BV1J3411J722',
      cid: '39344734671',
      title: '年年有熊:带我到山顶',
      artist: '东宝木星',
      duration: 171000,
    });
    const stripped = { ...track!, pluginRaw: undefined, raw: {} };
    const item = yuuneItemFromTrack(stripped);
    expect(item).toMatchObject({
      id: 'BV1J3411J722',
      bvid: 'BV1J3411J722',
      cid: '39344734671',
    });
  });

  it('搜索分页参数透传到 YSP 音源', async () => {
    mockInvoke.mockResolvedValueOnce(JSON.stringify([]));
    await searchYuunePlugin(plugin, '熊出没', 2);
    expect(mockInvoke).toHaveBeenCalledWith(
      'yuune.bilibili',
      'search',
      JSON.stringify(['熊出没', 2, 'music']),
    );
  });

  it('搜索、解析与歌词均走 YSP 通道', async () => {
    mockLoad.mockResolvedValue(JSON.stringify(manifest));
    const rawItem = { id: 'BV1yy', title: '晴天', artist: '周杰伦', duration: 269000 };
    mockInvoke
      .mockResolvedValueOnce(JSON.stringify([rawItem]))
      .mockResolvedValueOnce(
        JSON.stringify({
          url: 'https://cdn.example.test/audio.m4s',
          headers: { Referer: 'https://www.bilibili.com/', 'User-Agent': 'UA' },
        }),
      )
      .mockResolvedValueOnce(JSON.stringify('[00:00.00]故事的小黄花'));

    const found = await searchYuunePlugin(plugin, '晴天');
    expect(found).toHaveLength(1);
    expect(mockInvoke).toHaveBeenNthCalledWith(
      1,
      'yuune.bilibili',
      'search',
      JSON.stringify(['晴天', 1, 'music']),
    );

    const resolved = await resolveYuuneTrack(plugin, found[0]);
    expect(resolved.uri).toBe('https://cdn.example.test/audio.m4s');
    expect(resolved.headers).toEqual({
      Referer: 'https://www.bilibili.com/',
      'User-Agent': 'UA',
    });

    const lyric = await fetchYuuneLyrics(plugin, found[0]);
    expect(lyric).toBe('[00:00.00]故事的小黄花');
  });
});
