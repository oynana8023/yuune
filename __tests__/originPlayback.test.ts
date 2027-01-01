import { applyPendingResolution } from '../src/core/import/pendingMatch';
import {
  ORIGIN_PLATFORMS,
  buildOriginLaunch,
  inferOriginFromUrl,
  originPlayLabel,
} from '../src/core/import/originPlayback';
import type { Track } from '../src/core/types';

function pendingTrack(patch: Partial<Track> = {}): Track {
  return {
    id: 'pending:test:0',
    source: 'pending',
    title: '어떻게 이별까지 사랑하리',
    artist: 'AKMU',
    album: '',
    duration: 241000,
    uri: '',
    ...patch,
  };
}

describe('原平台兜底播放', () => {
  it('四个平台都有官方包名、商店地址与原曲网页', () => {
    expect(ORIGIN_PLATFORMS.kugou.packageName).toBe('com.kugou.android');
    expect(ORIGIN_PLATFORMS.qq.packageName).toBe('com.tencent.qqmusic');
    expect(ORIGIN_PLATFORMS.netease.packageName).toBe('com.netease.cloudmusic');
    expect(ORIGIN_PLATFORMS.kuwo.packageName).toBe('cn.kuwo.player');
    for (const meta of Object.values(ORIGIN_PLATFORMS)) {
      expect(meta.marketUri).toContain('https://sj.qq.com/appdetail/');
      expect(meta.label).toBeTruthy();
    }
  });

  it('酷狗导入的曲目定向到酷狗 App 与原曲 hash 页', () => {
    const launch = buildOriginLaunch(
      pendingTrack({
        originPlatform: 'kugou',
        originId: 'ABCDEF1234567890',
        originalUri: 'https://www.kugou.com/song/#hash=ABCDEF1234567890',
      }),
    );
    expect(launch?.packageName).toBe('com.kugou.android');
    expect(launch?.webUrl).toBe('https://www.kugou.com/song/#hash=ABCDEF1234567890');
    expect(launch?.deepLink).toBeUndefined();
    expect(originPlayLabel(pendingTrack({ originPlatform: 'kugou', originId: 'ABCDEF1234567890' })))
      .toBe('用酷狗音乐播放');
  });

  it('QQ 音乐生成直达播放 scheme 与原曲页', () => {
    const launch = buildOriginLaunch(
      pendingTrack({ originPlatform: 'qq', originId: '003fL59K1dvf95' }),
    );
    expect(launch?.packageName).toBe('com.tencent.qqmusic');
    expect(launch?.webUrl).toBe('https://y.qq.com/n/ryqq/songDetail/003fL59K1dvf95');
    expect(launch?.deepLink).toContain('qqmusic://qq.com/media/playSonglist?p=');
    const payload = JSON.parse(
      decodeURIComponent(launch?.deepLink?.split('?p=')[1] ?? '{}'),
    );
    expect(payload.song[0].songmid).toBe('003fL59K1dvf95');
    expect(payload.action).toBe('play');
  });

  it('网易云生成 orpheus 自动播放 scheme，酷我去掉 MUSIC_ 前缀', () => {
    const netease = buildOriginLaunch(
      pendingTrack({ originPlatform: 'netease', originId: '1359356908' }),
    );
    expect(netease?.packageName).toBe('com.netease.cloudmusic');
    expect(netease?.deepLink).toBe('orpheus://song/1359356908/?autoplay=1');
    expect(netease?.webUrl).toBe('https://music.163.com/#/song?id=1359356908');

    const kuwo = buildOriginLaunch(
      pendingTrack({ originPlatform: 'kuwo', originId: 'MUSIC_77810434' }),
    );
    expect(kuwo?.packageName).toBe('cn.kuwo.player');
    expect(kuwo?.webUrl).toBe('https://www.kuwo.cn/play_detail/77810434');
  });

  it('旧版歌单只保存 originalUri 时也能反推来源平台', () => {
    expect(inferOriginFromUrl('https://www.kugou.com/song/#hash=ABC123')).toEqual({
      platform: 'kugou',
      id: 'ABC123',
    });
    expect(inferOriginFromUrl('https://y.qq.com/n/ryqq/songDetail/003fL59K1dvf95')).toEqual({
      platform: 'qq',
      id: '003fL59K1dvf95',
    });
    expect(inferOriginFromUrl('https://music.163.com/#/song?id=1359356908')).toEqual({
      platform: 'netease',
      id: '1359356908',
    });
    expect(inferOriginFromUrl('https://www.kuwo.cn/play_detail/77810434')).toEqual({
      platform: 'kuwo',
      id: '77810434',
    });
    expect(inferOriginFromUrl('https://example.com/foo')).toBeNull();
    // 非 pending 曲目不从 originalUri 反推，避免误把插件解析前地址当原平台页面
    expect(
      buildOriginLaunch({
        ...pendingTrack({ source: 'plugin', originalUri: 'https://www.kugou.com/song/#hash=ABC123' }),
      }),
    ).toBeNull();
  });

  it('匹配回填后仍保留导入来源，可一键回原平台播放', () => {
    const pending = pendingTrack({
      originPlatform: 'kugou',
      originId: 'ABCDEF1234567890',
      originalUri: 'https://www.kugou.com/song/#hash=ABCDEF1234567890',
    });
    const resolved: Track = {
      ...pending,
      source: 'plugin',
      uri: 'https://cdn.example.com/play.mp3',
      pluginId: 'yuune.kuwo',
      originalUri: 'https://antiserver.kuwo.cn/anti.s?rid=1',
    };
    const chosen = applyPendingResolution(pending, resolved);
    expect(chosen.originPlatform).toBe('kugou');
    expect(chosen.originId).toBe('ABCDEF1234567890');
    expect(chosen.originalUri).toBe('');
    expect(buildOriginLaunch(chosen)?.label).toBe('酷狗音乐');
  });

  it('原生层具备定向唤起与 Android 11+ 包可见性声明', () => {
    const { readFileSync } = require('fs');
    const nativeModule = readFileSync(
      'android/app/src/main/java/com/yuune/app/YuuneNativeModule.kt',
      'utf-8',
    );
    expect(nativeModule).toContain('fun openOriginPlayer(');
    expect(nativeModule).toContain('setPackage(packageName)');
    expect(nativeModule).toContain('FLAG_ACTIVITY_NEW_TASK');
    const manifest = readFileSync('android/app/src/main/AndroidManifest.xml', 'utf-8');
    expect(manifest).toContain('<queries>');
    expect(manifest).toContain('com.kugou.android');
    expect(manifest).toContain('com.tencent.qqmusic');
    expect(manifest).toContain('com.netease.cloudmusic');
    expect(manifest).toContain('cn.kuwo.player');

    // 播放失败不再自动跳转第三方浏览器：未匹配曲目只灰显并跳过，原平台入口仅保留在用户主动打开的菜单里
    const player = readFileSync('src/core/player/PlayerProvider.tsx', 'utf-8');
    expect(player).not.toContain('playTrackInOriginApp');
    expect(player).not.toContain('autoSkip');
    const menu = readFileSync('src/features/track/TrackMenuProvider.tsx', 'utf-8');
    expect(menu).toContain('playTrackInOriginApp(targetTrack)');
  });
});
