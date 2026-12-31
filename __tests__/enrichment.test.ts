import {
  applyEnrichment,
  buildEnrichmentPatch,
  buildSearchKeywords,
  normalizeLocalMetadata,
  pickBestLocalMatch,
  sanitizeEnrichmentCache,
  shouldAttemptEnrichment,
  type LocalEnrichment,
} from '../src/core/library/enrichment';
import type { Track } from '../src/core/types';

function localTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: 'local:1',
    source: 'local',
    title: '未知歌曲',
    artist: '未知歌手',
    album: '未知专辑',
    duration: 269000,
    uri: 'content://media/external/audio/media/1',
    ...overrides,
  };
}

function pluginTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: 'plugin:demo:1',
    source: 'plugin',
    title: '晴天',
    artist: '周杰伦',
    album: '叶惠美',
    duration: 269500,
    uri: 'https://cdn.example.test/1.mp3',
    artworkUri: 'https://img.example.test/qingtian.jpg',
    pluginId: 'demo',
    ...overrides,
  };
}

describe('local music enrichment helpers', () => {
  it('normalizes artist and title from file names', () => {
    const track = normalizeLocalMetadata(
      localTrack({
        title: '周杰伦 - 晴天.mp3',
        artist: '<unknown>',
        fileName: '周杰伦 - 晴天.mp3',
      }),
    );
    expect(track.artist).toBe('周杰伦');
    expect(track.title).toBe('晴天');
    expect(track.album).toBe('未知专辑');
  });

  it('handles track number prefixes, bracket artists and duplicate artist prefixes', () => {
    const numbered = normalizeLocalMetadata(
      localTrack({
        title: '01 - 告白气球.flac',
        artist: 'unknown',
        fileName: '01 - 告白气球.flac',
      }),
    );
    expect(numbered.title).toBe('告白气球');
    expect(numbered.artist).toBe('未知歌手');

    const bracket = normalizeLocalMetadata(
      localTrack({ title: '【五月天】突然好想你', artist: '' }),
    );
    expect(bracket.artist).toBe('五月天');
    expect(bracket.title).toBe('突然好想你');

    const duplicate = normalizeLocalMetadata(
      localTrack({ title: '周杰伦 - 晴天', artist: '周杰伦' }),
    );
    expect(duplicate.title).toBe('晴天');
    expect(duplicate.artist).toBe('周杰伦');
  });

  it('falls back to file name when title is missing', () => {
    const track = normalizeLocalMetadata(
      localTrack({
        title: '',
        fileName: '林俊杰 - 江南.mp3',
        artworkUri: '',
      }),
    );
    expect(track.title).toBe('江南');
    expect(track.artist).toBe('林俊杰');
    expect(track.artworkUri).toBeUndefined();
  });

  it('picks the best plugin match and fills missing cover and album', () => {
    const local = normalizeLocalMetadata(
      localTrack({
        title: '晴天',
        artist: '未知歌手',
        artworkUri: undefined,
      }),
    );
    const candidates = [
      pluginTrack({ title: '晴天 (Live)', artist: '周杰伦', duration: 270000 }),
      pluginTrack({
        title: '晴天',
        artist: '其他歌手',
        duration: 180000,
        artworkUri: 'https://img.example.test/other.jpg',
      }),
    ];
    const match = pickBestLocalMatch(local, candidates);
    expect(match).not.toBeNull();
    expect(match?.artist).toBe('周杰伦');
    expect(match?.artworkUri).toBe('https://img.example.test/qingtian.jpg');

    const patch = buildEnrichmentPatch(local, match!, 'demo');
    expect(patch.artworkUri).toBe('https://img.example.test/qingtian.jpg');
    expect(patch.artist).toBe('周杰伦');
    expect(patch.album).toBe('叶惠美');

    const enriched = applyEnrichment(local, patch);
    expect(enriched.artist).toBe('周杰伦');
    expect(enriched.album).toBe('叶惠美');
    expect(enriched.artworkUri).toBe('https://img.example.test/qingtian.jpg');
    expect(enriched.title).toBe('晴天');
  });

  it('keeps existing local artwork and skips confident non-matches', () => {
    const local = normalizeLocalMetadata(
      localTrack({
        title: '晴天',
        artist: '周杰伦',
        artworkUri: 'content://media/external/audio/albumart/9',
      }),
    );
    const patch = buildEnrichmentPatch(local, pluginTrack(), 'demo');
    expect(patch.artworkUri).toBeUndefined();
    expect(applyEnrichment(local, patch).artworkUri).toBe(
      'content://media/external/audio/albumart/9',
    );
    expect(
      pickBestLocalMatch(local, [
        pluginTrack({ title: '完全不一样的歌', artist: '陌生人' }),
      ]),
    ).toBeNull();
  });

  it('matches UGC candidates whose artist field is the uploader name', () => {
    const local = normalizeLocalMetadata(
      localTrack({ title: '晴天', artist: '周杰伦', duration: 269000 }),
    );
    const candidates = [
      pluginTrack({
        id: 'plugin:yuune.bilibili:BV2',
        title: '晴天',
        artist: '翻唱达人',
        duration: 269000,
        raw: { rawTitle: '【翻唱】晴天', uploader: '翻唱达人' },
      }),
      pluginTrack({
        id: 'plugin:yuune.bilibili:BV1',
        title: '周杰伦 晴天',
        artist: '音乐搬运工',
        duration: 268000,
        raw: { rawTitle: '【4K】周杰伦《晴天》', uploader: '音乐搬运工' },
      }),
    ];
    const match = pickBestLocalMatch(local, candidates);
    expect(match?.id).toBe('plugin:yuune.bilibili:BV1');
  });

  it('builds search keywords and caches attempt state per plugin signature', () => {
    const local = normalizeLocalMetadata(
      localTrack({ title: '晴天', artist: '周杰伦', artworkUri: '' }),
    );
    expect(buildSearchKeywords(local)).toEqual(['晴天 周杰伦', '晴天']);
    const pending = localTrack({
      title: '晴天',
      artist: '周杰伦',
      album: '叶惠美',
      artworkUri: undefined,
    });
    const attempted: LocalEnrichment = {
      attemptedPlugins: 'demo',
      attemptedAt: 1000,
    };
    expect(shouldAttemptEnrichment(pending, attempted, 'demo', 2000)).toBe(
      false,
    );
    expect(
      shouldAttemptEnrichment(pending, attempted, 'demo,other', 2000),
    ).toBe(true);
    expect(
      shouldAttemptEnrichment(
        pending,
        attempted,
        'demo',
        1000 + 8 * 24 * 60 * 60 * 1000,
      ),
    ).toBe(true);
    const complete = localTrack({
      title: '晴天',
      artist: '周杰伦',
      album: '叶惠美',
      artworkUri: 'content://cover',
    });
    expect(shouldAttemptEnrichment(complete, undefined, 'demo')).toBe(false);
  });

  it('sanitizes persisted enrichment cache entries', () => {
    const sanitized = sanitizeEnrichmentCache({
      'local:1': {
        artworkUri: 'https://img.example.test/1.jpg',
        artist: '周杰伦',
        attemptedAt: 123,
        unknownField: true,
      },
      'local:2': 'bad',
      'local:3': null,
    });
    expect(sanitized['local:1']).toEqual({
      artworkUri: 'https://img.example.test/1.jpg',
      artist: '周杰伦',
      attemptedAt: 123,
    } as LocalEnrichment);
    expect(Object.keys(sanitized)).toEqual(['local:1']);
  });
});
