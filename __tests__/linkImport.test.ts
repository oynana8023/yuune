import {
  expandShareLink,
  extractUrl,
  kugouH5Sign,
  matchSharedSong,
  normalizeForMatch,
  parseShareUrl,
  resolveShareLink,
  durationSimilarity,
} from '../src/core/import/linkImport';
import { md5 } from '../src/core/import/md5';
import {
  applyPendingResolution,
  matchPendingTrack,
  cleanTitleForSearch,
  pendingKeywordVariants,
  pendingErrorCode,
  pendingResolveError,
} from '../src/core/import/pendingMatch';
import type { Track } from '../src/core/types';
import type { SharedSong } from '../src/core/import/linkImport';

describe('MD5 基准', () => {
  it('标准测试向量', () => {
    expect(md5('')).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(md5('abc')).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(md5('予音')).toBe(md5('予音'));
  });
});

describe('酷狗 H5 签名', () => {
  it('与分享页真实签名器输出对拍（浏览器抓包值）', () => {
    // 来自无头浏览器里运行酷狗官方 @kg_request chunk 的真实输出
    const signature = kugouH5Sign(
      {
        appid: 1058,
        specialid: '9003543',
        global_specialid: 'collection_3_1635558674_34_0',
        sign: 'h5',
      },
      1798716631558,
      'TESTMIDTESTMIDTESTMIDTESTMID12',
    );
    expect(signature).toBe('c50bc8e351debec8623137d5d5eaa8ed');
  });
});

describe('链接提取与解析', () => {
  it('从分享文本里提取链接', () => {
    expect(
      extractUrl('很好听https://t1.kugou.com/7HxEVb3G8V2快来听'),
    ).toBe('https://t1.kugou.com/7HxEVb3G8V2');
    expect(extractUrl('没有链接的文本')).toBeNull();
  });

  it('从展开后的地址解析歌单参数', () => {
    const share = parseShareUrl(
      'https://activity.kugou.com/share/v-x/index.html?specialid=9003543&global_specialid=collection_3_1635558674_34_0&cType=1',
    );
    expect(share?.specialId).toBe('9003543');
    expect(share?.globalCollectionId).toBe('collection_3_1635558674_34_0');
    expect(parseShareUrl('https://example.com/x')).toBeNull();
  });

  it('解析歌单链接：meta + 分页歌曲列表，返回标准化歌曲', async () => {
    const calls: string[] = [];
    const fetchImpl = jest.fn(
      async (url: string, _init?: { headers?: Record<string, string> }) => {
        calls.push(url);
        if (url.startsWith('https://t1.kugou.com/')) {
          return {
            ok: true,
            status: 200,
            text: async () => '',
            url: 'https://activity.kugou.com/share/v-x/index.html?specialid=9003543&global_specialid=collection_3_1635558674_34_0&cType=1',
          } as never;
        }
        const u = new URL(url);
        if (u.pathname.endsWith('/v5/special/info_v2')) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              status: 1,
              data: {
                specialname: '童年动画歌单',
                nickname: '好友甲',
                imgurl: 'http://img/cover.jpg',
              },
            }),
        } as never;
      }
        if (u.pathname.endsWith('/v2/get_other_list_file')) {
          const page = u.searchParams.get('page');
          const list =
            page === '1'
              ? [
                  { name: '左手右手', singername: '杨沛宜', timelen: 161880, hash: 'H1' },
                  {
                    name: '周笔畅 - 大家一起喜羊羊 (普通话版)',
                    singerinfo: [{ name: '周笔畅' }],
                    timelen: 210808,
                    hash: 'H2',
                  },
                ]
              : [];
          return {
            ok: true,
            status: 200,
            text: async () => JSON.stringify({ status: 1, data: { info: list } }),
            url,
          } as never;
        }
        throw new Error('unexpected ' + url);
      },
    );
    const result = await resolveShareLink(
      'https://t1.kugou.com/xxx',
      fetchImpl,
      'TESTMIDTESTMIDTESTMIDTESTMID12',
    );
    expect(result.kind).toBe('playlist');
    if (result.kind === 'playlist') {
      expect(result.name).toBe('童年动画歌单');
      expect(result.creator).toBe('好友甲');
      expect(result.songs).toHaveLength(2);
      expect(result.songs[0].title).toBe('左手右手');
      expect(result.songs[0].artist).toBe('杨沛宜');
      expect(result.songs[0].durationMs).toBe(161880);
      // 列表接口的 name 是「歌手 - 歌名」，拆成歌名 / 歌手两栏，歌手取 singerinfo
      expect(result.songs[1].title).toBe('大家一起喜羊羊 (普通话版)');
      expect(result.songs[1].artist).toBe('周笔畅');
      expect(result.songs[1].durationMs).toBe(210808);
    }
    // 第 0 次是短链展开；数据接口请求带 signature 与 mid 头
    expect(calls.length).toBeGreaterThanOrEqual(3);
    expect(calls[1]).toContain('signature=');
    // 签名用的公共参数必须随 query 一起发给服务端，缺 clientver 会被拒
    expect(calls[1]).toContain('clientver=20000');
    expect(calls[1]).toContain('srcappid=2919');
    expect(calls[1]).toContain('clienttime=');
    expect((fetchImpl.mock.calls[1]?.[1] as { headers?: { mid?: string } })?.headers?.mid).toBe(
      'TESTMIDTESTMIDTESTMIDTESTMID12',
    );
  });

  it('非酷狗链接给出明确文案而不是静默失败', async () => {
    const fetchImpl = jest.fn(async (url: string) => ({
      ok: true,
      status: 200,
      text: async () => '',
       
      url,
    }));
    const result = await resolveShareLink('https://example.com/abc', fetchImpl as never);
    expect(result.kind).toBe('unsupported');
  });
});

