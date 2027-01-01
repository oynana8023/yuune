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
