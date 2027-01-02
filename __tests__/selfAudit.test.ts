import {
  sanitizePlayEvents,
  sanitizePlayerSession,
  sanitizePlaylist,
  sanitizeTrack,
  sanitizeTrackList,
} from '../src/core/validation';
import {
  applyCheckResult,
  DEFAULT_UPDATE_STATE,
  shouldShowUpdateBadge,
} from '../src/core/update/updateCheck';
import { isSandboxLostError, recoverSandboxCall } from '../src/core/plugins/sandboxRecovery';

declare const require: (name: string) => any;
const { readFileSync } = require('fs');
const read = (path: string) => readFileSync(path, 'utf-8') as string;

const goodTrack = {
  id: 'plugin:yuune.bilibili:BV1xx',
  source: 'plugin',
  title: '晴天',
  artist: '周杰伦',
  album: '叶惠美',
  duration: 269000,
  uri: 'https://cdn.example/qq.mp3',
  headers: { Referer: 'https://www.bilibili.com' },
  raw: { bvid: 'BV1xx' },
  resolved: true,
  resolvedAt: 1700000000000,
};

describe('磁盘数据运行时校验（杜绝 SectionList / 会话恢复类崩溃）', () => {
  it('合法曲目完整保留，缺失关键字段的坏数据直接丢弃', () => {
    const track = sanitizeTrack(goodTrack);
    expect(track).not.toBeNull();
    expect(track?.title).toBe('晴天');
    expect(track?.headers).toEqual({ Referer: 'https://www.bilibili.com' });
    expect(track?.raw).toEqual({ bvid: 'BV1xx' });
    expect(track?.resolved).toBe(true);

    // 关键字段缺失 / 类型错误 / 非对象
    expect(sanitizeTrack(null)).toBeNull();
    expect(sanitizeTrack('晴天')).toBeNull();
    expect(sanitizeTrack([])).toBeNull();
    expect(sanitizeTrack({ ...goodTrack, id: undefined })).toBeNull();
    expect(sanitizeTrack({ ...goodTrack, source: 'unknown' })).toBeNull();
    expect(sanitizeTrack({ ...goodTrack, id: '   ' })).toBeNull();
  });

  it('字段类型错误时降级为安全默认值而不是把 undefined 传进组件', () => {
    const track = sanitizeTrack({
      id: 'local:1',
      source: 'local',
      title: 123,
      duration: 'abc',
      uri: null,
      headers: 'oops',
      raw: ['x'],
      trackNumber: Number.NaN,
    });
    expect(track).toEqual({
      id: 'local:1',
      source: 'local',
      title: '未知歌曲',
      artist: '未知歌手',
      album: '未知专辑',
      duration: 0,
      uri: '',
    });
  });

  it('列表校验过滤坏条目并保持顺序', () => {
    const list = sanitizeTrackList([goodTrack, null, { id: 'x' }, { ...goodTrack, id: 'b' }]);
    expect(list.map(t => t.id)).toEqual([goodTrack.id, 'b']);
    expect(sanitizeTrackList('not-array')).toEqual([]);
  });

  it('播放会话恢复：队列损坏不崩、下标与进度夹取在合法范围', () => {
    const empty = sanitizePlayerSession(null);
    expect(empty).toEqual({ queue: [], index: -1, position: 0 });

    const session = sanitizePlayerSession({
      queue: [goodTrack, null, { ...goodTrack, id: 'b', duration: 10000 }],
      index: 99,
      position: 999999,
    });
    expect(session.queue.map(t => t.id)).toEqual([goodTrack.id, 'b']);
    expect(session.index).toBe(1);
    // 进度不得超过时长 - 1s
    expect(session.position).toBe(9000);

    const badPosition = sanitizePlayerSession({
      queue: [goodTrack],
      index: 'x',
      position: 'y',
    });
    expect(badPosition.index).toBe(0);
    expect(badPosition.position).toBe(0);
  });

  it('歌单校验：坏曲目从 tracks 中剔除（不再保留坏条目导致渲染崩溃）', () => {
    const playlist = sanitizePlaylist({
      id: 'pl-1',
      name: '导入歌单',
      tracks: [goodTrack, null, { junk: true }, { ...goodTrack, id: 'c' }],
      createdAt: 'bad',
    });
    expect(playlist).not.toBeNull();
    expect(playlist?.tracks.map(t => t.id)).toEqual([goodTrack.id, 'c']);
    expect(typeof playlist?.createdAt).toBe('number');
    expect(sanitizePlaylist({ id: '', name: 'x', tracks: [] })).toBeNull();
    expect(sanitizePlaylist({ id: 'pl', name: '   ', tracks: [] })).toBeNull();
  });

  it('播放记录校验补全展示字段并丢弃非法时间', () => {
    const events = sanitizePlayEvents([
      { trackId: 'a', playedAt: 1000 },
      { trackId: 'b', playedAt: 'x' },
      null,
      { trackId: 'c', playedAt: 2000, listenedMs: -5, title: '歌' },
    ]);
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      trackId: 'a',
      title: '未知歌曲',
      artist: '未知歌手',
      album: '未知专辑',
    });
    expect(events[1]).toMatchObject({
      trackId: 'c',
      title: '歌',
      listenedMs: 0,
    });
  });
});

