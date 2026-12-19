import {
  buildMusicFreeManifest,
  extractMusicFreeLyric,
  looksLikeMusicFreeSource,
  mapMusicFreeTrack,
  musicFreeItemFromTrack,
  musicFreePluginIdForSource,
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
});