describe('音源匹配评分', () => {
  const shared: SharedSong = {
    title: '晴天',
    artist: '周杰伦',
    durationMs: 269000,
  };

  it('归一化会去掉括号附注与 Live / feat', () => {
    expect(normalizeForMatch('晴天 (Live)')).toBe('晴天');
    expect(normalizeForMatch('晴天 feat. someone')).toContain('晴天');
  });

  it('同曲正确版本得高分并自动通过', () => {
    const result = matchSharedSong(shared, [
      { title: '晴天', artist: '周杰伦', durationMs: 269500 },
      { title: '晴天 (摇滚版)', artist: '别的乐队', durationMs: 269000 },
    ]);
    expect(result.status).toBe('auto');
    expect(result.best?.title).toBe('晴天');
  });

  it('时长差异大时直接排除（红线规则，不再进入人工确认）', () => {
    const result = matchSharedSong(shared, [
      { title: '晴天', artist: '周杰伦', durationMs: 180000 },
    ]);
    expect(result.status).toBe('none');
    expect(result.best).toBeNull();
  });

  it('歌手对不上（翻唱 / 搬运）时仍可选标题时长一致的版本，但排名低于原唱', () => {
    const cover = { title: '晴天', artist: '某某翻唱', durationMs: 269000 };
    const original = { title: '晴天', artist: '周杰伦', durationMs: 269000 };
    const result = matchSharedSong(shared, [cover, original]);
    expect(result.best?.artist).toBe('周杰伦');
    const coverOnly = matchSharedSong(shared, [cover]);
    expect(coverOnly.best?.artist).toBe('某某翻唱');
    expect(coverOnly.score).toBeLessThan(result.ranked[0].score);
  });

  it('B站式候选：artist 是 UP 主名，真实歌手写在标题/标签里也能认出并优先', () => {
    const result = matchSharedSong(shared, [
      {
        title: '晴天',
        artist: '翻唱达人',
        durationMs: 269000,
        extra: '晴天 翻唱达人 翻唱',
      },
      {
        title: '周杰伦 晴天',
        artist: '音乐搬运工',
        durationMs: 269000,
        extra: '【4K修复】周杰伦《晴天》 音乐搬运工 周杰伦,晴天,无损',
      },
    ]);
    expect(result.best?.artist).toBe('音乐搬运工');
    expect(result.ranked[0].artistSim).toBe(1);
    // 标题写着「周杰伦 晴天」不该被二元组相似度压到 0.5 以下
    expect(result.ranked[0].titleSim).toBeGreaterThan(0.82);
  });

  it('时长误差 2 秒内记满分，2~5 秒递减，超过 5 秒记 0', () => {
    expect(durationSimilarity(200000, 201000)).toBe(1);
    expect(durationSimilarity(200000, 202000)).toBe(1);
    expect(durationSimilarity(200000, 205000)).toBeCloseTo(0.4, 5);
    expect(durationSimilarity(200000, 206000)).toBe(0);
    expect(durationSimilarity(200000, 210000)).toBe(0);
    expect(durationSimilarity(200000, 260000)).toBe(0);
  });

  it('无候选返回 none', () => {
    expect(matchSharedSong(shared, []).status).toBe('none');
  });
});

describe('网易云音乐分享链接', () => {
  it('解析歌单/单曲链接参数与类型提示', () => {
    const pl = parseShareUrl(
      'https://y.music.163.com/m/playlist?id=3778678&userid=1',
    );
    expect(pl?.platform).toBe('netease');
    expect(pl?.neteaseId).toBe('3778678');
    expect(pl?.neteaseKindHint).toBe('playlist');

    const song = parseShareUrl('https://music.163.com/#/song?id=2163210456');
    expect(song?.platform).toBe('netease');
    expect(song?.neteaseId).toBe('2163210456');
    expect(song?.neteaseKindHint).toBe('song');
  });

  it('解析歌单：详情 n=100 + trackIds 批量补拉，返回标准化歌曲', async () => {
    const calls: string[] = [];
    const fetchImpl = jest.fn(async (url: string) => {
      calls.push(url);
      if (url.startsWith('https://t1.kugou.com/') || url.includes('163cn.tv')) {
        return {
          ok: true,
          status: 200,
          text: async () => '',
          url: 'https://y.music.163.com/m/playlist?id=3778678',
        } as never;
      }
      if (url.includes('/api/v3/playlist/detail')) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              code: 200,
              playlist: {
                name: '热歌榜',
                creator: { nickname: '网易云音乐' },
                coverImgUrl: 'http://img/cover.jpg',
                tracks: [
                  {
                    id: 111,
                    name: '两 难',
                    dt: 170000,
                    artists: [{ name: '加木' }],
                    album: { picUrl: 'http://img/a.jpg' },
                  },
                ],
                trackIds: [{ id: 111 }, { id: 222 }],
              },
            }),
        } as never;
      }
      if (url.includes('/api/song/detail')) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              code: 200,
              songs: [
                {
                  id: 222,
                  name: '因为你还喜欢',
                  duration: 188823,
                  artists: [{ name: '知晏' }],
                },
              ],
            }),
        } as never;
      }
      throw new Error('unexpected ' + url);
    });
    const result = await resolveShareLink(
      'https://163cn.tv/abc',
      fetchImpl as never,
    );
    expect(result.kind).toBe('playlist');
    if (result.kind === 'playlist') {
      expect(result.name).toBe('热歌榜');
      expect(result.creator).toBe('网易云音乐');
      expect(result.songs).toHaveLength(2);
      expect(result.songs[0]).toMatchObject({
        title: '两 难',
        artist: '加木',
        durationMs: 170000,
      });
      expect(result.songs[1]).toMatchObject({
        title: '因为你还喜欢',
        artist: '知晏',
        durationMs: 188823,
      });
    }
    expect(calls.some(u => u.includes('Referer') === false)).toBe(true);
  });

  it('解析单曲链接优先走 song/detail', async () => {
    const fetchImpl = jest.fn(async (url: string) => {
      if (url.includes('y.music.163.com')) {
        return {
          ok: true,
          status: 200,
          text: async () => '',
          url: 'https://music.163.com/#/song?id=2163210456',
        } as never;
      }
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            code: 200,
            songs: [{ name: '晴天', duration: 269000, artists: [{ name: '周杰伦' }] }],
          }),
      } as never;
    });
    const result = await resolveShareLink(
      'https://music.163.com/#/song?id=2163210456',
      fetchImpl as never,
    );
    expect(result.kind).toBe('single');
    if (result.kind === 'single') {
      expect(result.name).toBe('晴天');
      expect(result.songs[0].artist).toBe('周杰伦');
    }
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

