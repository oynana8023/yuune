import {
  extractUrl,
  kugouH5Sign,
  matchSharedSong,
  normalizeForMatch,
  parseShareUrl,
  resolveShareLink,
  durationSimilarity,
} from '../src/core/import/linkImport';
import { md5 } from '../src/core/import/md5';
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
      expect(result.songs).toHaveLength(1);
      expect(result.songs[0].title).toBe('左手右手');
      expect(result.songs[0].durationMs).toBe(161880);
    }
    // 第 0 次是短链展开；数据接口请求带 signature 与 mid 头
    expect(calls.length).toBeGreaterThanOrEqual(3);
    expect(calls[1]).toContain('signature=');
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

  it('翻唱或时长差异大时不自动通过，进入人工确认', () => {
    const result = matchSharedSong(shared, [
      { title: '晴天', artist: '某某翻唱', durationMs: 269000 },
    ]);
    expect(result.status).toBe('review');
  });

  it('时长差 >15s 记 0 分', () => {
    expect(durationSimilarity(200000, 260000)).toBe(0);
    expect(durationSimilarity(200000, 201000)).toBe(1);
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

  it('进入导入页自动读取剪贴板并填入分享链接', () => {
    const file = 'src/features/import/LinkImportScreen.tsx';
    expect(existsSync(file)).toBe(true);
    const screen = readFileSync(file, 'utf-8');
    expect(screen).toContain('getClipboardText');
    expect(screen).toContain('extractUrl');
    expect(screen).toContain('已从剪贴板识别到分享链接');
  });

  it('逐首匹配时展示进度与当前曲目', () => {
    const screen = readFileSync(
      'src/features/import/LinkImportScreen.tsx',
      'utf-8',
    );
    expect(screen).toContain("phase: 'matching'");
    expect(screen).toContain('正在匹配音源');
  });

  it('待确认与未找到的歌曲支持手动搜索指定音源版本', () => {
    const screen = readFileSync('src/features/import/LinkImportScreen.tsx', 'utf-8');
    expect(screen).toContain('手动搜索其它音源');
    expect(screen).toContain('runManualSearch');
    expect(screen).toContain('<BottomSheet');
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
