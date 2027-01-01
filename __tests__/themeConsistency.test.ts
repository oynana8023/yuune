import { cardTint } from '../src/design/backdrop/cardTint';
import { contrastRatio, relativeLuminance } from '../src/design/color';
import { buildThemeColors } from '../src/design/themeColors';

declare const require: (name: string) => any;
const { readFileSync } = require('fs');
const read = (path: string) => readFileSync(path, 'utf-8') as string;

const THEMES = ['snow', 'meteor', 'maple', 'sakura', 'firefly', 'rain', 'none'];

describe('全站主题容器一致性', () => {
  for (const theme of THEMES) {
    for (const mode of ['light', 'dark'] as const) {
      it(`${theme} / ${mode} 容器跟随主题且文字清晰可读`, () => {
        const colors = buildThemeColors(mode, theme);
        // 不允许出现刺眼纯白容器
        expect(relativeLuminance(colors.surface)).toBeLessThan(
          mode === 'light' ? 0.95 : 0.1,
        );
        expect(relativeLuminance(colors.surfaceAlt)).toBeLessThan(
          mode === 'light' ? 0.95 : 0.12,
        );
        // 正文、次要文字、主题强调色在容器上均满足 WCAG AA
        expect(contrastRatio(colors.text, colors.surface)).toBeGreaterThanOrEqual(7);
        expect(contrastRatio(colors.textMuted, colors.surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(colors.accent, colors.surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(colors.onAccent, colors.accent)).toBeGreaterThanOrEqual(4.5);
        // 分组卡片与弹层/按钮容器完全同色，没有色差
        expect(cardTint(theme, mode).wash).toBe(colors.surface);
      });
    }
  }

  it('切换背景主题时容器与强调色同步变化', () => {
    const snow = buildThemeColors('light', 'snow');
    const maple = buildThemeColors('light', 'maple');
    expect(snow.surface).not.toBe(maple.surface);
    expect(snow.accent).not.toBe(maple.accent);
    expect(snow.background).not.toBe(maple.background);
  });
});

describe('UI 文案与信息层级规范', () => {
  it('关于 APP 提供应用介绍与基本信息，不包含开发评测内容', () => {
    const about = read('src/features/settings/AboutScreen.tsx');
    expect(about).toContain('应用简介');
    expect(about).toContain('当前版本');
    expect(about).toContain('项目地址');
    expect(about).toContain('在线更新');
    expect(about).toContain('免责声明');
    expect(about).not.toContain('酷狗概念版接口评测');
    expect(about).not.toContain('每 7 天静默检测');
    expect(about).not.toContain('新用户默认不启用内置音源');
  });

  it('弹层与新增页面不再堆砌解释性小字', () => {
    const actionSheet = read('src/design/components/ActionSheet.tsx');
    expect(actionSheet).not.toContain('action.hint');
    const sheet = read('src/features/download/DownloadSheet.tsx');
    expect(sheet).not.toContain('已匹配音源可直接下载');
    expect(sheet).not.toContain('当前音源仅提供标准音质');
    const manager = read('src/features/download/DownloadManagerScreen.tsx');
    expect(manager).not.toContain('description=');
    const playlist = read('src/features/playlist/PlaylistScreen.tsx');
    expect(playlist).not.toContain('点击可唤起原平台播放');
    expect(playlist).not.toContain('未匹配曲目已单独分组');
  });
});

describe('透明悬浮与对齐细节统一', () => {
  it('底部导航与迷你播放条完全透明悬浮，仅用文字投影保证可读性', () => {
    const dock = read('src/features/navigation/LiquidDock.tsx');
    expect(dock).not.toContain('cardColors.wash');
    expect(dock).not.toContain('<Svg');
    expect(dock).not.toContain("'#FFFFFF',\n                mode === 'dark' ? 0.68 : 0.72");
    expect(dock).toContain('textShadowColor');
    expect(dock).toContain("haptic('tick')");

    const mini = read('src/features/player/MiniPlayer.tsx');
    expect(mini).not.toContain('backgroundColor: colors.surface');
    expect(mini).not.toContain('shadowOpacity');
    expect(mini).toContain('textShadowColor');
    expect(mini).toContain("loading ? '正在加载'");
  });

  it('设置页入口行与分组行同为透明结构，箭头统一靠右', () => {
    const settings = read('src/features/settings/SettingsScreen.tsx');
    expect(settings).not.toContain('entryCard');
    expect(settings).toContain('styles.entryRow');
    expect(settings).toContain('styles.entryIcon');
    expect(settings).toContain('updateBadge');
    const group = read('src/features/settings/SettingsGroup.tsx');
    expect(group).toContain("chevron: { marginLeft: 'auto' }");
  });

  it('设置分组展开后同样透明悬浮，不铺底色容器与阴影', () => {
    const group = read('src/features/settings/SettingsGroup.tsx');
    expect(group).not.toContain('cardTint.wash');
    expect(group).not.toContain('CardDecor');
    expect(group).not.toContain('shadowOpacity');
    expect(group).not.toContain('elevation');
    expect(group).toContain('borderTopWidth: StyleSheet.hairlineWidth');
  });

  it('发现 / 我的 / 关于 APP 与返回按钮同为透明悬浮入口，不铺底色容器', () => {
    const entryFiles = [
      'src/features/music/MusicScreen.tsx',
      'src/features/me/MeScreen.tsx',
      'src/features/settings/AboutScreen.tsx',
      'src/design/components/BackButton.tsx',
    ];
    for (const file of entryFiles) {
      const source = read(file);
      expect(source).not.toContain('cardTint.wash');
      expect(source).not.toContain('CardDecor');
      expect(source).not.toContain('backgroundColor: colors.surface');
      expect(source).not.toContain('backgroundColor: colors.surfaceAlt');
    }
    expect(read('src/features/music/MusicScreen.tsx')).toContain('floatingText');
    expect(read('src/features/me/MeScreen.tsx')).toContain('floatingText');
    expect(read('src/features/settings/AboutScreen.tsx')).toContain('floatingText');
    expect(read('src/design/components/BackButton.tsx')).toContain('floatingIcon');
  });

  it('背景插画由导航层全局铺满全屏，页面与底栏直接悬浮在插画上', () => {
    const nav = read('src/features/navigation/RootNavigator.tsx');
    // 竖屏与横屏分支各渲染一个全局背景层（外加启动分支共三处）
    expect(nav.match(/<AmbientBackdrop \/>/g)?.length).toBe(3);
    const pages = [
      'src/features/music/MusicScreen.tsx',
      'src/features/me/MeScreen.tsx',
      'src/features/settings/SettingsScreen.tsx',
      'src/features/settings/AboutScreen.tsx',
      'src/features/library/LibraryScreen.tsx',
      'src/features/playlist/PlaylistScreen.tsx',
      'src/features/search/SearchScreen.tsx',
      'src/features/plugins/PluginsScreen.tsx',
      'src/features/download/DownloadManagerScreen.tsx',
    ];
    for (const file of pages) {
      const source = read(file);
      expect(source).not.toContain('<AmbientBackdrop');
      expect(source).not.toContain("import { AmbientBackdrop }");
      expect(source).not.toContain('backgroundColor: colors.background');
    }
  });

  it('全站字号不小于 12px，照顾弱视与大屏阅读', () => {
    const files = [
      'src/features/navigation/LiquidDock.tsx',
      'src/features/player/MiniPlayer.tsx',
      'src/design/components/TrackRow.tsx',
      'src/features/settings/SettingsScreen.tsx',
      'src/features/settings/SettingsGroup.tsx',
      'src/features/player/LandscapePanels.tsx',
      'src/features/player/LyricAppearanceSheet.tsx',
      'src/features/player/LyricPickerScreen.tsx',
      'src/features/me/CrashLogModal.tsx',
    ];
    for (const file of files) {
      expect(read(file)).not.toMatch(/fontSize:\s*(?:9|10|11)(?:\.\d+)?/);
    }
  });
});