describe('导入页体验：剪贴板填入与匹配进度', () => {
  const { readFileSync, existsSync } = require('fs');

  it('进入导入页自动读取剪贴板并静默填入分享链接', () => {
    const file = 'src/features/import/LinkImportScreen.tsx';
    expect(existsSync(file)).toBe(true);
    const screen = readFileSync(file, 'utf-8');
    expect(screen).toContain('getClipboardText');
    expect(screen).toContain('extractUrl');
    expect(screen).not.toContain('已从剪贴板识别到分享链接');
    expect(screen).not.toContain('把好友分享的');
  });

  it('导入入口归拢在「我的」页歌单区，搜索页不再放置入口', () => {
    const me = readFileSync('src/features/me/MeScreen.tsx', 'utf-8');
    expect(me).toContain("name: 'linkImport'");
    expect(me).toContain('从分享链接导入歌单');
    const search = readFileSync('src/features/search/SearchScreen.tsx', 'utf-8');
    expect(search).not.toContain("name: 'linkImport'");
    expect(search).not.toContain('一键导入');
  });

  it('导入即整批建歌单，不在导入阶段逐首匹配或让用户确认', () => {
    const screen = readFileSync('src/features/import/LinkImportScreen.tsx', 'utf-8');
    expect(screen).toContain('createPlaylistWithTracks');
    expect(screen).toContain("source: 'pending'");
    expect(screen).toContain("navigation.push({ name: 'playlist'");
    expect(screen).not.toContain("phase: 'matching'");
    expect(screen).not.toContain('searchPlugins');
    expect(screen).not.toContain('手动搜索');
    expect(screen).not.toContain('待确认');
  });

  it('播放时才按需匹配音源，并把结果回填到歌单', () => {
    const queue = readFileSync('src/core/player/queue.ts', 'utf-8');
    expect(queue).toContain("track.source === 'pending'");
    const plugins = readFileSync('src/core/plugins/PluginProvider.tsx', 'utf-8');
    expect(plugins).toContain('matchPendingTrack');
    expect(plugins).toContain('播放时按需匹配成功');
    const player = readFileSync('src/core/player/PlayerProvider.tsx', 'utf-8');
    expect(player).toContain('filterPlayableTracks');
    expect(player).not.toContain('playTrackInOriginApp');
    const library = readFileSync('src/core/library/LibraryProvider.tsx', 'utf-8');
    expect(library).toContain('createPlaylistWithTracks');
    expect(library).toContain('resolvePendingTrack');
  });

  it('原生侧提供读取剪贴板方法且原生不可用时安全回退', () => {
    const kt = readFileSync(
      'android/app/src/main/java/com/yuune/app/YuuneNativeModule.kt',
      'utf-8',
    );
    expect(kt).toContain('fun getClipboardText(promise: Promise)');
    const bridge = readFileSync('src/native/bridge.ts', 'utf-8');
    expect(bridge).toContain('getClipboardText(): Promise<string>');
    expect(bridge).toContain("return (await native.getClipboardText()) ?? '';");
  });
});

