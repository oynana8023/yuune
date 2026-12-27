const { readFileSync } = require('fs');
const { join } = require('path');

const root = join(__dirname, '..');
const read = rel => readFileSync(join(root, rel), 'utf8');

const manifest = read('android/app/src/main/AndroidManifest.xml');
const branding = read('android/app/src/main/java/com/yuune/app/Branding.kt');
const playback = read('android/app/src/main/java/com/yuune/app/playback/PlaybackService.kt');
const app = read('android/app/src/main/java/com/yuune/app/MainApplication.kt');
const playerProvider = read('src/core/player/PlayerProvider.tsx');
const rootNavigator = read('src/features/navigation/RootNavigator.tsx');

describe('前台服务通知崩溃修复（setShowActionsInCompactView 越界）', () => {
  it('占位通知不带任何 Action，绝不声明 compact action 索引', () => {
    const start = playback.indexOf('private fun buildPlaceholderNotification()');
    const end = playback.indexOf('private fun enterForeground(', start);
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    const placeholder = playback.slice(start, end);
    expect(placeholder).not.toContain('setShowActionsInCompactView');
    expect(placeholder).toContain('setSmallIcon(brandingSmallIcon())');
  });

  it('其余 MediaStyle 通知的 compact 索引均按实际 Action 数量生成', () => {
    // 完整播放通知的 compact 索引必须由 actions.size 推导，防止写死越界
    expect(playback).toContain('minOf(3, actions.size)');
    expect(playback).not.toMatch(/setShowActionsInCompactView\(\s*0,\s*1,\s*2\s*\)/);
    // 兜底通知的 compact 索引同样由 actions.size 推导，且确实 addAction 了对应数量
    const start = playback.indexOf('private fun buildFallbackNotification(');
    const end = playback.indexOf('private fun servicePendingIntent(', start);
    const fallback = playback.slice(start, end);
    expect(fallback).toContain('minOf(3, actions.size)');
    expect(fallback).toContain('actions.forEach { builder.addAction(it) }');
  });
});

describe('本地音频容器不支持自动跳过', () => {
  it('识别 ExoPlayer 容器不支持错误，且有上限地跳到下一首', () => {
    expect(playerProvider).toContain('LOCAL_UNSUPPORTED_RE');
    expect(playerProvider).toContain('ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED');
    expect(playerProvider).toContain('已跳到下一首');
    expect(playerProvider).toContain("failedTrack?.source === 'local'");
    expect(playerProvider).toContain('pickNextLocalCandidate');
    expect(playerProvider).toContain('MAX_LOCAL_AUTO_SKIP');
    expect(playerProvider).toContain('keepFailed: true');
  });

  it('原生错误带上真实失败曲目与文件格式，JS 过滤过期错误', () => {
    expect(playback).toContain('lastErrorMediaId');
    expect(playback).toContain('errorMediaId = if (activeError != null) lastErrorMediaId else null');
    expect(playback).toContain('detectLocalFormat');
    expect(playback).toContain('format=');
    expect(playerProvider).toContain('isStalePlaybackError');
  });
});