describe('更新检测结果合并：网络失败不清空已缓存的新版本', () => {
  const newer = {
    version: '0.77.0',
    url: 'https://example.com/release',
    notes: '',
    apkUrl: 'https://example.com/app.apk',
    liteApkUrl: 'https://example.com/app-lite.apk',
    apkSize: 40000000,
    liteApkSize: 22000000,
    apkSha256: null,
    liteApkSha256: null,
  };
  const cached = {
    ...DEFAULT_UPDATE_STATE,
    lastCheckAt: 1000,
    cachedRelease: newer,
  };

  it('请求失败（fetched=null）原样保留旧状态，不推进检测时间', () => {
    expect(applyCheckResult(cached, null, '0.76.0', 9999)).toBe(cached);
  });

  it('请求成功且无新版本时清掉旧缓存并刷新检测时间', () => {
    const next = applyCheckResult(cached, null, '0.76.0', 9999);
    expect(next).toBe(cached);
    const older = { ...newer, version: '0.75.0' };
    const cleared = applyCheckResult(cached, older, '0.76.0', 9999);
    expect(cleared.cachedRelease).toBeNull();
    expect(cleared.lastCheckAt).toBe(9999);
  });

  it('服务端版本比本地缓存旧时保留本地更新的版本', () => {
    const localNewer = { ...newer, version: '0.78.0' };
    const next = applyCheckResult(
      { ...cached, cachedRelease: localNewer },
      newer,
      '0.76.0',
      5000,
    );
    expect(next.cachedRelease?.version).toBe('0.78.0');
    expect(next.lastCheckAt).toBe(5000);
  });

  it('手动强制检查命中被忽略的版本时解除忽略状态', () => {
    const ignored = {
      ...cached,
      ignoredVersion: '0.77.0',
      ignoredAt: 2000,
    };
    expect(
      shouldShowUpdateBadge(newer, '0.76.0', ignored, 3000),
    ).toBe(false);
    const auto = applyCheckResult(ignored, newer, '0.76.0', 3000, false);
    expect(auto.ignoredVersion).toBe('0.77.0');
    const forced = applyCheckResult(ignored, newer, '0.76.0', 3000, true);
    expect(forced.ignoredVersion).toBeNull();
    expect(forced.ignoredAt).toBeNull();
    expect(
      shouldShowUpdateBadge(newer, '0.76.0', forced, 3000),
    ).toBe(true);
  });
});

describe('音源沙箱重建后的自动重载重试', () => {
  it('识别原生层沙箱失效 / 未加载类报错', () => {
    expect(isSandboxLostError(new Error('插件沙箱已失效，正在重建，请重试'))).toBe(true);
    expect(isSandboxLostError(new Error('音源沙箱进程崩溃，请重试'))).toBe(true);
    expect(isSandboxLostError('插件沙箱不可用')).toBe(true);
    expect(isSandboxLostError(new Error('尚未加载该音源'))).toBe(true);
    expect(isSandboxLostError(new Error('HTTP 412 风控'))).toBe(false);
    expect(isSandboxLostError(new Error('未解析到可播放地址'))).toBe(false);
  });

  it('命中沙箱丢失时重载一次并重试，普通错误直接抛出', async () => {
    let attempts = 0;
    let reloads = 0;
    const result = await recoverSandboxCall(
      async () => {
        attempts += 1;
        if (attempts === 1) {
          throw new Error('插件沙箱已失效，正在重建，请重试');
        }
        return 'ok';
      },
      async () => {
        reloads += 1;
      },
    );
    expect(result).toBe('ok');
    expect(attempts).toBe(2);
    expect(reloads).toBe(1);

    let businessAttempts = 0;
    await expect(
      recoverSandboxCall(
        async () => {
          businessAttempts += 1;
          throw new Error('HTTP 412');
        },
        async () => undefined,
      ),
    ).rejects.toThrow('HTTP 412');
    expect(businessAttempts).toBe(1);
  });
});

