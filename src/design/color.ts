import type { ThemeMode } from './tokens';

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

const HEX_RE = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function normalizeHex(input: string): string | null {
  const match = HEX_RE.exec(input.trim());
  if (!match) {
    return null;
  }
  let hex = match[1];
  if (hex.length === 3) {
    hex = hex
      .split('')
      .map(c => c + c)
      .join('');
  }
  return `#${hex.toUpperCase()}`;
}

export function hexToRgb(hex: string): Rgb {
  const normalized = normalizeHex(hex);
  if (!normalized) {
    return { r: 0, g: 0, b: 0 };
  }
  const value = parseInt(normalized.slice(1), 16);
  return {
    r: (value >> 16) & 0xff,
    g: (value >> 8) & 0xff,
    b: value & 0xff,
  };
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export function rgbToHex({ r, g, b }: Rgb): string {
  const toHex = (v: number) =>
    clamp(Math.round(v), 0, 255)
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function withAlpha(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1).toFixed(2)})`;
}

export function mixHex(from: string, to: string, amount: number): string {
  const a = hexToRgb(from);
  const b = hexToRgb(to);
  const t = clamp(amount, 0, 1);
  return rgbToHex({
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  });
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const light = Math.max(la, lb);
  const dark = Math.min(la, lb);
  return (light + 0.05) / (dark + 0.05);
}

export function pickOnColor(hex: string): string {
  return contrastRatio(hex, '#FFFFFF') >= contrastRatio(hex, '#201B17')
    ? '#FFFFFF'
    : '#201B17';
}

/** 将取色结果调整到在指定明暗模式下可读、可用的主色。 */
export function ensureAccentForMode(hex: string, mode: ThemeMode): string {
  const normalized = normalizeHex(hex);
  if (!normalized) {
    return mode === 'dark' ? '#FF9E77' : '#FF8B5E';
  }
  const luminance = relativeLuminance(normalized);
  if (mode === 'dark') {
    if (luminance < 0.16) {
      return mixHex(normalized, '#FFFFFF', 0.42);
    }
    if (luminance > 0.78) {
      return mixHex(normalized, '#201B17', 0.18);
    }
    return normalized;
  }
  if (luminance > 0.62) {
    return mixHex(normalized, '#201B17', 0.26);
  }
  if (luminance < 0.05) {
    return mixHex(normalized, '#FFFFFF', 0.3);
  }
  return normalized;
}

function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = clamp(s, 0, 1);
  const light = clamp(l, 0, 1);
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) {
    r = c;
    g = x;
  } else if (hue < 120) {
    r = x;
    g = c;
  } else if (hue < 180) {
    g = c;
    b = x;
  } else if (hue < 240) {
    g = x;
    b = c;
  } else if (hue < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  return rgbToHex({ r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 });
}

export function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** 当无法从封面取色时，用曲目标识稳定生成一个柔和主色。 */
export function seedAccent(key: string, mode: ThemeMode): string {
  const hue = hashString(key || 'yuune') % 360;
  return hslToHex(hue, mode === 'dark' ? 0.55 : 0.62, mode === 'dark' ? 0.68 : 0.6);
}
