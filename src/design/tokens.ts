export const palette = {
  light: {
    background: '#FAF6F1',
    surface: '#FFFFFF',
    text: '#201B17',
    textMuted: '#7C7168',
    accent: '#FF8B5E',
    border: 'rgba(32, 27, 23, 0.08)',
  },
  dark: {
    background: '#12100E',
    surface: '#1C1916',
    text: '#F5EFE7',
    textMuted: '#A79C91',
    accent: '#FF9E77',
    border: 'rgba(245, 239, 231, 0.10)',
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
