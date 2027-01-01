import {
  hasOnlineSourceFlow,
  isDownloadableTrack,
} from '../src/core/download/eligibility';
import type { Track } from '../src/core/types';

declare const require: (name: string) => any;
const { readFileSync } = require('fs');
const read = (path: string) => readFileSync(path, 'utf-8') as string;

function makeTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: 't1',
    source: 'plugin',
    title: '阳光下的',
    artist: '王铮亮',
    album: '专辑',
    duration: 240000,
    uri: 'https://cdn.example.com/a.mp3',
    ...overrides,
  };
}

describe('下载资格判定', () => {
  it('本地音乐即使 uri 指向 content:// 也不可下载', () => {
    const local = makeTrack({
      source: 'local',
      uri: 'content://media/external/audio/media/12',
    });
    expect(isDownloadableTrack(local)).toBe(false);
    expect(hasOnlineSourceFlow(local)).toBe(false);
  });

  it('在线音源可下载，pending 与本地文件 uri 不可下载', () => {
    expect(isDownloadableTrack(makeTrack())).toBe(true);
    expect(
      isDownloadableTrack(makeTrack({ source: 'local', uri: 'file:///sdcard/a.mp3' })),
    ).toBe(false);
    expect(isDownloadableTrack(makeTrack({ source: 'pending', uri: '' }))).toBe(false);
    expect(
      isDownloadableTrack(makeTrack({ uri: 'content://media/external/audio/media/1' })),
    ).toBe(false);
    expect(isDownloadableTrack(null)).toBe(false);
  });

  it('在线音源与待匹配曲目保留换源流程，本地音乐不进入', () => {
    expect(hasOnlineSourceFlow(makeTrack())).toBe(true);
    expect(hasOnlineSourceFlow(makeTrack({ source: 'pending', uri: '' }))).toBe(true);
    expect(hasOnlineSourceFlow(makeTrack({ source: 'local' }))).toBe(false);
  });
});

describe('本地音乐无下载入口界面契约', () => {
  it('曲目菜单按资格显示下载与换源，本地音乐直达主菜单', () => {
    const menu = read('src/features/track/TrackMenuProvider.tsx');
    expect(menu).toContain('isDownloadableTrack(targetTrack)');
    expect(menu).toContain('hasOnlineSourceFlow(targetTrack)');
    expect(menu).toContain('hasOnlineSourceFlow(track) ? options?.submenu ?? \'main\' : \'main\'');
  });

  it('播放页与舞台顶栏只有在线曲目才显示下载与换源', () => {
    const player = read('src/features/player/PlayerScreen.tsx');
    expect(player).toContain('onDownload: isDownloadableTrack(currentTrack)');
    expect(player).toContain('hasOnlineSourceFlow(currentTrack)');
    const stage = read('src/features/player/PlayerStageThemes.tsx');
    expect(stage).toContain('{props.onDownload ? (');
  });

  it('下载弹窗与下载服务双重拦截本地音乐', () => {
    const sheet = read('src/features/download/DownloadSheet.tsx');
    expect(sheet).toContain('!isDownloadableTrack(track)');
    const provider = read('src/core/download/DownloadProvider.tsx');
    expect(provider).toContain('本地音乐已在手机中，无需下载');
  });
});