describe('QQ 音乐与酷我音乐分享链接', () => {
  it('解析 QQ 音乐新版 / 旧版 / hash 路由与酷我歌单、单曲链接', () => {
    expect(
      parseShareUrl('https://y.qq.com/n/ryqq/playlist/3777764830'),
    ).toMatchObject({
      platform: 'qq',
      qqPlaylistId: '3777764830',
      qqKindHint: 'playlist',
    });
    expect(
      parseShareUrl('https://y.qq.com/n/ryqq/songDetail/002SgWl92GK7T8'),
    ).toMatchObject({
      platform: 'qq',
      qqSongMid: '002SgWl92GK7T8',
      qqKindHint: 'song',
    });
    expect(parseShareUrl('https://y.qq.com/#type=playlist&id=3777764830')).toMatchObject({
      platform: 'qq',
      qqPlaylistId: '3777764830',
    });
    expect(
      parseShareUrl('https://y.qq.com/n/yqq/playsquare/3777764830.html'),
    ).toMatchObject({ platform: 'qq', qqPlaylistId: '3777764830' });
    expect(
      parseShareUrl('https://www.kuwo.cn/playlist_detail/2867496601'),
    ).toMatchObject({
      platform: 'kuwo',
      kuwoPlaylistId: '2867496601',
      kuwoKindHint: 'playlist',
    });
    expect(
      parseShareUrl('https://m.kuwo.cn/newh5app/playlist_detail/2867496601'),
    ).toMatchObject({ platform: 'kuwo', kuwoPlaylistId: '2867496601' });
    expect(
      parseShareUrl('https://www.kuwo.cn/song_detail/668801544'),
    ).toMatchObject({ platform: 'kuwo', kuwoSongId: '668801544', kuwoKindHint: 'song' });
    expect(
      parseShareUrl('https://www.kugou.com/yy/html/special.html?specialid=9003543'),
    ).toMatchObject({ platform: 'kugou', specialId: '9003543' });
  });

  it('解析 QQ 歌单：读取歌单元信息与 songlist（秒级时长换算毫秒）', async () => {
    const fetchImpl = jest.fn(async (url: string) => {
      if (url.includes('y.qq.com/n/ryqq/playlist/')) {
        return {
          ok: true,
          status: 200,
          text: async () => '',
          url,
        } as never;
      }
      expect(url).toContain('c.y.qq.com/v8/fcg-bin/fcg_v8_playlist_cp.fcg');
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            code: 0,
            data: {
              cdlist: [
                {
                  dissname: '我的歌单',
                  nickname: '阿予',
                  logo: 'http://img/qq.jpg',
                  total_song_num: 2,
                  songlist: [
                    {
                      songname: '再一次想你',
                      interval: 227,
                      singer: [{ name: '李克勤' }],
                      album: { name: '再一次想你' },
                    },
                    {
                      songname: '晴天',
                      interval: 269,
                      singer: [{ name: '周杰伦' }, { name: '合唱' }],
                    },
                  ],
                },
              ],
            },
          }),
      } as never;
    });
    const result = await resolveShareLink(
      'https://y.qq.com/n/ryqq/playlist/3777764830',
      fetchImpl as never,
    );
    expect(result.kind).toBe('playlist');
    if (result.kind === 'playlist') {
      expect(result.name).toBe('我的歌单');
      expect(result.creator).toBe('阿予');
      expect(result.cover).toBe('http://img/qq.jpg');
      expect(result.songs).toEqual([
        { title: '再一次想你', artist: '李克勤', durationMs: 227000, cover: undefined, platform: 'qq', originId: undefined, originalUri: undefined },
        { title: '晴天', artist: '周杰伦 / 合唱', durationMs: 269000, cover: undefined, platform: 'qq', originId: undefined, originalUri: undefined },
      ]);
    }
  });

  it('解析 QQ 单曲链接', async () => {
    const fetchImpl = jest.fn(async (url: string) => {
      if (url.includes('y.qq.com/n/ryqq/songDetail/')) {
        return {
          ok: true,
          status: 200,
          text: async () => '',
          url,
        } as never;
      }
      expect(url).toContain('fcg_play_single_song.fcg');
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            code: 0,
            data: [
              {
                title: '再一次想你',
                interval: 227,
                singer: [{ name: '李克勤' }],
              },
            ],
          }),
      } as never;
    });
    const result = await resolveShareLink(
      'https://y.qq.com/n/ryqq/songDetail/002SgWl92GK7T8',
      fetchImpl as never,
    );
    expect(result.kind).toBe('single');
    if (result.kind === 'single') {
      expect(result.name).toBe('再一次想你');
      expect(result.songs[0]).toMatchObject({ artist: '李克勤', durationMs: 227000 });
    }
  });

  it('解析酷我歌单：按页拉取、按 rid 去重并换算时长', async () => {
    const calls: string[] = [];
    const firstPage = Array.from({ length: 100 }, (_, i) => ({
      name: i === 99 ? '最伟大的作品' : `歌曲${i}`,
      artist: '周杰伦',
      duration: 200,
    }));
    firstPage[0] = {
      name: '最伟大的作品',
      artist: '周杰伦',
      duration: 244,
    };
    firstPage[99] = { ...firstPage[0] };
    const fetchImpl = jest.fn(async (url: string) => {
      calls.push(url);
      if (url.includes('kuwo.cn/playlist_detail/')) {
        return {
          ok: true,
          status: 200,
          text: async () => '',
          url,
        } as never;
      }
      const page = new URL(url).searchParams.get('pn');
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            code: 200,
            data: {
              name: '周杰伦精选',
              uname: '小予',
              img: 'http://img/kuwo.jpg',
              total: 101,
              musicList:
                page === '1'
                  ? firstPage
                  : [
                      {
                        name: '最伟大的作品',
                        artist: '周杰伦',
                        duration: 244,
                      },
                      {
                        name: '晴天',
                        artist: '周杰伦',
                        duration: 269,
                      },
                    ],
            },
          }),
      } as never;
    });
    const result = await resolveShareLink(
      'https://www.kuwo.cn/playlist_detail/2867496601',
      fetchImpl as never,
    );
    expect(calls.length).toBe(3);
    expect(result.kind).toBe('playlist');
    if (result.kind === 'playlist') {
      expect(result.name).toBe('周杰伦精选');
      expect(result.creator).toBe('小予');
      expect(result.cover).toBe('http://img/kuwo.jpg');
      expect(result.songs).toHaveLength(100);
      expect(result.songs.filter(s => s.title === '最伟大的作品')).toHaveLength(1);
      expect(result.songs.some(s => s.title === '晴天')).toBe(true);
      expect(result.songs[0].durationMs).toBe(244000);
    }
  });

  it('解析酷我单曲链接与不支持平台文案', async () => {
    const fetchImpl = jest.fn(async (url: string) => {
      if (url.includes('kuwo.cn/song_detail/')) {
        return {
          ok: true,
          status: 200,
          text: async () => '',
          url,
        } as never;
      }
      expect(url).toContain('/api/www/music/musicInfo?mid=668801544');
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            code: 200,
            data: { name: '慌啥子嘛', artist: '赵本山', duration: 189 },
          }),
      } as never;
    });
    const result = await resolveShareLink(
      'https://www.kuwo.cn/song_detail/668801544',
      fetchImpl as never,
    );
    expect(result.kind).toBe('single');
    if (result.kind === 'single') {
      expect(result.name).toBe('慌啥子嘛');
      expect(result.songs[0]).toMatchObject({ artist: '赵本山', durationMs: 189000 });
    }
    const plainFetch = jest.fn(async (url: string) => ({
      ok: true,
      status: 200,
      text: async () => '',
      url,
    }));
    const bad = await resolveShareLink('https://example.com/foo', plainFetch as never);
    expect(bad.kind).toBe('unsupported');
    if (bad.kind === 'unsupported') {
      expect(bad.reason).toContain('QQ 音乐');
      expect(bad.reason).toContain('酷我音乐');
    }
  });
});

