import {
  analyzeVersionTags,
  scoreCandidate,
} from '../src/core/import/linkImport';
import {
  parseLatestRelease,
  pickApkAssetUrl,
  pickApkAssetVariants,
} from '../src/core/update/updateCheck';
import { matchPendingTrack } from '../src/core/import/pendingMatch';
import { filterPlayableTracks } from '../src/core/player/queue';
import type { Track } from '../src/core/types';

declare const require: (name: string) => any;
const { readFileSync, existsSync } = require('fs');
const read = (path: string) => readFileSync(path, 'utf-8') as string;

function makeTrack(id: string, title: string, artist: string, duration = 269000): Track {
  return {
    id,
    source: 'plugin',
    title,
    artist,
    album: '',
    duration,
    uri: 'https://cdn.example/a.mp3',
  };
}

describe('未匹配曲目不可播放（灰显 + 队列过滤）', () => {
  const pending: Track = {
    id: 'p1',
    source: 'pending',
    title: '晴天',
    artist: '周杰伦',
    album: '',
    duration: 269000,
    uri: '',
  };
  const matched = makeTrack('m1', '晴天', '周杰伦');

  it('filterPlayableTracks 剔除 pending，保留已匹配曲目', () => {
    expect(filterPlayableTracks([pending, matched]).map(t => t.id)).toEqual(['m1']);
    expect(filterPlayableTracks([pending])).toEqual([]);
    expect(filterPlayableTracks(undefined as unknown as Track[])).toEqual([]);
  });

  it('播放器不再在播放时解析待匹配曲目，也不自动唤起原平台', () => {
    const player = read('src/core/player/PlayerProvider.tsx');
    expect(player).toContain('filterPlayableTracks(tracks)');
    expect(player).not.toContain('playTrackInOriginApp');
    expect(player).not.toContain('resolvePendingTrack');
    expect(player).not.toContain('PENDING_NOT_FOUND');
  });

  it('歌曲行未匹配态灰显且不再提示点击用原平台播放', () => {
    const row = read('src/design/components/TrackRow.tsx');
    expect(row).toContain("const pending = track.source === 'pending'");
    expect(row).toContain('accessibilityState={{ disabled: pending }}');
    expect(row).toContain("? '无音源'");
    expect(row).toContain(": '未匹配'");
    expect(row).not.toContain('buildOriginLaunch');
    expect(row).not.toContain('origin.label');
  });
});

describe('翻唱 / 伴奏等衍生版本识别', () => {
  const shared = { title: '晴天', artist: '周杰伦', durationMs: 269000 };

  it('默认查询下，标题带翻唱 / 伴奏 / 钢琴 / 变速标记的候选被标记为衍生版本并扣分', () => {
    expect(analyzeVersionTags('晴天', '晴天').derivative).toBe(false);
    for (const title of [
      '晴天 (翻唱)',
      '晴天 伴奏',
      '晴天 钢琴版',
      '晴天 DJ版',
      '晴天 0.8x',
      '晴天 女声版',
    ]) {
      const info = analyzeVersionTags('晴天', title);
      expect(info.derivative).toBe(true);
      expect(info.penalty).toBeGreaterThan(0);
      const scored = scoreCandidate(shared, {
        title,
        artist: '周杰伦',
        durationMs: 269000,
        extra: '原唱：周杰伦',
      });
      expect(scored.derivative).toBe(true);
      expect(scored.versionPenalty).toBeGreaterThan(0);
    }
  });

  it('查询本身就要翻唱 / 伴奏版本时，不把同版本候选判成衍生', () => {
    expect(analyzeVersionTags('晴天 (翻唱)', '晴天 翻唱版').derivative).toBe(false);
    expect(analyzeVersionTags('晴天 伴奏', '晴天 (伴奏)').derivative).toBe(false);
  });

  it('自动匹配拒绝翻唱候选（即使时长一致且简介提到原唱），原唱候选仍可命中', async () => {
    const coverOnly = await matchPendingTrack(
      { title: '晴天', artist: '周杰伦', durationMs: 269000 },
      async () => [
        {
          pluginId: 'yuune.bilibili',
          pluginName: 'B站免费音源',
          tracks: [
            {
              ...makeTrack('cover', '晴天 (翻唱)', '某某翻唱'),
              raw: { description: '翻唱自周杰伦《晴天》 原唱：周杰伦' },
            },
          ],
        },
      ],
    );
    expect(coverOnly).toBeNull();

    const withOriginal = await matchPendingTrack(
      { title: '晴天', artist: '周杰伦', durationMs: 269000 },
      async () => [
        {
          pluginId: 'yuune.bilibili',
          pluginName: 'B站免费音源',
          tracks: [
            {
              ...makeTrack('cover', '晴天 (翻唱)', '某某翻唱'),
              raw: { description: '原唱：周杰伦' },
            },
            makeTrack('orig', '周杰伦 晴天', '音乐搬运工'),
          ],
        },
      ],
    );
    expect(withOriginal?.id).toBe('orig');
  });
});

