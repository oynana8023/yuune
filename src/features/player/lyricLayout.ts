/**
 * 歌词排版的黄金比例工具：字号、行距、透明度与沉浸模式的自适应尺寸。
 * 四个舞台（薄荷 / 杂志 / 玻璃 / 圆盘）的竖版、普通横版、沉浸模式共用。
 *
 * v0.88.0：统一字号基准与窗口高度约束，消除「同 100% 字号各舞台不一致」、
 * 「沉浸模式突然放大」、「圆盘左右留白过大导致压缩换行」与「歌词穿模」。
 */

export const LYRIC_GOLDEN = 0.618;
/** 圆盘舞台整块歌词绕竖轴向左倾斜的角度（度）。 */
export const LYRIC_TILT_DEG = 60;
/** 倾斜后水平投影按 cos 压缩，用 scaleX 反补偿，视觉字号不变小。 */
export const LYRIC_TILT_SCALE = 1 / Math.cos((LYRIC_TILT_DEG * Math.PI) / 180);
/**
 * 透视距离：900 在 60° + scaleX(2) 下会让近端（右）放大、远端（左）压缩，
 * 视觉重心明显右偏且右侧贴边/出界；提高到 2400 保留立体倾斜感的同时显著减弱畸变。
 */
export const LYRIC_TILT_PERSPECTIVE = 2400;

/** 四套舞台在 100% 字号下的统一基准（dp）。 */
export const STAGE_LYRIC_BASE = 26;
/** 矮屏（compact）在 100% 字号下的统一基准（dp）。 */
export const STAGE_LYRIC_COMPACT_BASE = 23;
/** 沉浸模式相对普通模式的受控提升倍率，不再跳变到 60dp 以上。 */
export const LYRIC_IMMERSIVE_BOOST = 1.12;
/** 用户字号倍率允许区间（与设置面板 80% ~ 150% 一致）。 */
export const LYRIC_SCALE_MIN = 0.8;
export const LYRIC_SCALE_MAX = 1.5;
/** 字号硬边界。 */
export const LYRIC_MIN_FONT = 14;
export const LYRIC_MAX_FONT = 38;
/** 圆盘倾斜块的目标投影占比：充分利用可用宽，不再按 0.618 二次收窄。 */
export const KINETIC_PROJECT_RATIO = 0.96;
/** 单行自适应字号相对基准的最小保留比例。 */
export const LYRIC_FIT_MIN_RATIO = 0.58;
/** 歌词文本块最大宽度上限（dp）。 */
export const LYRIC_BLOCK_MAX_WIDTH = 760;
/** 可见行数上限：行数按视口高度自适应增长时的硬边界（奇数）。 */
export const LYRIC_MAX_WINDOW_LINES = 21;
/** 沉浸模式控件自动隐藏延时（ms），竖屏与横屏共用同一交互。 */
export const IMMERSIVE_CHROME_HIDE_MS = 3500;

export interface KineticTiltMetrics {
  /** 倾斜块逻辑宽度（dp），文本字号按此宽度自适应。 */
  contentWidth: number;
  /** 屏幕空间的水平补偿（负值，向左），把倾斜后的视觉中心拉回正中。 */
  offsetX: number;
  /** 倾斜后的屏幕投影总宽（dp）。 */
  projectedWidth: number;
  /** 透视距离。 */
  perspective: number;
}

/**
 * 圆盘绕竖轴向左倾斜 60° 后的几何补偿。
 *
 * RN（Android）按 transform 数组顺序左乘矩阵：[perspective(D), rotateY(-θ), scaleX(S)]
 * 等价于对点先 scaleX(S = 1/cosθ)，再 rotateY(-θ)，最后做透视除法：
 *   x' = x,  z' = x·tanθ,  x_proj = x / (1 - a·x),  a = tanθ / D
 * 右侧 x>0 被放大、左侧 x<0 被压缩，投影宽 = W / (1 - (aW/2)²)，
 * 视觉中心偏右 = -offsetX。
 *
 * 按目标占比反解内容宽度 W，使投影宽恰为 availableWidth × ratio，
 * 并给出精确居中平移量。默认保留黄金比例以兼容既有调用；圆盘舞台显式使用
 * KINETIC_PROJECT_RATIO 以充分利用可用宽。
 */