describe('短链展开稳健性', () => {
  it('默认 fetch 保留重定向后的最终地址，短链才能解析到歌单参数', () => {
    const { readFileSync } = require('fs');
    const src = readFileSync('src/core/import/linkImport.ts', 'utf-8');
    expect(src).toContain('url: response.url || url');
  });

  it('拿不到 response.url 时从落地页 HTML 兜底提取特殊参数', async () => {
    const fetchImpl = jest.fn(async () => ({
      ok: true,
      status: 200,
      url: 'https://t1.kugou.com/7HxEVb3G8V2',
      text: async () =>
        '<script>location.href="https://activity.kugou.com/share/v-x/index.html?specialid=9003543&global_specialid=collection_3_1635558674_34_0"</script>',
    }));
    const expanded = await expandShareLink('https://t1.kugou.com/7HxEVb3G8V2', fetchImpl as never);
    expect(expanded).toContain('specialid=9003543');
    expect(expanded).toContain('global_specialid=collection_3_1635558674_34_0');
  });

  it('设置页默认不展开任何分组，由用户自行点开', () => {
    const { readFileSync } = require('fs');
    const screen = readFileSync('src/features/settings/SettingsScreen.tsx', 'utf-8');
    expect(screen).toContain("useState<string | null>(null)");
    expect(screen).not.toContain("useState<string | null>('appearance')");
  });
});


