import {
  buildLyricKeywords,
  fetchLyricVersionLrc,
  findBestLyricVersion,
  scoreLyricVersion,
  searchLyricVersions,
  type LyricVersion,
} from '../src/core/lyrics/lyricPlatforms';

const LRC = '[00:01.00]海浪无声将夜幕深深淹没\n[00:05.00]漫过天空尽头的角落';

function jsonResponse(body: unknown) {
  return {
    ok: true,
    status: 200,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

function textResponse(body: string) {
  return {
    ok: true,
    status: 200,
    text: async () => body,
  } as unknown as Response;
}

const fetchMock = jest.fn();

beforeEach(() => {
  fetchMock.mockReset();
  Object.assign(globalThis, { fetch: fetchMock });
});

describe('正规平台歌词搜索', () => {
  it('从网易云 / 酷狗 / QQ 三个平台解析出版本列表', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('music.163.com/api/search')) {
        return jsonResponse({
          result: {
            songs: [
              {
                id: 516823132,
                name: '大鱼',
                artists: [{ name: '周深' }],
                album: { name: '深的深' },
                duration: 317597,
              },
            ],
          },
        });
      }
      if (url.includes('songsearch.kugou.com')) {
        return jsonResponse({
          data: {
            lists: [
              {
                FileHash: '986D88CA7E7B03AF0B0E34DAC790E1A6',
                SongName: '大鱼',
                SingerName: '双笙',
                AlbumName: '笙声不息',
                Duration: 319,
              },
            ],
          },
        });
      }
      if (url.includes('c.y.qq.com/soso')) {
        return jsonResponse({
          data: {
            song: {
              list: [
                {
                  songmid: '004OQ5Mt0EmEzv',
                  songname: '大鱼',
                  singer: [{ name: '周深' }],
                  albumname: '大鱼',
                  interval: 313,
                },
              ],
            },
          },
        });
      }
      throw new Error(`unexpected url: ${url}`);
    });

    const { versions, errors } = await searchLyricVersions('大鱼');
    expect(errors).toEqual({});
    expect(versions.map(item => item.platform)).toEqual(['netease', 'kugou', 'qq']);
    expect(versions[0]).toMatchObject({
      id: '516823132',
      title: '大鱼',
      artist: '周深',
      platformName: '网易云',
    });
    expect(versions[1]).toMatchObject({
      id: '986D88CA7E7B03AF0B0E34DAC790E1A6',
      artist: '双笙',
      platformName: '酷狗',
    });
    expect(versions[2]).toMatchObject({
      id: '004OQ5Mt0EmEzv',
      platformName: 'QQ',
    });
  });

  it('单个平台失败不影响其他平台结果', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('music.163.com')) {
        throw new Error('network down');
      }
      if (url.includes('songsearch.kugou.com')) {
        return jsonResponse({ data: { lists: [] } });
      }
      return jsonResponse({ data: { song: { list: [] } } });
    });
    const { versions, errors } = await searchLyricVersions('大鱼');
    expect(versions).toEqual([]);
    expect(errors.netease).toBe('搜索失败');
    expect(errors.kugou).toBeUndefined();
  });
});

describe('正规平台歌词获取与匹配', () => {
  it('分别解析三个平台的 LRC 文本', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('music.163.com/api/song/lyric')) {
        return jsonResponse({ lrc: { lyric: LRC } });
      }
      if (url.includes('m.kugou.com/app/i/krc.php')) {
        return textResponse(`\uFEFF[id:$00000000]\r\n${LRC}`);
      }
      return jsonResponse({ lyric: LRC });
    });
    for (const platform of ['netease', 'kugou', 'qq'] as const) {
      const version: LyricVersion = {
        key: `${platform}:1`,
        platform,
        platformName: platform,
        id: '1',
        title: '大鱼',
        artist: '周深',
        duration: 200000,
      };
      const lrc = await fetchLyricVersionLrc(version);
      expect(lrc).toContain('[00:01.00]海浪无声');
    }
  });

  it('按标题和歌手给候选版本打分', () => {
    const track = { title: '大鱼 (Cover 周深)', artist: '双笙 (陈元汐)' };
    const exact: LyricVersion = {
      key: 'kugou:a',
      platform: 'kugou',
      platformName: '酷狗',
      id: 'a',
      title: '大鱼',
      artist: '双笙 (陈元汐)',
    };
    const other: LyricVersion = {
      key: 'netease:b',
      platform: 'netease',
      platformName: '网易云',
      id: 'b',
      title: '大鱼',
      artist: '周深',
    };
    expect(scoreLyricVersion(track, exact)).toBeGreaterThan(
      scoreLyricVersion(track, other),
    );
  });

  it('自动匹配返回最佳可用歌词版本', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('/api/search/') || url.includes('song_search_v2') || url.includes('client_search_cp')) {
        if (url.includes('songsearch.kugou.com')) {
          return jsonResponse({
            data: {
              lists: [
                {
                  FileHash: 'MATCH',
                  SongName: '大鱼',
                  SingerName: '双笙',
                  Duration: 319,
                },
              ],
            },
          });
        }
        return jsonResponse({ result: { songs: [] }, data: { song: { list: [] }, lists: [] } });
      }
      return jsonResponse({ lyric: LRC });
    });
    const detail = await findBestLyricVersion({
      title: '大鱼',
      artist: '双笙',
    });
    expect(detail?.platform).toBe('kugou');
    expect(detail?.lrc).toContain('海浪无声');
  });

  it('生成「歌名 + 歌手」与「歌名」两级关键词', () => {
    expect(buildLyricKeywords({ title: '大鱼', artist: '双笙' })).toEqual([
      '大鱼 双笙',
      '大鱼',
    ]);
    expect(buildLyricKeywords({ title: '大鱼', artist: '未知歌手' })).toEqual([
      '大鱼',
    ]);
  });
});
