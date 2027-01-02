import { cardTint } from '../src/design/backdrop/cardTint';
import { buildThemeColors } from '../src/design/themeColors';
import { contrastRatio, hexToRgb, rgbToHex } from '../src/design/color';

const THEMES = ['snow', 'meteor', 'maple', 'sakura', 'firefly', 'rain', 'none'];
/** 代表插画背景的亮 / 暗底色，用于把半透明容器合成回不透明色后计算对比度 */
const ART_BACKDROP = { light: '#E6D6C8', dark: '#1E1A2B' };

function parseRgba(color: string): { r: number; g: number; b: number; a: number } | null {
  const m = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(color);
  if (!m) return null;
  return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: Number(m[4]) };
}

/** 把半透明色合成到背景上，得到真实显示色（不透明指针） */
function composite(color: string, backdrop: string): string {
  const fg = parseRgba(color);
  if (!fg) return color;
  const bg = hexToRgb(backdrop);
  return rgbToHex({
    r: Math.round(fg.r * fg.a + bg.r * (1 - fg.a)),
    g: Math.round(fg.g * fg.a + bg.g * (1 - fg.a)),
    b: Math.round(fg.b * fg.a + bg.b * (1 - fg.a)),
  });
}

function alphaOf(color: string): number {
  const parsed = parseRgba(color);
  if (!parsed) throw new Error(`需要 rgba 半透明色，实际为 ${color}`);
  return parsed.a;
}

describe('v0.92.0 容器底色随主题融合', () => {
  for (const theme of THEMES) {
    for (const mode of ['light', 'dark'] as const) {
      it(`${theme} / ${mode} 图标浅底与卡片洗底均为半透明`, () => {
        const tint = cardTint(theme, mode);
        // 图标格 / 胶囊底色：半透明而非固定白块
        expect(alphaOf(tint.inkSoft)).toBeGreaterThan(0.08);
        expect(alphaOf(tint.inkSoft)).toBeLessThan(0.3);
        // 卡片实际渲染色：半透明，能透出背景插画
        expect(alphaOf(tint.washGlass)).toBeGreaterThan(0.6);
        expect(alphaOf(tint.washGlass)).toBeLessThan(0.85);

        // 页面级卡片容器 token 同样为半透明
        const colors = buildThemeColors(mode, theme);
        expect(alphaOf(colors.glass)).toBeGreaterThan(0.5);
        expect(alphaOf(colors.glass)).toBeLessThan(0.8);
        expect(alphaOf(colors.glassAlt)).toBeGreaterThan(0.45);
        expect(alphaOf(colors.glassAlt)).toBeLessThan(0.75);
      });

      it(`${theme} / ${mode} 半透明容器叠加插画后文字仍满足 WCAG AA`, () => {
        const tint = cardTint(theme, mode);
        const colors = buildThemeColors(mode, theme);
        const backdrop = ART_BACKDROP[mode];

        const cardBg = composite(tint.washGlass, backdrop);
        expect(contrastRatio(tint.ink, cardBg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(colors.text, cardBg)).toBeGreaterThanOrEqual(4.5);

        const glassBg = composite(colors.glass, backdrop);
        expect(contrastRatio(colors.text, glassBg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(colors.textMuted, glassBg)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});