describe('播放时按需匹配', () => {
  const makeTrack = (
    title: string,
    artist: string,
    duration: number,
    raw?: Record<string, string>,
  ): Track => ({
    id: `t:${title}-${artist}`,
    source: 'plugin',
    title,
    artist,
    album: '',
    duration,
    uri: 'https://example.com/audio.m4a',
    pluginId: 'yuune',
    raw,
  });

  it('自动挑最佳候选，不需要用户确认', async () => {
    const chosen = await matchPendingTrack(
      { title: '晴天', artist: '周杰伦', durationMs: 269000 },
      async () => [
        {
          pluginId: 'yuune',
          pluginName: '予音',
          tracks: [
            makeTrack('晴天 (摇滚版)', '别的乐队', 269000),
            makeTrack('晴天', '周杰伦', 269000),
          ],
        },
      ],
    );
    expect(chosen?.title).toBe('晴天');
    expect(chosen?.artist).toBe('周杰伦');
  });

  it('歌名+歌手无结果时仅按歌名再搜', async () => {
    const keywords: string[] = [];
    const chosen = await matchPendingTrack(
      { title: '晴天', artist: '周杰伦', durationMs: 269000 },
      async keyword => {
        keywords.push(keyword);
        return keyword === '晴天'
          ? [{ pluginId: 'yuune', pluginName: '予音', tracks: [makeTrack('晴天', '周杰伦', 269000)] }]
          : [];
      },
    );
    expect(keywords).toEqual(['晴天 周杰伦', '晴天']);
    expect(chosen?.title).toBe('晴天');
  });

  it('无候选或分数过低返回 null，不播放无关曲目', async () => {
    expect(
      await matchPendingTrack({ title: '晴天', artist: '周杰伦' }, async () => []),
    ).toBeNull();
    expect(
      await matchPendingTrack(
        { title: '晴天', artist: '周杰伦', durationMs: 269000 },
        async () => [
          { pluginId: 'yuune', pluginName: '予音', tracks: [makeTrack('两只老虎', '儿歌', 60000)] },
        ],
      ),
    ).toBeNull();
  });

  it('B站候选的 artist 是 UP 主名时，靠标题 / 标签 / 简介里的歌手完成匹配', async () => {
    const chosen = await matchPendingTrack(
      { title: '晴天', artist: '周杰伦', durationMs: 269000 },
      async () => [
        {
          pluginId: 'yuune.bilibili',
          pluginName: 'B站免费音源',
          tracks: [
            makeTrack('晴天', '翻唱达人', 269000, {
              rawTitle: '【翻唱】晴天',
              uploader: '翻唱达人',
              tags: '翻唱,晴天',
            }),
            makeTrack('周杰伦 晴天', '音乐搬运工', 269000, {
              rawTitle: '【4K修复】周杰伦《晴天》',
              uploader: '音乐搬运工',
              tags: '周杰伦,晴天,无损',
            }),
          ],
        },
      ],
    );
    expect(chosen?.artist).toBe('音乐搬运工');
    expect(chosen?.raw?.uploader).toBe('音乐搬运工');
  });

  it('时长误差超过 15 秒的候选直接排除，宁可未找到也不播错版本', async () => {
    const chosen = await matchPendingTrack(
      { title: '晴天', artist: '周杰伦', durationMs: 269000 },
      async () => [
        {
          pluginId: 'yuune',
          pluginName: '予音',
          tracks: [makeTrack('晴天', '周杰伦', 200000)],
        },
      ],
    );
    expect(chosen).toBeNull();
  });

  it('多个候选时按 5 秒时长误差优先选同版本', async () => {
    const chosen = await matchPendingTrack(
      { title: '晴天', artist: '周杰伦', durationMs: 269000 },
      async () => [
        {
          pluginId: 'yuune',
          pluginName: '予音',
          tracks: [
            makeTrack('晴天', '周杰伦', 258000),
            makeTrack('晴天', '周杰伦', 270000),
          ],
        },
      ],
    );
    expect(chosen?.duration).toBe(270000);
  });

  it('首屏没有合格候选时翻第二页继续找', async () => {
    const pages: number[] = [];
    const chosen = await matchPendingTrack(
      { title: '晴天', artist: '周杰伦', durationMs: 269000 },
      async (_keyword: string, page = 1) => {
        pages.push(page);
        return [
          {
            pluginId: 'yuune',
            pluginName: '予音',
            tracks:
              page === 2
                ? [makeTrack('晴天', '周杰伦', 269000)]
                : [makeTrack('两只老虎', '儿歌', 60000)],
          },
        ];
      },
    );
    expect(pages).toEqual([1, 2]);
    expect(chosen?.duration).toBe(269000);
  });

  it('待匹配曲目在曲目菜单里由用户手动「重新匹配音源」，选定后回填歌单', () => {
    const { readFileSync } = require('fs');
    const menu = readFileSync('src/features/track/TrackMenuProvider.tsx', 'utf-8');
    expect(menu).toContain('重新匹配音源');
    expect(menu).toContain("targetTrack.source === 'pending'");
    expect(menu).toContain('resolvePendingTrack(track.id, chosen)');
  });

  it('导入曲目时长保留毫秒（与 Track.duration 全局单位一致），不在列表里显示 0:00', () => {
    const { readFileSync } = require('fs');
    const screen = readFileSync('src/features/import/LinkImportScreen.tsx', 'utf-8');
    // 导入时不能再把毫秒除以 1000 存成秒，否则列表按毫秒格式化会全是 0:00，
    // 播放匹配时时长又会再放大 1000 倍被 15 秒硬门槛全部排除
    expect(screen).toContain('Number.isFinite(song.durationMs)');
    expect(screen).toContain('Math.round(song.durationMs)');
    expect(screen).not.toContain('song.durationMs / 1000');
    const pending = readFileSync('src/core/import/pendingMatch.ts', 'utf-8');
    expect(pending).not.toContain('track.duration * 1000');
  });

  it('每次导入生成独立的待匹配 id，同一链接导入两次不会串歌单', () => {
    const { readFileSync } = require('fs');
    const screen = readFileSync('src/features/import/LinkImportScreen.tsx', 'utf-8');
    expect(screen).toContain('const batch = Date.now().toString(36)');
    expect(screen).toContain('id: `pending:${batch}:${index}`');
  });

  it('回填待匹配曲目时同时更新歌单与收藏夹', () => {
    const { readFileSync } = require('fs');
    const library = readFileSync(
      'src/core/library/LibraryProvider.tsx',
      'utf-8',
    );
    const start = library.indexOf('const resolvePendingTrack');
    const body = library.slice(start, start + 1200);
    expect(body).toContain('setPlaylists');
    expect(body).toContain('setFavorites');
  });

  it('自动匹配回填保留原待匹配 id 与导入时的歌名，歌单/队列/收藏三处对齐', () => {
    const { readFileSync } = require('fs');
    const plugins = readFileSync('src/core/plugins/PluginProvider.tsx', 'utf-8');
    expect(plugins).toContain('applyPendingResolution(track, enriched)');
    // 搜索命中的只是曲目信息（B站搜索结果没有播放地址），必须继续解析拿到直链再回填
    expect(plugins).toContain('const resolved = await resolvePluginTrack(matched)');
    const resolveStart = plugins.indexOf('const resolvePluginTrack');
    const resolveBody = plugins.slice(resolveStart, resolveStart + 2200);
    expect(resolveBody).toContain("track.source !== 'plugin'");
    expect(resolveBody).toContain('resolveYuuneTrack(installed, baseTrack)');
    const menu = readFileSync(
      'src/features/track/TrackMenuProvider.tsx',
      'utf-8',
    );
    expect(menu).toContain('applyPendingResolution(track, resolved)');
    const helper = readFileSync(
      'src/core/import/pendingMatch.ts',
      'utf-8',
    );
    const start = helper.indexOf('export function applyPendingResolution');
    const body = helper.slice(start, start + 900);
    expect(body).toContain('id: pending.id');
    expect(body).toContain('resolved: true');
    expect(body).toContain("originalUri: ''");
    expect(body).toContain('originPlatform: pending.originPlatform');
    expect(body).toContain('originId: pending.originId');
  });

  it('待匹配回填保留导入歌名/歌手，不被音源 UGC 标题覆盖', () => {
    const pending: Track = {
      id: 'pending:abc:0',
      source: 'pending',
      title: '晴天',
      artist: '周杰伦',
      album: '',
      duration: 269000,
      uri: '',
    };
    const resolved: Track = {
      id: 'bili:1',
      source: 'plugin',
      pluginId: 'yuune.bilibili',
      title: '【高音质】周杰伦《晴天》4K修复',
      artist: '音乐搬运工',
      album: '',
      duration: 269300,
      uri: 'https://cdn.example/audio.m4a',
    };
    const merged = applyPendingResolution(pending, resolved);
    expect(merged.id).toBe(pending.id);
    expect(merged.title).toBe('晴天');
    expect(merged.artist).toBe('周杰伦');
    expect(merged.uri).toBe(resolved.uri);
    expect(merged.source).toBe('plugin');
    expect(merged.resolved).toBe(true);
    expect(merged.originalUri).toBe('');
  });

  it('待匹配失败按错误码区分：没找到 / 没有音源 / 搜索失败', () => {
    const notFound = pendingResolveError('PENDING_NOT_FOUND', '未找到可播放音源');
    expect(pendingErrorCode(notFound)).toBe('PENDING_NOT_FOUND');
    expect(pendingErrorCode(new Error('未找到可播放音源'))).toBeUndefined();
    expect(pendingErrorCode(null)).toBeUndefined();
  });

  it('未匹配曲目从播放队列过滤并自动跳过，不在播放时搜索或跳第三方', () => {
    const { readFileSync } = require('fs');
    const queue = readFileSync('src/core/player/queue.ts', 'utf-8');
    expect(queue).toContain('export function filterPlayableTracks');
    expect(queue).toContain("track.source !== 'pending'");
    const player = readFileSync(
      'src/core/player/PlayerProvider.tsx',
      'utf-8',
    );
    expect(player).toContain('filterPlayableTracks(tracks)');
    expect(player).not.toContain('playTrackInOriginApp(startTrackForLog)');
    expect(player).not.toContain("startTrackForLog?.source === 'pending'");
  });

  it('搜索异常时安全返回 null', async () => {
    expect(
      await matchPendingTrack(
        { title: '晴天', artist: '周杰伦' },
        async () => {
          throw new Error('network');
        },
      ),
    ).toBeNull();
  });

  it('未匹配曲目整行灰显并带「未匹配 / 无音源」徽标，解析期间播放键显示加载态', () => {
    const { readFileSync } = require('fs');
    const row = readFileSync('src/design/components/TrackRow.tsx', 'utf-8');
    expect(row).toContain("track.source === 'pending'");
    expect(row).toContain("'无音源'");
    expect(row).toContain("'未匹配'");
    expect(row).toContain('accessibilityState={{ disabled: pending }}');
    expect(row).toContain("track.matchFailedAt");
    const stage = readFileSync(
      'src/features/player/PlayerStageThemes.tsx',
      'utf-8',
    );
    expect(stage).toContain("props.status === 'loading'");
    expect(stage).toContain("loading ? '正在加载'");
    const mini = readFileSync('src/features/player/MiniPlayer.tsx', 'utf-8');
    expect(mini).toContain("status === 'loading'");
    expect(mini).toContain("loading ? '正在加载'");
  });

  it('匹配失败流程按错误码判断，不再比对中文文案', () => {
    const { readFileSync } = require('fs');
    const library = readFileSync(
      'src/core/library/LibraryProvider.tsx',
      'utf-8',
    );
    expect(library).toContain("pendingErrorCode(error) === 'PENDING_SEARCH_FAILED'");
    const player = readFileSync(
      'src/core/player/PlayerProvider.tsx',
      'utf-8',
    );
    expect(player).not.toContain("message === '未找到可播放音源'");
    const plugins = readFileSync(
      'src/core/plugins/PluginProvider.tsx',
      'utf-8',
    );
    expect(plugins).toContain("'PENDING_NO_SOURCE'");
    // 待匹配分支不能再用 matched.uri 判定成功：搜索结果本身不带播放地址
    expect(plugins).not.toContain('if (!matched || !matched.uri)');
    expect(plugins).toContain("'PENDING_SEARCH_FAILED'");
  });

  it('搜索关键词降级：歌名+歌手 → 只搜歌名 → 清理版本词后的歌名，换词重搜直到命中', async () => {
    const keywords: string[] = [];
    const chosen = await matchPendingTrack(
      { title: '晴天 (Live)', artist: '周杰伦', durationMs: 269000 },
      async keyword => {
        keywords.push(keyword);
        // 音源里只有不带版本词的录音室版本：前两轮都搜不到
        return keyword === '晴天'
          ? [{ pluginId: 'yuune', pluginName: '予音', tracks: [makeTrack('晴天', '周杰伦', 269000)] }]
          : [];
      },
    );
    expect(keywords).toEqual(['晴天 (Live) 周杰伦', '晴天 (Live)', '晴天']);
    expect(chosen?.title).toBe('晴天');
  });

  it('清理版本词只删修饰、不伤正文', () => {
    expect(cleanTitleForSearch('晴天 (Live)')).toBe('晴天');
    expect(cleanTitleForSearch('【无损】告白气球 DJ版')).toBe('告白气球');
    expect(cleanTitleForSearch('稻香')).toBe('稻香');
    expect(cleanTitleForSearch('七里香-Remix')).toBe('七里香');
    // 歌名本身含版本词但不在结尾时不误删
    expect(cleanTitleForSearch('现场版的人')).toBe('现场版的人');
  });

  it('韩文歌场景：歌手为原文写法时降级只搜歌名，靠时长锁定同一首', async () => {
    const keywords: string[] = [];
    const chosen = await matchPendingTrack(
      { title: '어떻게 이별까지 사랑하리', artist: 'AKMU（乐童音乐家）', durationMs: 241000 },
      async keyword => {
        keywords.push(keyword);
        return keyword.includes('어떻게')
          ? [
              {
                pluginId: 'yuune.bilibili',
                pluginName: 'B站免费音源',
                tracks: [
                  {
                    ...makeTrack('어떻게 이별까지 사랑하리', '搬运UP主', 242000),
                    // 歌手证据来自视频简介（非标题、非关键词），关键词降级与证据票互不替代
                    raw: { description: 'AKMU（乐童音乐家）2019 单曲 · 韩文原版' },
                  },
                ],
              },
            ]
          : [];
      },
    );
    expect(keywords[0]).toBe('어떻게 이별까지 사랑하리 AKMU（乐童音乐家）');
    expect(chosen?.duration).toBe(242000);

    // 没有歌手证据时不靠时长硬凑（v0.87 起降级 review，不自动播放）
    const noEvidence = await matchPendingTrack(
      { title: '어떻게 이별까지 사랑하리', artist: 'AKMU（乐童音乐家）', durationMs: 241000 },
      async keyword =>
        keyword.includes('어떻게')
          ? [{ pluginId: 'yuune.bilibili', pluginName: 'B站免费音源', tracks: [makeTrack('어떻게 이별까지 사랑하리', '搬运UP主', 242000)] }]
          : [],
    );
    expect(noEvidence).toBeNull();
  });

  it('批量匹配失败后标记无源，列表灰显；成功回填后恢复音源曲目', () => {
    const { readFileSync } = require('fs');
    const library = readFileSync('src/core/library/LibraryProvider.tsx', 'utf-8');
    expect(library).toContain('markPendingFailed(track.id)');
    expect(library).toContain('matchFailedAt: Date.now()');
    expect(library).toContain('resolvePendingTrack(track.id, resolved)');
  });

  it('导入时保存原平台来源，应用内无源时可一键唤起原平台播放', () => {
    const { readFileSync } = require('fs');
    const importer = readFileSync('src/core/import/linkImport.ts', 'utf-8');
    expect(importer).toContain('https://www.kugou.com/song/#hash=');
    expect(importer).toContain('https://music.163.com/#/song?id=');
    expect(importer).toContain('https://y.qq.com/n/ryqq/songDetail/');
    expect(importer).toContain('https://www.kuwo.cn/play_detail/');
    const screen = readFileSync('src/features/import/LinkImportScreen.tsx', 'utf-8');
    expect(screen).toContain('originPlatform: song.platform');
    expect(screen).toContain('originId: song.originId');
    expect(screen).toContain('originalUri: song.originalUri');
    const menu = readFileSync('src/features/track/TrackMenuProvider.tsx', 'utf-8');
    expect(menu).toContain('用浏览器打开原页面');
    expect(menu).toContain('openExternalUrl(');
    expect(menu).toContain('playTrackInOriginApp(targetTrack)');
  });

  it('手动重新匹配可改搜索关键词，默认预填歌名+歌手', () => {
    const { readFileSync } = require('fs');
    const menu = readFileSync('src/features/track/TrackMenuProvider.tsx', 'utf-8');
    expect(menu).toContain('setSearchKeyword');
    expect(menu).toContain('searchKeyword.trim() || undefined');
    expect(menu).toContain('loadCandidates(targetTrack, searchKeyword.trim())');
    const plugins = readFileSync('src/core/plugins/PluginProvider.tsx', 'utf-8');
    expect(plugins).toContain('findSourceCandidates: (');
    expect(plugins).toContain('keyword?: string,');
    expect(plugins).toContain('page?: number,');
  });

  it('关键词变体去重：歌名无版本词时只有两轮搜索', () => {
    expect(pendingKeywordVariants({ title: '晴天', artist: '周杰伦' })).toEqual([
      '晴天 周杰伦',
      '晴天',
    ]);
    expect(pendingKeywordVariants({ title: '', artist: '周杰伦' })).toEqual([]);
  });

});
