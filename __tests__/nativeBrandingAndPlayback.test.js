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
    // 兜底通知只声明 1 个 compact action，且确实 addAction 了 1 个
    const start = playback.indexOf('private fun buildFallbackNotification(');
    const end = playback.indexOf('private fun servicePendingIntent(', start);
    const fallback = playback.slice(start, end);
    expect(fallback).toContain('setShowActionsInCompactView(0)');
    expect(fallback).toContain('.addAction(');
  });
});

describe('本地音频容器不支持自动跳过', () => {
  it('识别 ExoPlayer 容器不支持错误并自动切到下一首', () => {
    expect(playerProvider).toContain('LOCAL_UNSUPPORTED_RE');
    expect(playerProvider).toContain('ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED');
    expect(playerProvider).toContain('本地音频格式不支持，已自动跳过');
    expect(playerProvider).toContain("failedTrack?.source === 'local'");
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
});
