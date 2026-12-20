import {
  buildMusicFreeManifest,
  extractMusicFreeLyric,
  extractMusicFreeSearchList,
  extractMusicFreeSource,
  looksLikeMusicFreeSource,
  mapMusicFreeTrack,
  musicFreeItemFromTrack,
  musicFreePluginIdForSource,
  MUSICFREE_QUALITIES,
  pickMusicFreeSearchType,
} from '../src/core/plugins/musicFreeRuntime';
import type { MusicFreePluginMeta } from '../src/core/plugins/pluginRuntime';

const meta: MusicFreePluginMeta = {
  platform: '测试音源',
  version: '1.2.3',
  author: 'tester',
  methods: ['search', 'getMediaSource', 'getLyric'],
  supportedSearchType: ['music'],
};

describe('musicfree compatibility helpers', () => {
  it('detects MusicFree scripts and rejects declarative JSON', () => {
    expect(
      looksLikeMusicFreeSource(
        "const axios = require('axios'); module.exports = { platform: 'x', search() {} };",
      ),
    ).toBe(true);
    expect(
      looksLikeMusicFreeSource(
        '{"id":"demo","name":"Demo","version":"1.0.0","capabilities":["search"]}',
      ),
    ).toBe(false);
  });

  it('builds a synthetic manifest with stable ids and capabilities', () => {
    const source = 'module.exports = { platform: "测试音源" };';
    const manifest = buildMusicFreeManifest(meta, source);
    expect(manifest.id).toBe(musicFreePluginIdForSource(source));
    expect(manifest.id).toMatch(/^mf-[a-z0-9]+$/);
    expect(manifest.name).toBe('测试音源');
    expect(manifest.capabilities).toEqual(['search', 'resolve', 'lyrics']);
    expect(() =>
      buildMusicFreeManifest({ ...meta, methods: ['getAlbumInfo'] }, source),
    ).toThrow('未实现搜索、播放解析或歌词能力');
  });

  it('maps MusicFree tracks while preserving the raw item JSON', () => {
    const manifest = buildMusicFreeManifest(meta, 'source');
    const rawItem = {
      id: 'm1',
      title: '晴天',
      artist: '周杰伦',
      album: '叶惠美',
      artwork: 'https://img.example.test/1.jpg',
      duration: 269000,
      extra: { quality: 'high' },
    };
    const track = mapMusicFreeTrack(manifest, rawItem);
    if (!track) {
      throw new Error('expected MusicFree track to be mapped');
    }
    expect(track).toMatchObject({
      id: `plugin:${manifest.id}:m1`,
      source: 'plugin',
      pluginId: manifest.id,
      title: '晴天',
      artist: '周杰伦',
      album: '叶惠美',
      duration: 269000,
      artworkUri: 'https://img.example.test/1.jpg',
    });
    expect(JSON.parse(track.pluginRaw ?? '{}')).toEqual(rawItem);
    expect(musicFreeItemFromTrack(track)).toEqual(rawItem);
    expect(mapMusicFreeTrack(manifest, { id: 'empty' })).toBeNull();
  });

  it('extracts lyric text from string, rawLrc and nested objects', () => {
    expect(extractMusicFreeLyric('[00:00.00]hello')).toBe('[00:00.00]hello');
    expect(
      extractMusicFreeLyric({ rawLrc: '[00:01.00]raw', translation: '翻译' }),
    ).toBe('[00:01.00]raw');
    expect(extractMusicFreeLyric({ data: { lyric: '[00:02.00]nested' } })).toBe(
      '[00:02.00]nested',
    );
    expect(extractMusicFreeLyric({})).toBe('');
  });

  it('picks supported search type and keeps music as default', () => {
    expect(pickMusicFreeSearchType(undefined)).toBe('music');
    expect(pickMusicFreeSearchType(meta)).toBe('music');
    expect(pickMusicFreeSearchType({ ...meta, supportedSearchType: [] })).toBe(
      'music',
    );
    expect(
      pickMusicFreeSearchType({
        ...meta,
        supportedSearchType: ['album', 'music'],
      }),
    ).toBe('music');
    expect(
      pickMusicFreeSearchType({ ...meta, supportedSearchType: ['single'] }),
    ).toBe('single');
  });

  it('extracts search lists from array and nested payload shapes', () => {
    expect(extractMusicFreeSearchList([{ id: 1 }])).toEqual([{ id: 1 }]);
    expect(extractMusicFreeSearchList({ data: [{ id: 2 }] })).toEqual([
      { id: 2 },
    ]);
    expect(extractMusicFreeSearchList({ data: { list: [{ id: 3 }] } })).toEqual(
      [{ id: 3 }],
    );
    expect(extractMusicFreeSearchList({ songs: [{ id: 4 }] })).toEqual([
      { id: 4 },
    ]);
    expect(extractMusicFreeSearchList({ data: [] })).toEqual([]);
    expect(
      extractMusicFreeSearchList({
        data: { results: { tracks: [{ id: 5 }] } },
      }),
    ).toEqual([{ id: 5 }]);
    expect(
      extractMusicFreeSearchList({ result: { items: [{ id: 6 }] } }),
    ).toEqual([{ id: 6 }]);
    expect(extractMusicFreeSearchList(null)).toEqual([]);
  });

  it('extracts resolved media source, headers and covers across return shapes', () => {
    expect(extractMusicFreeSource('https://a.test/1.mp3')).toEqual({
      url: 'https://a.test/1.mp3',
      cover: '',
    });
    expect(extractMusicFreeSource({ playUrl: 'https://a.test/2.mp3' })).toEqual(
      {
        url: 'https://a.test/2.mp3',
        cover: '',
      },
    );
    expect(
      extractMusicFreeSource({
        data: {
          url: 'https://a.test/3.mp3',
          cover: '//img.test/3.jpg',
          headers: {
            Referer: 'https://www.bilibili.com',
            'User-Agent': ['Mozilla/5.0', 'Yuune/0.28'],
            Ignored: null,
          },
        },
      }),
    ).toEqual({
      url: 'https://a.test/3.mp3',
      cover: 'https://img.test/3.jpg',
      headers: {
        Referer: 'https://www.bilibili.com',
        'User-Agent': 'Mozilla/5.0, Yuune/0.28',
      },
    });
    expect(
      extractMusicFreeSource({
        url: 'https://a.test/4.mp3',
        headers: [['Referer', 'https://www.douyin.com']],
      }),
    ).toEqual({
      url: 'https://a.test/4.mp3',
      cover: '',
      headers: { Referer: 'https://www.douyin.com' },
    });
    expect(extractMusicFreeSource({})).toEqual({ url: '', cover: '' });
    expect(MUSICFREE_QUALITIES).toContain('standard');
    expect(MUSICFREE_QUALITIES).toContain('flac');
  });

  it('normalizes object artists, albums and cover fields', () => {
    const manifest = buildMusicFreeManifest(meta, 'source');
    const track = mapMusicFreeTrack(manifest, {
      id: 'm2',
      name: '夜曲',
      artist: [{ name: '周杰伦' }, { name: '方文山' }],
      album: { name: '十一月的萧邦' },
      picUrl: '//img.test/2.jpg',
      duration: '4:28',
      interval: '04:28',
      playUrl: 'https://a.test/night.mp3',
    });
    if (!track) {
      throw new Error('expected MusicFree track to be mapped');
    }
    expect(track).toMatchObject({
      title: '夜曲',
      artist: '周杰伦 / 方文山',
      album: '十一月的萧邦',
      artworkUri: 'https://img.test/2.jpg',
      uri: 'https://a.test/night.mp3',
      duration: 268000,
    });
  });
});
