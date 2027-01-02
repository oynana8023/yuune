import { dockTint, type DockBackdropTheme } from './backdrop/dockTint';
import { ensureAccentForMode, mixHex, pickOnColor, withAlpha } from './color';
import { palette, type ThemeColors, type ThemeMode } from './tokens';

/**
 * 主题化容器配色。
 *
 * 所有容器（页面底、卡片、弹层、按钮、输入框）都从当前背景主题的场景色推导，
 * 不再使用固定纯白，切换「飘雪 / 枫叶 / 樱粉 / 萤火 / 雨夜 / 流星雨」时整站同步变化。
 * 浅色用场景 veil 洗底，深色用 veil 与暗色基底混合，正文与次要文字对比度均 ≥ 4.5:1。
 */
export function buildThemeColors(
  mode: ThemeMode,
  backdropTheme: DockBackdropTheme | string | null | undefined,
  dynamicAccent: string | null = null,
): ThemeColors {
  const base = palette[mode];
  const tint = dockTint(backdropTheme, mode);
  const isDark = mode === 'dark';

  const surface = isDark
    ? mixHex(tint.veil, base.surface, 0.58)
    : mixHex(tint.veil, '#FFFFFF', 0.22);
  const surfaceAlt = isDark
    ? mixHex(surface, tint.primary, 0.08)
    : mixHex(surface, tint.primary, 0.09);
  const background = isDark
    ? mixHex(tint.veil, base.background, 0.72)
    : mixHex(tint.veil, '#FFFFFF', 0.42);
  const backgroundAlt = isDark
    ? mixHex(background, tint.primary, 0.06)
    : mixHex(background, tint.primary, 0.07);
  const themeInk = isDark
    ? mixHex(tint.primary, '#FFFFFF', 0.42)
    : mixHex(tint.primary, '#201B17', 0.38);
  const accent = dynamicAccent
    ? ensureAccentForMode(dynamicAccent, mode)
    : themeInk;

  return {
    ...base,
    background,
    backgroundAlt,
    surface,
    surfaceAlt,
    surfaceGlass: withAlpha(
      isDark ? surface : tint.veil,
      isDark ? 0.82 : 0.72,
    ),
    // 页面级卡片容器：保留主题洗底色相但降低不透明度，让插画背景透出而不是一块死白
    glass: withAlpha(surface, isDark ? 0.72 : 0.64),
    glassAlt: withAlpha(surfaceAlt, isDark ? 0.66 : 0.56),
    text: base.text,
    textMuted: isDark ? '#C2B8AD' : '#5F564E',
    accent,
    accentSoft: withAlpha(accent, isDark ? 0.22 : 0.14),
    accentGlow: withAlpha(accent, isDark ? 0.36 : 0.26),
    onAccent: pickOnColor(accent),
    border: withAlpha(
      isDark ? '#F5EFE7' : '#201B17',
      isDark ? 0.12 : 0.09,
    ),
    borderStrong: withAlpha(
      isDark ? '#F5EFE7' : '#201B17',
      isDark ? 0.22 : 0.16,
    ),
    highlight: withAlpha('#FFFFFF', isDark ? 0.1 : 0.45),
    shadow: tint.veil,
    scrim: withAlpha(background, 0.88),
  };
}
