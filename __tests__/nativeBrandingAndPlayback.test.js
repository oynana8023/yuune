const { readFileSync } = require('fs');
const { join } = require('path');

const root = join(__dirname, '..');
const read = rel => readFileSync(join(root, rel), 'utf8');

const manifest = read('android/app/src/main/AndroidManifest.xml');
const branding = read('android/app/src/main/java/com/yuune/app/Branding.kt');
const playback = read('android/app/src/main/java/com/yuune/app/playback/PlaybackService.kt');
const app = read('android/app/src/main/java/com/yuune/app/MainApplication.kt');
// v0.94.0 工具/常量外置到 playerUtils，契约检查覆盖主文件与工具模块
const playerProvider =
  read('src/core/player/PlayerProvider.tsx') +
  read('src/core/player/playerUtils.ts');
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
  it('Manifest 预置六套可切换的桌面图标别名', () => {
    const kinds = ['light', 'dark', 'sakura', 'mint', 'amber', 'midnight'];
    kinds.forEach(kind => {
      expect(manifest).toContain(`android:icon="@mipmap/ic_launcher_${kind}"`);
      expect(manifest).toContain(
        `android:roundIcon="@mipmap/ic_launcher_round_${kind}"`,
      );
    });
    ['Light', 'Dark', 'Sakura', 'Mint', 'Amber', 'Midnight'].forEach(name => {
      expect(manifest).toContain(`android:name=".Launcher${name}"`);
    });
  });

  it('默认 Logo 为暮蓝：Manifest 默认入口、原生回退与设置默认值一致', () => {
    // Manifest 默认启用暮蓝别名，其余别名关闭；应用自身图标也用暮蓝
    expect(manifest).toContain('android:icon="@mipmap/ic_launcher_midnight"');
    const midnightAlias = manifest.slice(
      manifest.indexOf('android:name=".LauncherMidnight"'),
    );
    expect(midnightAlias.slice(0, 300)).toContain('android:enabled="true"');
    const lightAlias = manifest.slice(
      manifest.indexOf('android:name=".LauncherLight"'),
    );
    expect(lightAlias.slice(0, 300)).toContain('android:enabled="false"');
    expect(branding).toContain('const val DEFAULT_KIND = KIND_MIDNIGHT');
    expect(branding).toContain('loadSource(app, kind, path) ?: loadSource(app, DEFAULT_KIND, null)');
    expect(branding).toContain('apply(context, DEFAULT_KIND, null)');
    const settings = read('src/core/settings/SettingsProvider.tsx');
    expect(settings).toContain("logo: 'midnight'");
  });

  it('Branding 通过 activity-alias 切换桌面图标并在启动时校正', () => {
    expect(branding).toContain('setComponentEnabledSetting');
    expect(branding).toContain('COMPONENT_ENABLED_STATE_ENABLED');
    expect(branding).toContain('DONT_KILL_APP');
    expect(branding).toContain('fun syncLauncherIcon(');
    expect(branding).toContain('LAUNCHER_ALIASES');
    expect(branding).toContain('KIND_SAKURA');
    expect(app).toContain('Branding.syncLauncherIcon(this)');
  });

  it('自定义图片通过固定桌面快捷方式同步到桌面', () => {
    expect(branding).toContain('requestPinShortcut');
    expect(branding).toContain('updateShortcuts');
    expect(branding).toContain('Icon.createWithBitmap(badge)');
    expect(branding).toContain('fun requestPinCustomShortcut(');
    expect(branding).toContain('fun clearCustom(');
    expect(branding).toContain('removeCustomShortcut');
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

  it('冷启动过渡层按当前 Logo（含自定义图片）绘制，而不是写死的旧图标', () => {
    const mainActivity = read('android/app/src/main/java/com/yuune/app/MainActivity.kt');
    const styles = read('android/app/src/main/res/values/styles.xml');
    const stylesV31 = read('android/app/src/main/res/values-v31/styles.xml');
    const gate = read('android/app/src/main/java/com/yuune/app/SplashGate.kt');
    expect(branding).toContain('fun prefersDark(');
    expect(branding).toContain('fun backgroundColor(');
    expect(mainActivity).toContain('Branding.prefersDark(this)');
    expect(mainActivity).toContain('SplashGate.show(this)');
    expect(styles).toContain('@drawable/splash_bg_light');
    expect(styles).toContain('@drawable/splash_bg_dark');
    expect(stylesV31).toContain('windowSplashScreenAnimatedIcon');
    expect(gate).toContain('Branding.sourceBitmap(activity)');
    expect(rootNavigator).toContain('hideBrandSplash()');
    expect(gate).toContain('FALLBACK_HIDE_MS');
  });

  it('启动页铺上次退出时保存的背景主题插画，读不到存档才退回纯色', () => {
    const gate = read('android/app/src/main/java/com/yuune/app/SplashGate.kt');
    // 与 JS 设置存储同源：yuune_store / yuune.settings.v1 / appearance
    expect(gate).toContain('STORE_PREFS = "yuune_store"');
    expect(gate).toContain('SETTINGS_KEY = "yuune.settings.v1"');
    expect(gate).toContain('optJSONObject("appearance")');
    expect(gate).toContain('backdropTheme');
    // system 深浅色跟随系统；none / 首次启动退回纯色
    expect(gate).toContain('UI_MODE_NIGHT_YES');
    expect(gate).toContain('src_assets_backdrop_${theme}_${mode}');
    expect(gate).toContain('BitmapFactory.decodeResource(res, id)');
    expect(gate).toContain('ScaleType.CENTER_CROP');
  });

  it('六套 AI 重绘 Logo 与全部桌面 mipmap 图标随包提供', () => {
    const { existsSync } = require('fs');
    for (const kind of ['light', 'dark', 'sakura', 'mint', 'amber', 'midnight']) {
      expect(existsSync(join(root, `src/assets/branding/logo-${kind}.webp`))).toBe(true);
      for (const dpi of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
        expect(existsSync(join(root, `android/app/src/main/res/mipmap-${dpi}/ic_launcher_${kind}.webp`))).toBe(true);
        expect(existsSync(join(root, `android/app/src/main/res/mipmap-${dpi}/ic_launcher_round_${kind}.webp`))).toBe(true);
      }
    }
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
    expect(appTsx).toContain('<ErrorBoundaryRoot>');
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