describe('本轮审计修复的代码契约', () => {
  it('一键匹配升级为全局后台任务：取消生效，离开页面不再中断', () => {
    const library = read('src/core/library/LibraryProvider.tsx');
    expect(library).toContain('shouldAbort: () =>');
    expect(library).toContain('matchAbortRef.current || matchRunIdRef.current !== runId');
    expect(library).toContain('startMatchKeepAlive');
    expect(library).toContain('stopMatchKeepAlive');
    const playlist = read('src/features/playlist/PlaylistScreen.tsx');
    expect(playlist).toContain('cancelBatchMatch');
    expect(playlist).not.toContain('return () => {\n      abortRef.current = true;');
  });

  it('会话恢复与歌单/收藏/记录恢复统一走运行时校验', () => {
    const player = read('src/core/player/PlayerProvider.tsx');
    expect(player).toContain('sanitizePlayerSession(raw)');
    expect(player).not.toContain('Array.isArray(session.queue)');
    const library = read('src/core/library/LibraryProvider.tsx');
    expect(library).toContain('sanitizePlaylists(');
    expect(library).toContain('sanitizeTrackList(');
    expect(library).toContain('sanitizePlayEvents(');
    expect(library).not.toContain('isValidTrack(track) ? enrichTrack(track) : track');
  });

  it('更新链路：不清空失败缓存、不安装未完成包、忽略后不后台偷跑', () => {
    const provider = read('src/core/update/UpdateProvider.tsx');
    expect(provider).toContain('applyCheckResult(');
    expect(provider).toContain("apk.phase !== 'ready'");
    expect(provider).toContain('shouldShowUpdateBadge(release, current, stateRef.current)');
    expect(provider).not.toContain('cachedRelease: finalRelease');
    const check = read('src/core/update/updateCheck.ts');
    expect(check).toContain('export function applyCheckResult(');
  });

  it('音源运行时统一使用沙箱重试工具，且持久化插件记录经过校验', () => {
    const mf = read('src/core/plugins/musicFreeRuntime.ts');
    const yuune = read('src/core/plugins/yuuneRuntime.ts');
    expect(mf).toContain('recoverSandboxCall(');
    expect(yuune).toContain('recoverSandboxCall(');
    expect(yuune).not.toContain('/尚未加载|未注册|未加载|not loaded/i');
    const plugin = read('src/core/plugins/PluginProvider.tsx');
    expect(plugin).toContain('sanitizeInstalledPlugin');
    expect(plugin).toContain('manifest.capabilities');
  });

  it('原生更新包下载校验长度与 ZIP 头，416 丢弃半成品重下；FileProvider 回退目录对齐', () => {
    const native = read('android/app/src/main/java/com/yuune/app/YuuneNativeModule.kt');
    expect(native).toContain('looksLikeZipArchive(part)');
    expect(native).toContain('received != expected');
    expect(native).toContain('status == 416');
    expect(native).toContain('reactContext.filesDir');
    expect(native).not.toContain('File(reactContext.filesDir, "external")');
    const paths = read('android/app/src/main/res/xml/file_paths.xml');
    expect(paths).toContain('<files-path name="internal_updates" path="updates/" />');
  });

  it('下载音频失败清理 MediaStore 占位行与半截文件，并回传真实落盘文件名', () => {
    const native = read('android/app/src/main/java/com/yuune/app/YuuneNativeModule.kt');
    const start = native.indexOf('fun downloadAudio(');
    const end = native.indexOf('fun deleteDownloadedFile(', start);
    const fn = native.slice(start, end);
    expect(fn).toContain('pendingUri = outputUri');
    expect(fn).toContain('contentResolver.delete(uri, null, null)');
    expect(fn).toContain('actualName');
    expect(fn).toContain('connection.contentLengthLong');
    const manifest = read('android/app/src/main/AndroidManifest.xml');
    expect(manifest).toContain('android.permission.WRITE_EXTERNAL_STORAGE');
    expect(manifest).toContain('android:maxSdkVersion="28"');
  });

  it('外部链接打开统一吞掉失败并提示，不再产生未处理的 Promise 拒绝', () => {
    const helper = read('src/core/utils/openExternal.ts');
    expect(helper).toContain('export async function openExternalUrl');
    const about = read('src/features/settings/AboutScreen.tsx');
    expect(about).not.toContain('Linking.openURL');
    expect(about).toContain('openExternalUrl(');
    const menu = read('src/features/track/TrackMenuProvider.tsx');
    expect(menu).not.toContain('Linking.openURL');
    expect(menu).toContain('openExternalUrl(');
  });

  it('歌词绑定读取校验对象结构，数组不会被当成绑定表', () => {
    const bindings = read('src/core/lyrics/lyricBindings.ts');
    expect(bindings).toContain('sanitizeBindings');
    expect(bindings).toContain('Array.isArray(raw)');
    expect(bindings).toContain("typeof item.trackId !== 'string'");
  });
});
