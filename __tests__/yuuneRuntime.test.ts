import { BUILTIN_YUUNE_SOURCES } from '../src/core/plugins/builtinSources';
import { APP_VERSION } from '../src/core/version';
import {
  collectionBvidFromTrack,
  fetchYuuneCollection,
  fetchYuuneLyrics,
  isCollectionTrack,
  loadYuuneSource,
  looksLikeYuuneSource,
  mapYuuneTrack,
  resolveYuuneTrack,
  searchYuunePlugin,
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
  capabilities: ['search', 'resolve', 'lyrics', 'collection'],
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
    // v4.5：合集不再在搜索结果里展开，改为 collection 二级页按需拉取
    expect(bili!.version).toBe('4.6.2');
    // v4.6：拆出真实歌手（标题解析）并保留 UP 主名，供播放时匹配使用
    expect(bili!.source).toContain('function guessArtist');
    expect(bili!.source).toContain('uploader: uploader');
    expect(bili!.source).toContain('wbi/search/type');
    expect(bili!.source).toContain('PAGE_SIZE = 50');
    expect(bili!.source).toContain('signWbiQuery');
    expect(bili!.source).toContain('bili_cookie_v2');
    expect(bili!.source).toContain('collection: collection');
    expect(bili!.source).not.toContain('expandCollection');
    expect(bili!.source).not.toContain('CIRCUIT_LEVELS');
  });

  it('内置第二音源「酷我音乐」使用 YSP 契约，覆盖搜索与播放解析', () => {
    const kuwo = BUILTIN_YUUNE_SOURCES.find(item => item.id === 'yuune.kuwo');
    expect(kuwo).toBeDefined();
    expect(looksLikeYuuneSource(kuwo!.source)).toBe(true);
    expect(kuwo!.source).not.toMatch(/require\(['"]axios['"]\)/);
    expect(kuwo!.source).toContain('yuune.http(');
    expect(kuwo!.source).toContain('search.kuwo.cn');
    expect(kuwo!.source).toContain('antiserver.kuwo.cn');
    expect(kuwo!.source).toContain('nmobi.kuwo.cn');
    expect(kuwo!.source).toContain("id: 'yuune.kuwo'");
    // 时长按毫秒入队：搜索条目 DURATION 是秒，必须换算成毫秒，避免匹配时被当成 0
    expect(kuwo!.source).toContain('sec * 1000');
  });

  it('加载音源并规范化元信息', async () => {
    mockLoad.mockResolvedValue(JSON.stringify(manifest));
    const loaded = await loadYuuneSource(plugin.yuuneSource!);
    expect(loaded.manifest).toEqual(manifest);
    expect(mockLoad).toHaveBeenCalledWith(
      'yuune.bilibili',
      plugin.yuuneSource,
      expect.stringContaining(APP_VERSION),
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

  it('识别合集条目并从音源拉取合集分P曲目', async () => {
    const parent = mapYuuneTrack(manifest, {
      id: 'BV1col',
      bvid: 'BV1col',
      title: '2026抖音热歌合集',
      artist: '音乐歌单up',
      duration: 6558000,
      _isCollection: true,
    });
    expect(parent).not.toBeNull();
    expect(isCollectionTrack(parent!)).toBe(true);
    expect(collectionBvidFromTrack(parent!)).toBe('BV1col');

    const single = mapYuuneTrack(manifest, {
      id: 'BV1single',
      bvid: 'BV1single',
      title: '单曲',
      duration: 200000,
    });
    expect(isCollectionTrack(single!)).toBe(false);
    expect(isCollectionTrack({ ...single!, source: 'local' })).toBe(false);

    mockInvoke.mockResolvedValueOnce(
      JSON.stringify([
        {
          id: 'BV1col#111',
          bvid: 'BV1col',
          cid: '111',
          title: '第一首',
          duration: 180000,
        },
        {
          id: 'BV1col#222',
          bvid: 'BV1col',
          cid: '222',
          title: '第二首',
          duration: 200000,
        },
      ]),
    );
    const list = await fetchYuuneCollection(plugin, parent!);
    expect(mockInvoke).toHaveBeenCalledWith(
      'yuune.bilibili',
      'collection',
      JSON.stringify(['BV1col']),
    );
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({
      id: 'plugin:yuune.bilibili:BV1col#111',
      title: '第一首',
      artist: '音乐歌单up',
      album: '2026抖音热歌合集',
      duration: 180000,
    });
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