describe('应用内更新：完整版 / 精简版由用户选择后再下载', () => {
  const assets = [
    {
      name: 'yuune-v0.79.0-local-lite.apk',
      browser_download_url: 'https://example.com/yuune-v0.79.0-local-lite.apk',
      size: 22900000,
    },
    {
      name: 'yuune-v0.79.0-local.apk',
      browser_download_url: 'https://example.com/yuune-v0.79.0-local.apk',
      size: 41900000,
    },
  ];

  it('同时解析完整版与精简版直链及大小', () => {
    const variants = pickApkAssetVariants(assets, 'v0.79.0');
    expect(variants.full?.url).toBe('https://example.com/yuune-v0.79.0-local.apk');
    expect(variants.lite?.url).toBe('https://example.com/yuune-v0.79.0-local-lite.apk');
    expect(variants.full?.size).toBe(41900000);
    expect(variants.lite?.size).toBe(22900000);
    expect(pickApkAssetUrl(assets, '0.79.0')).toBe(variants.full?.url);
    const parsed = parseLatestRelease(
      { tag_name: 'v0.79.0', html_url: 'https://example.com/r', assets },
      'https://fallback.example',
    );
    expect(parsed?.apkUrl).toBe(variants.full?.url);
    expect(parsed?.liteApkUrl).toBe(variants.lite?.url);
    expect(parsed?.apkSize).toBe(41900000);
    expect(parsed?.liteApkSize).toBe(22900000);
    const liteOnly = pickApkAssetVariants([assets[0]], '0.79.0');
    expect(liteOnly.full).toBeNull();
    expect(liteOnly.lite?.url).toContain('lite');
  });

  it('检查更新不自动开始下载；启动恢复只续传半成品；打包文件按版本区分', () => {
    const about = read('src/features/settings/AboutScreen.tsx');
    expect(about).toContain('选择版本更新');
    expect(about).toContain('downloadSelectedVariant');
    const checkIndex = about.indexOf('const handleCheck');
    const checkBlock = about.slice(checkIndex, checkIndex + 600);
    expect(checkBlock).not.toContain('startDownload');
    expect(about).toContain('startDownload(availableUpdate, variant)');

    const provider = read('src/core/update/UpdateProvider.tsx');
    expect(provider).toContain("variant: UpdateVariant = 'full'");
    expect(provider).toContain('release.liteApkUrl');
    expect(provider).toContain('status && status.partialSize > 0');
    expect(provider).toContain('startDownload(release, variant)');

    const native = read('android/app/src/main/java/com/yuune/app/YuuneNativeModule.kt');
    // v0.90.0：下载函数带 expectedSha256 参数（更新包完整性校验）
    expect(native).toContain('fun downloadUpdateApk(');
    expect(native).toContain('expectedSha256: String');
    expect(native).toContain('fun installUpdateApk(version: String, variant: String, promise: Promise)');
    expect(native).toContain('if (normalizeVariant(variant) == "lite") "-lite" else ""');
  });
});

describe('歌单后台匹配：全局任务 + 前台服务保活 + 一键清除未匹配', () => {
  it('LibraryProvider 任务不绑定页面，支持取消 / 结果 / 清除未匹配', () => {
    const library = read('src/core/library/LibraryProvider.tsx');
    expect(library).toContain('startBatchMatch');
    expect(library).toContain('cancelBatchMatch');
    expect(library).toContain('removeUnmatchedTracks');
    expect(library).toContain('startMatchKeepAlive');
    expect(library).toContain('updateMatchKeepAlive');
    expect(library).toContain('stopMatchKeepAlive');
    expect(library).toContain('matchJobRef');
    expect(library).not.toContain('batchMatchPlaylist');
  });

  it('歌单页操作收进菜单：一键匹配 / 清除未匹配 / 重命名 / 删除', () => {
    const playlist = read('src/features/playlist/PlaylistScreen.tsx');
    expect(playlist).toContain('startBatchMatch(playlistId)');
    expect(playlist).toContain('removeUnmatchedTracks(playlist.id)');
    expect(playlist).toContain('清除未匹配歌曲');
    expect(playlist).toContain('停止后台匹配');
    expect(playlist).not.toContain('还有 ${summary.unmatched} 首未完成匹配');
    expect(playlist).not.toContain('return () => {\n      abortRef.current = true;');
  });

  it('原生层：前台服务 + WakeLock 保活，熄屏 / 切后台不中断', () => {
    expect(
      existsSync('android/app/src/main/java/com/yuune/app/MatchKeepAliveService.kt'),
    ).toBe(true);
    const service = read(
      'android/app/src/main/java/com/yuune/app/MatchKeepAliveService.kt',
    );
    expect(service).toContain('FOREGROUND_SERVICE_TYPE_DATA_SYNC');
    expect(service).toContain('PARTIAL_WAKE_LOCK');
    expect(service).toContain('onTaskRemoved');
    const manifest = read('android/app/src/main/AndroidManifest.xml');
    expect(manifest).toContain('android.permission.FOREGROUND_SERVICE_DATA_SYNC');
    expect(manifest).toContain('android:name=".MatchKeepAliveService"');
    expect(manifest).toContain('android:foregroundServiceType="dataSync"');
    const module = read('android/app/src/main/java/com/yuune/app/YuuneNativeModule.kt');
    expect(module).toContain('fun startMatchKeepAlive(');
    expect(module).toContain('fun updateMatchKeepAlive(');
    expect(module).toContain('fun stopMatchKeepAlive(');
  });
});

describe('批量匹配性能：只回填匹配结果，播放时再解析直链', () => {
  it('PluginProvider 提供延迟解析入口，LibraryProvider 批量匹配走该入口', () => {
    const plugin = read('src/core/plugins/PluginProvider.tsx');
    expect(plugin).toContain('matchPendingTrackOnly');
    expect(plugin).toContain('后台匹配成功（延迟解析直链）');
    const library = read('src/core/library/LibraryProvider.tsx');
    expect(library).toContain('matchPendingTrackOnly');
    expect(library).toContain('matchPendingRef.current(track)');
  });
});