describe('Logo 全局统一（桌面 / 通知栏 / 锁屏 / 应用内）', () => {
  it('Manifest 预置两版可切换的桌面图标别名', () => {
    expect(manifest).toContain('android:name=".LauncherLight"');
    expect(manifest).toContain('android:name=".LauncherDark"');
    expect(manifest).toContain('android:icon="@mipmap/ic_launcher_light"');
    expect(manifest).toContain('android:icon="@mipmap/ic_launcher_dark"');
    expect(manifest).toContain('android:roundIcon="@mipmap/ic_launcher_round_light"');
    expect(manifest).toContain('android:roundIcon="@mipmap/ic_launcher_round_dark"');
  });

  it('Branding 通过 activity-alias 切换桌面图标并在启动时校正', () => {
    expect(branding).toContain('setComponentEnabledSetting');
    expect(branding).toContain('COMPONENT_ENABLED_STATE_ENABLED');
    expect(branding).toContain('DONT_KILL_APP');
    expect(branding).toContain('fun syncLauncherIcon(');
    expect(app).toContain('Branding.syncLauncherIcon(this)');
  });

  it('自定义图片通过固定桌面快捷方式同步到桌面', () => {
    expect(branding).toContain('requestPinShortcut');
    expect(branding).toContain('updateShortcuts');
    expect(branding).toContain('Icon.createWithBitmap(badge)');
  });

  it('通知栏媒体卡片封面右下角合成当前 Logo 徽章', () => {
    expect(branding).toContain('fun coverWithBadge(');
    expect(playback).toContain('Branding.coverWithBadge(this, bitmap)');
    expect(playback).toContain('Branding.badgeBitmap(this)');
    expect(playback).toContain('brandingSmallIcon()');
    expect(playback).toContain('Branding.smallBitmap(this)');
  });

  it('设置加载与切换时把同一份选择同步到原生层', () => {
    expect(rootNavigator).toContain('applyBrandLogo(brandLogo, brandLogoPath)');
  });

  it('冷启动窗口按当前 Logo 显示对应启动画面', () => {
    const mainActivity = read('android/app/src/main/java/com/yuune/app/MainActivity.kt');
    const styles = read('android/app/src/main/res/values/styles.xml');
    const light = read('android/app/src/main/res/drawable/splash_logo_light.xml');
    const dark = read('android/app/src/main/res/drawable/splash_logo_dark.xml');
    expect(branding).toContain('fun prefersDark(');
    expect(mainActivity).toContain('Branding.prefersDark(this)');
    expect(styles).toContain('@drawable/splash_logo_light');
    expect(styles).toContain('@drawable/splash_logo_dark');
    expect(light).toContain('@drawable/brand_logo_light');
    expect(dark).toContain('@drawable/brand_logo_dark');
  });

  it('清空本地数据时恢复默认 Logo 并清理自定义图片', () => {
    const bridge = read('src/native/bridge.ts');
    const settings = read('src/features/settings/SettingsScreen.tsx');
    expect(branding).toContain('fun clearCustom(');
    expect(bridge).toContain('clearBrandLogo()');
    expect(settings).toContain('await clearBrandLogo()');
    expect(settings).toContain('catch {');
  });
});

describe('稳定性加固（崩溃同类隐患预防）', () => {
  it('RN 渲染错误有全局错误边界兜底', () => {
    const appTsx = read('App.tsx');
    const boundary = read('src/design/components/ErrorBoundary.tsx');
    expect(appTsx).toContain('<ErrorBoundary>');
    expect(boundary).toContain('getDerivedStateFromError');
    expect(boundary).toContain('componentDidCatch');
    expect(boundary).toContain('recordJsError');
  });

  it('桌面歌词悬浮窗强制主线程访问，避免跨线程崩溃', () => {
    const desktop = read('android/app/src/main/java/com/yuune/app/playback/DesktopLyricService.kt');
    expect(desktop).toContain('Looper.myLooper() != Looper.getMainLooper()');
    expect(desktop.match(/mainHandler\.post/g).length).toBeGreaterThanOrEqual(2);
  });

  it('本地曲库扫描对缺失列容错，不会整库失败', () => {
    const module = read('android/app/src/main/java/com/yuune/app/YuuneNativeModule.kt');
    expect(module).not.toMatch(/c\.getColumnIndexOrThrow\(/);
    expect(module).toContain('fun textAt(');
  });

  it('自定义 Logo 剪影异常时回退内置剪影，封面解码预采样并释放连接', () => {
    expect(branding).toContain('fun silhouetteUsable(');
    expect(branding).toContain('loadBuiltinSilhouette(app)');
    expect(playback).toContain('inJustDecodeBounds');
    expect(playback).toContain('connection?.disconnect()');
  });

  it('本地音乐任意原生错误都自动跳过，且提示已中文化', () => {
    expect(playerProvider).toContain("if (failedTrack?.source === 'local')");
    expect(playerProvider).toContain('friendlyPlayError(nativeReason)');
    const playError = read('src/core/player/playError.ts');
    expect(playError).toContain('音频格式不支持');
    expect(playError).toContain('音频解码失败');
  });
});