export function computeKineticTilt(
  availableWidth: number,
  ratio = LYRIC_GOLDEN,
): KineticTiltMetrics {
  const available = Math.max(160, availableWidth);
  const r = clampNumber(ratio, 0.4, 0.98);
  const theta = (LYRIC_TILT_DEG * Math.PI) / 180;
  const a = Math.tan(theta) / LYRIC_TILT_PERSPECTIVE;
  const target = available * r;
  // 解 (target·a²/4)·W² + W - target = 0 的正根
  const q = (target * a * a) / 4;
  const contentWidth =
    q > 0 ? (Math.sqrt(1 + 4 * q * target) - 1) / (2 * q) : target;
  const half = (a * contentWidth) / 2;
  const denom = Math.max(0.2, 1 - half * half);
  const projectedWidth = contentWidth / denom;
  const centerShift = ((a * contentWidth * contentWidth) / 4) / denom;
  return {
    contentWidth,
    offsetX: -centerShift,
    projectedWidth,
    perspective: LYRIC_TILT_PERSPECTIVE,
  };
}

export function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** 距离当前行 d 行的字号倍率：1 / .618 / .382 / .236 */
export function lyricDistanceScale(distance: number): number {
  const d = Math.abs(distance);
  if (d <= 0) {
    return 1;
  }
  if (d === 1) {
    return LYRIC_GOLDEN;
  }
  if (d === 2) {
    return LYRIC_GOLDEN * LYRIC_GOLDEN;
  }
  return LYRIC_GOLDEN ** 3;
}

/** 距离当前行 d 行的透明度（下限 0.14，保证非当前行仍可见）。 */
export function lyricDistanceOpacity(distance: number): number {
  const d = Math.abs(distance);
  if (d <= 0) {
    return 1;
  }
  if (d === 1) {
    return 0.72;
  }
  if (d === 2) {
    return 0.52;
  }
  return 0.38;
}

/** 行与行之间的间距：当前行到邻近行 .382A，再往外 .236A。 */
export function lyricLineGap(base: number, distance: number): number {
  return base * (Math.abs(distance) <= 1 ? 0.382 : 0.236);
}

/** 行高倍率：当前行 1.28，邻近 1.45，远处 1.5。 */
export function lyricLineHeightFactor(distance: number): number {
  const d = Math.abs(distance);
  if (d <= 0) {
    return 1.28;
  }
  if (d === 1) {
    return 1.45;
  }
  return 1.5;
}

/** 按东亚全角 = 1、其余 = 0.56 估算一行文本的横向字宽单位。 */
export function stageUnits(text: string): number {
  let units = 0;
  for (const char of text) {
    units += /[\u2e80-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]/.test(
      char,
    )
      ? 1
      : 0.56;
  }
  return Math.max(units, 1);
}

/**
 * 单行优先的字号自适应：先把长句压到能在一行内放下，
 * 只有超过 minRatio 下限才允许折行，避免动辄折成 2~3 行。
 */
export function fitLyricLineFont(
  text: string,
  base: number,
  maxWidth: number,
  minRatio = LYRIC_FIT_MIN_RATIO,
): number {
  const width = Math.max(80, maxWidth);
  const floor = Math.max(LYRIC_MIN_FONT, Math.round(base * minRatio));
  const fit = Math.floor(width / stageUnits(text));
  return Math.max(floor, Math.min(Math.round(base), fit));
}

/** 四套舞台在 100% 字号下的统一基准字号。 */
export function stageLyricBase(
  compact: boolean,
  immersive: boolean,
  lyricScale = 1,
): number {
  const base = compact ? STAGE_LYRIC_COMPACT_BASE : STAGE_LYRIC_BASE;
  const scale = clampNumber(lyricScale, LYRIC_SCALE_MIN, LYRIC_SCALE_MAX);
  return clampNumber(
    Math.round(base * (immersive ? LYRIC_IMMERSIVE_BOOST : 1) * scale),
    LYRIC_MIN_FONT,
    LYRIC_MAX_FONT,
  );
}

/**
 * 歌词窗口的保守高度：每行按最多 2 行文本的 1.5 倍行高预留，
 * 再加黄金比例行距。用于反推最大字号，保证整块不会溢出视口。
 * 远处行受字号硬下限约束（渲染时实际行高被托底到 LYRIC_MIN_FONT），
 * 估算必须使用同样的托底，否则行数很多时会低估真实高度。
 */
export function computeLyricWindowHeight(
  fontSize: number,
  lineCount: number,
): number {
  if (lineCount <= 0) {
    return 0;
  }
  const radius = Math.floor((lineCount - 1) / 2);
  let total = 0;
  for (let d = -radius; d <= radius; d += 1) {
    const dist = Math.abs(d);
    const rowFont = Math.max(fontSize * lyricDistanceScale(dist), LYRIC_MIN_FONT);
    const row = rowFont * lyricLineHeightFactor(dist) * 1.5;
    const gap = d === -radius ? 0 : lyricLineGap(fontSize, dist);
    total += row + gap;
  }
  return total;
}

