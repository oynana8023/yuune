export const palette = {
  light: {
    background: '#FAF6F1',
    backgroundAlt: '#F2EAE1',
    surface: '#FFFFFF',
    surfaceAlt: '#F4EEE7',
    surfaceGlass: 'rgba(255, 255, 255, 0.72)',
    text: '#201B17',
    textMuted: '#7C7168',
    accent: '#FF8B5E',
    accentSoft: 'rgba(255, 139, 94, 0.16)',
    accentGlow: 'rgba(255, 139, 94, 0.30)',
    onAccent: '#FFFFFF',
    border: 'rgba(32, 27, 23, 0.08)',
    borderStrong: 'rgba(32, 27, 23, 0.14)',
    highlight: 'rgba(255, 255, 255, 0.7)',
    shadow: '#5B3A26',
    danger: '#D9534F',
    overlay: 'rgba(18, 16, 14, 0.42)',
    scrim: 'rgba(250, 246, 241, 0.86)',
  },
  dark: {
    background: '#12100E',
    backgroundAlt: '#1A1714',
    surface: '#1C1916',
    surfaceAlt: '#26221E',
    surfaceGlass: 'rgba(34, 30, 26, 0.78)',
    text: '#F5EFE7',
    textMuted: '#A79C91',
    accent: '#FF9E77',
    accentSoft: 'rgba(255, 158, 119, 0.18)',
    accentGlow: 'rgba(255, 158, 119, 0.36)',
    onAccent: '#201B17',
    border: 'rgba(245, 239, 231, 0.10)',
    borderStrong: 'rgba(245, 239, 231, 0.18)',
    highlight: 'rgba(255, 255, 255, 0.10)',
    shadow: '#000000',
    danger: '#F07A76',
    overlay: 'rgba(0, 0, 0, 0.58)',
    scrim: 'rgba(18, 16, 14, 0.86)',
  },
} as const;

export type ThemeMode = 'light' | 'dark';

export type ThemeColors = { [K in keyof typeof palette.light]: string };

export const space = {
  2: 2,
  3: 3,
  4: 4,
  5: 5,
  6: 6,
  7: 7,
  8: 8,
  9: 9,
  10: 10,
  12: 12,
  14: 14,
  16: 16,
  18: 18,
  20: 20,
  22: 22,
  24: 24,
  26: 26,
  28: 28,
  32: 32,
} as const;

export const radius = {
  8: 8,
  12: 12,
  14: 14,
  16: 16,
  18: 18,
  20: 20,
  22: 22,
  24: 24,
  26: 26,
  28: 28,
  32: 32,
  full: 999,
} as const;

export const fontSize = {
  micro: 11,
  caption: 12,
  body: 14,
  title: 16,
  heading: 20,
  display: 28,
  hero: 34,
} as const;

export const duration = {
  fast: 120,
  normal: 200,
  slow: 320,
} as const;

export const hitSize = 44;

/**
 * 主内容区最大宽度（dp）。
 *
 * 【Android 16 / HD 大屏适配】
 * Android 16 起，targetSdk 36+ 的应用在大屏设备（平板、折叠屏展开态、
 * ChromeOS、桌面模式窗口）上会忽略屏幕尺寸与方向限制，窗口可以任意拉伸。
 * 如果内容区只用 paddingHorizontal 而没有最大宽度约束，
 * 卡片会在 800~1200dp 的宽度上横向拉满，圆形封面被压成椭圆、
 * 文字行变得极长，可读性直接崩掉。
 *
 * 这里给主内容区一个上限并居中，在大屏上保持与手机一致的版式观感。
 * 640 与导航栏 LiquidDock / RootNavigator 里已有的 maxWidth 保持一致。
 */
export const contentMaxWidth = 640;

export const typography = {
  caption: { fontSize: fontSize.caption, color: 'muted' },
  body: { fontSize: fontSize.body },
  title: { fontSize: fontSize.title, fontWeight: '600' as const },
  heading: { fontSize: fontSize.heading, fontWeight: '600' as const },
  display: { fontSize: fontSize.display, fontWeight: '700' as const },
} as const;
