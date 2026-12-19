export const palette = {
  light: {
    background: '#FAF6F1',
    backgroundAlt: '#F2EAE1',
    surface: '#FFFFFF',
    surfaceAlt: '#F4EEE7',
    text: '#201B17',
    textMuted: '#7C7168',
    accent: '#FF8B5E',
    accentSoft: 'rgba(255, 139, 94, 0.16)',
    onAccent: '#FFFFFF',
    border: 'rgba(32, 27, 23, 0.08)',
    danger: '#D9534F',
    overlay: 'rgba(18, 16, 14, 0.42)',
    scrim: 'rgba(250, 246, 241, 0.86)',
  },
  dark: {
    background: '#12100E',
    backgroundAlt: '#1A1714',
    surface: '#1C1916',
    surfaceAlt: '#26221E',
    text: '#F5EFE7',
    textMuted: '#A79C91',
    accent: '#FF9E77',
    accentSoft: 'rgba(255, 158, 119, 0.18)',
    onAccent: '#201B17',
    border: 'rgba(245, 239, 231, 0.10)',
    danger: '#F07A76',
    overlay: 'rgba(0, 0, 0, 0.58)',
    scrim: 'rgba(18, 16, 14, 0.86)',
  },
} as const;

export type ThemeMode = 'light' | 'dark';

export type ThemeColors = { [K in keyof typeof palette.light]: string };

export const space = {
  4: 4,
  8: 8,
  12: 12,
  16: 16,
  20: 20,
  24: 24,
  32: 32,
} as const;

export const radius = {
  8: 8,
  16: 16,
  24: 24,
  full: 999,
} as const;

export const fontSize = {
  caption: 12,
  body: 14,
  title: 16,
  heading: 20,
  display: 28,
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