export interface StageLyricMetrics {
  /** 当前行字号（dp，已含用户字号倍率与高度约束）。 */
  fontSize: number;
  /** 可见行数（奇数 3 / 5 / 7）。 */
  lineCount: number;
  /** 文本块宽（居中，占可用宽 94%，上限 760）。 */
  blockWidth: number;
  /** 整块歌词保守高度。 */
  totalHeight: number;
}

/**
 * 统一计算任意舞台、任意模式下的字号、行数与块宽。
 *
 * v0.89.0：字号保持统一基准（不因行数压缩），可见行数按视口高度自适应
 * 填满上下空间——不再固定 5 / 7 行导致的大块留白；极矮视口才逐步压字号
 * 保证最少的 3 行放得下。
 */
export function computeStageLyricMetrics(input: {
  width: number;
  height: number;
  lyricScale?: number;
  compact: boolean;
  immersive: boolean;
}): StageLyricMetrics {
  const width = Math.max(160, input.width);
  const height = Math.max(120, input.height);
  const ratio = input.immersive ? 0.94 : 0.92;
  const blockWidth = Math.max(
    160,
    Math.min(width * ratio, LYRIC_BLOCK_MAX_WIDTH),
  );
  let fontSize = stageLyricBase(
    input.compact,
    input.immersive,
    input.lyricScale ?? 1,
  );
  // 极矮视口：先保证最少的 3 行放得下，再谈填满
  while (
    fontSize > LYRIC_MIN_FONT &&
    computeLyricWindowHeight(fontSize, 3) > height
  ) {
    fontSize -= 1;
  }
  // 行数自适应：字号不动，用奇数行数把视口填满，上下只留自然呼吸
  let lineCount = 3;
  while (
    lineCount + 2 <= LYRIC_MAX_WINDOW_LINES &&
    computeLyricWindowHeight(fontSize, lineCount + 2) <= height
  ) {
    lineCount += 2;
  }
  return {
    fontSize,
    lineCount,
    blockWidth,
    totalHeight: computeLyricWindowHeight(fontSize, lineCount),
  };
}

export interface ImmersiveLyricMetrics {
  /** 当前行字号（dp，已含用户字号倍率）。 */
  fontSize: number;
  /** 可见行数（奇数 3 / 5 / 7）。 */
  lineCount: number;
  /** 上下呼吸区高度。 */
  breathing: number;
  /** 文本块宽（居中，占可用宽 94%，上限 760）。 */
  blockWidth: number;
  compact: boolean;
}

/**
 * 沉浸模式歌词尺寸：统一基准 + 高度约束，保证 3 / 5 / 7…行加上下呼吸区
 * 落在安全区内，且与普通模式之间只有受控的 12% 提升。
 * 行数随视口高度自适应填满（v0.89.0），呼吸区从可用高度中预留。
 */
export function computeImmersiveLyrics(input: {
  width: number;
  height: number;
  lyricScale?: number;
}): ImmersiveLyricMetrics {
  const height = Math.max(120, input.height);
  const compact = height < 520;
  const breathing = clampNumber(height * 0.06, 14, 40);
  const metrics = computeStageLyricMetrics({
    width: input.width,
    height: Math.max(120, height - breathing * 2),
    lyricScale: input.lyricScale,
    compact,
    immersive: true,
  });
  return {
    fontSize: metrics.fontSize,
    lineCount: metrics.lineCount,
    breathing,
    blockWidth: metrics.blockWidth,
    compact,
  };
}

/** 竖屏歌词视口预留：顶栏、歌名、底部播控均不参与歌词区高度。 */
export function computePortraitLyricViewport(input: {
  screenHeight: number;
  insetTop: number;
  insetBottom: number;
  hasHeader: boolean;
  immersive: boolean;
  /** 沉浸模式顶栏与播控已隐藏：歌词只留安全区加小呼吸距，铺满全屏。 */
  chromeHidden?: boolean;
}): { topReserve: number; bottomReserve: number; height: number } {
  if (input.immersive && input.chromeHidden) {
    const topReserve = input.insetTop + 14;
    const bottomReserve = input.insetBottom + 14;
    return {
      topReserve,
      bottomReserve,
      height: Math.max(140, input.screenHeight - topReserve - bottomReserve),
    };
  }
  const topReserve =
    input.insetTop +
    52 +
    (input.hasHeader ? 76 : 0) +
    (input.immersive ? 12 : 8);
  const bottomReserve =
    input.insetBottom + 124 + (input.immersive ? 12 : 8);
  return {
    topReserve,
    bottomReserve,
    height: Math.max(140, input.screenHeight - topReserve - bottomReserve),
  };
}
