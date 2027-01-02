import {
  contrastRatio,
  mixHex,
  normalizeHex,
  relativeLuminance,
  withAlpha,
} from '../../design/color';

/**
 * 歌词自适应色彩：基于舞台真实背景色校验对比度，保证任意封面颜色下
 * 当前行与非当前行都可读，而不是把舞台写死色板直接叠在封面背景上。
 *
 * 自动模式下保留舞台原有色相，只在对比度不足时朝高对比极端微调；
 * 用户手动选色同样做对比度校正，避免「白色歌词 + 浅色封面」同色不可见。
 */

/** 当前行相对背景的最低对比度（WCAG AA 正文）。 */
export const LYRIC_ACTIVE_CONTRAST = 4.5;
/** 非当前行（含透明度合成后）相对背景的最低对比度（WCAG AA 大字）。 */
export const LYRIC_IDLE_CONTRAST = 3.0;
/** 非当前行透明度下限，避免低透明度把对比度重新拉回不可读。 */
export const LYRIC_IDLE_MIN_OPACITY = 0.68;
export const LYRIC_IDLE_DEFAULT_OPACITY = 0.76;

export interface LyricToneInput {
  /** 舞台歌词区实际背景色（封面主色与舞台混合后的近似色）。 */
  background: string;
  /** 舞台当前行基准色。 */
  activeBase: string;
  /** 舞台非当前行基准色。 */
  idleBase: string;
  /** 用户手动指定的歌词颜色；null 表示自动。 */
  userColor?: string | null;
  /** 非当前行期望透明度；默认 0.76。 */
  idleOpacity?: number;
}

export interface LyricTone {
  active: string;
  idle: string;
  idleOpacity: number;
  /** 当前行辉光色（与 active 同色系，带透明通道）。 */
  glow: string;
  /** 校正后当前行与背景的实际对比度。 */
  activeContrast: number;
  /** 校正后非当前行（含透明度合成）与背景的实际对比度。 */
  idleContrast: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** 在纯白、纯黑两个极端中选出相对背景对比度更高的一侧（数学保证 ≥ 4.58:1）。 */
function highContrastExtreme(background: string): string {
  return contrastRatio('#FFFFFF', background) >=
    contrastRatio('#000000', background)
    ? '#FFFFFF'
    : '#000000';
}

/**
 * 把前景色朝高对比极端逐步混合，直到与背景达到 minContrast。
 * 若前景本身已达标则原样返回，最大限度保留舞台色相。
 */
export function ensureReadableColor(
  foreground: string,
  background: string,
  minContrast: number,
): string {
  const fg = normalizeHex(foreground);
  const bg = normalizeHex(background);
  if (!fg || !bg) {
    return foreground;
  }
  if (contrastRatio(fg, bg) >= minContrast) {
    return fg;
  }
  const extreme = highContrastExtreme(bg);
  for (let step = 1; step <= 20; step += 1) {
    const candidate = mixHex(fg, extreme, step / 20);
    if (contrastRatio(candidate, bg) >= minContrast) {
      return candidate;
    }
  }
  return extreme;
}

/**
 * 计算带透明度的非当前行可读色：先按透明度与背景合成，再校验合成色对比度。
 * 极端色在给定透明度下仍不达标时，逐步提高透明度，保证结果一定可读。
 */
function resolveIdleColor(
  preferred: string,
  background: string,
  initialOpacity: number,
): { color: string; opacity: number; contrast: number } {
  const bg = normalizeHex(background) ?? '#FFFFFF';
  const extreme = highContrastExtreme(bg);
  const fg = normalizeHex(preferred) ?? extreme;
  let opacity = clamp(initialOpacity, LYRIC_IDLE_MIN_OPACITY, 1);

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const adjusted = ensureReadableColor(fg, bg, LYRIC_IDLE_CONTRAST / opacity);
    const blended = mixHex(bg, adjusted, opacity);
    const contrast = contrastRatio(blended, bg);
    if (contrast >= LYRIC_IDLE_CONTRAST) {
      return { color: adjusted, opacity, contrast };
    }
    opacity = clamp(opacity + 0.05, LYRIC_IDLE_MIN_OPACITY, 1);
  }
  const finalBlend = mixHex(bg, extreme, opacity);
  return {
    color: extreme,
    opacity,
    contrast: contrastRatio(finalBlend, bg),
  };
}

/** 解析一套舞台在指定背景下的歌词配色。 */
export function resolveLyricTone(input: LyricToneInput): LyricTone {
  const bg = normalizeHex(input.background) ?? '#FFFFFF';
  const user = input.userColor ? normalizeHex(input.userColor) : null;
  const activeBase = normalizeHex(input.activeBase) ?? '#201B17';
  const idleBase = normalizeHex(input.idleBase) ?? activeBase;
  const active = ensureReadableColor(
    user ?? activeBase,
    bg,
    LYRIC_ACTIVE_CONTRAST,
  );
  const idle = resolveIdleColor(
    user ?? idleBase,
    bg,
    input.idleOpacity ?? LYRIC_IDLE_DEFAULT_OPACITY,
  );
  return {
    active,
    idle: idle.color,
    idleOpacity: idle.opacity,
    glow: withAlpha(active, 0.35),
    activeContrast: contrastRatio(active, bg),
    idleContrast: idle.contrast,
  };
}

/**
 * 由封面主色与舞台基调推导歌词区背景近似色。
 * 与 CoverAmbientBackground 的混色方向保持一致：浅色舞台向白洗底，深色舞台向暗色压底。
 */
export function stageLyricBackground(
  coverColor: string | null | undefined,
  fallback: string,
  tone: 'light' | 'dark',
): string {
  const cover = coverColor ? normalizeHex(coverColor) : null;
  if (!cover) {
    return fallback;
  }
  if (tone === 'light') {
    return mixHex(mixHex(cover, '#FFFFFF', 0.68), fallback, 0.28);
  }
  return mixHex(mixHex(cover, '#0A0718', 0.38), fallback, 0.3);
}

/** 背景是浅色还是深色，供舞台决定辅助文字方向。 */
export function isLightBackground(background: string): boolean {
  return relativeLuminance(normalizeHex(background) ?? '#FFFFFF') > 0.45;
}
