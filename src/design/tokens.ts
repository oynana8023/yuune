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

export const typography = {
  caption: { fontSize: fontSize.caption, color: 'muted' },
  body: { fontSize: fontSize.body },
  title: { fontSize: fontSize.title, fontWeight: '600' as const },
  heading: { fontSize: fontSize.heading, fontWeight: '600' as const },
  display: { fontSize: fontSize.display, fontWeight: '700' as const },
} as const;
