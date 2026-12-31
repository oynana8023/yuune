import {
  pickSourceCandidates,
  searchEverything,
  type PluginSearchProvider,
} from '../src/core/search/searchAll';
import type { Track } from '../src/core/types';

function track(id: string, title: string, artist: string): Track {
  return {
    id,
    source: 'plugin',
    title,
    artist,
    album: '',
    duration: 0,
    uri: '',
  };
}

describe('searchEverything', () => {
  it('aggregates local and plugin results with per-plugin errors', async () => {
    const localTrack: Track = {
      id: 'local:1',
      source: 'local',
      title: '晴天',
      artist: '周杰伦',
      album: '叶惠美',
      duration: 269000,
      uri: 'content://media/1',
    };
    const providers: PluginSearchProvider[] = [
      {
        pluginId: 'good',
        pluginName: 'Good',
        search: async () => [track('plugin:good:1', '晴天', '周杰伦')],
      },
      {
        pluginId: 'bad',
        pluginName: 'Bad',
        search: async () => {
          throw new Error('接口请求失败');
        },
      },
    ];

    const result = await searchEverything(' 晴天 ', { searchLocal: () => [localTrack] }, providers);
    expect(result.local).toHaveLength(1);
    expect(result.pluginGroups).toHaveLength(2);
    expect(result.pluginGroups[0].tracks).toHaveLength(1);
    expect(result.pluginGroups[1].error).toBe('接口请求失败');
  });

  it('forwards page number to plugin providers', async () => {
    const search = jest.fn(async () => []);
    const result = await searchEverything(
      '晴天',
      null,
      [{ pluginId: 'p', pluginName: 'P', search }],
      2,
    );
    expect(result.pluginGroups).toHaveLength(1);
    expect(search).toHaveBeenCalledWith('晴天', 2);
  });

  it('returns empty result for blank keywords', async () => {
    const result = await searchEverything('   ', null, []);
    expect(result).toEqual({ local: [], pluginGroups: [] });
  });
});

describe('pickSourceCandidates', () => {
  const target = track('plugin:a:1', '晴天', '周杰伦');

  it('ranks exact title and artist matches first and keeps other versions selectable', () => {
    const groups = [
      {
        pluginId: 'b',
        pluginName: 'B',
        tracks: [
          track('plugin:b:1', '晴天 (Live)', '周杰伦'),
          track('plugin:b:2', '晴天', '周杰伦'),
        ],
      },
    ];
    const candidates = pickSourceCandidates(groups, target);
    expect(candidates[0].id).toBe('plugin:b:2');
    expect(candidates.map(item => item.id)).toContain('plugin:b:1');
  });

  it('keeps UGC candidates whose artist field is the uploader name', () => {
    const groups = [
      {
        pluginId: 'yuune.bilibili',
        pluginName: 'B站免费音源',
        tracks: [
          {
            ...track('plugin:yuune.bilibili:BV1', '周杰伦 晴天', '音乐搬运工'),
            duration: 269000,
            raw: { rawTitle: '【4K】周杰伦《晴天》', uploader: '音乐搬运工' },
          },
          track('plugin:yuune.bilibili:BV2', '两只老虎', '儿歌'),
        ],
      },
    ];
    const candidates = pickSourceCandidates(groups, target);
    expect(candidates.map(item => item.id)).toEqual([
      'plugin:yuune.bilibili:BV1',
    ]);
  });

  it('falls back to all tracks when nothing matches exactly', () => {
    const groups = [
      {
        pluginId: 'b',
        pluginName: 'B',
        tracks: [track('plugin:b:9', '完全不同的歌', '别人')],
      },
    ];
    expect(pickSourceCandidates(groups, target)).toHaveLength(1);
  });
});
