/**
 * 歌词排版的黄金比例工具：字号、行距、透明度与沉浸模式的自适应尺寸。
 * 四个舞台（薄荷 / 杂志 / 玻璃 / 圆盘）的竖版、普通横版、沉浸模式共用。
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
 * 按黄金比例反解内容宽度 W，使投影宽恰为 availableWidth × ratio，
 * 左右自然各留 (1 - ratio)/2 的呼吸距，并给出精确居中平移量。
 */
export function computeKineticTilt(
  availableWidth: number,
  ratio = LYRIC_GOLDEN,
): KineticTiltMetrics {
  const available = Math.max(160, availableWidth);
  const r = clampNumber(ratio, 0.4, 0.9);
  const theta = (LYRIC_TILT_DEG * Math.PI) / 180;
  const a = Math.tan(theta) / LYRIC_TILT_PERSPECTIVE;
  const target = available * r;
  // 解 (target·a²/4)·W² + W - target = 0 的正根
  const q = (target * a * a) / 4;
  const contentWidth =
    q > 0 ? (Math.sqrt(1 + 4 * q * target) - 1) / (2 * q) : target;
  const half = a * contentWidth / 2;
  const denom = Math.max(0.2, 1 - half * half);
  const projectedWidth = contentWidth / denom;
  const centerShift = (a * contentWidth * contentWidth) / 4 / denom;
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

/** 距离当前行 d 行的透明度。 */
export function lyricDistanceOpacity(distance: number): number {
  const d = Math.abs(distance);
  if (d <= 0) {
    return 1;
  }
  if (d === 1) {
    return 0.55;
  }
  if (d === 2) {
    return 0.28;
  }
  return 0.14;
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

export interface ImmersiveLyricMetrics {
  /** 当前行字号（dp，已含用户字号倍率）。 */
  fontSize: number;
  /** 可见行数（奇数 3 / 5 / 7）。 */
  lineCount: number;
  /** 上下呼吸区高度。 */
  breathing: number;
  /** 文本块宽（居中，占可用宽 72%，上限 760）。 */
  blockWidth: number;
  compact: boolean;
}

/**
 * 沉浸模式歌词尺寸：以安全区可用高度为基准，按黄金比例梯度反推字号，
 * 保证 3 / 5 / 7 行加上下呼吸区正好落在安全区内。
 */
export function computeImmersiveLyrics(input: {
  width: number;
  height: number;
  lyricScale?: number;
}): ImmersiveLyricMetrics {
  const width = Math.max(160, input.width);
  const height = Math.max(120, input.height);
  const scale = input.lyricScale ?? 1;
  const breathing = clampNumber(height * 0.06, 14, 40);
  const lineCount = height >= 520 ? 7 : height >= 300 ? 5 : 3;
  // 当前行字号为 1 时，整块歌词（含黄金比例行高与行距）占用的高度系数
  const blockFactor = lineCount === 7 ? 6.478 : lineCount === 5 ? 5.454 : 3.836;
  const maxFont = (height - breathing * 2) / blockFactor;
  const target =
    clampNumber(
      height * (lineCount === 7 ? 0.16 : lineCount === 5 ? 0.132 : 0.2),
      24,
      lineCount === 7 ? 72 : 46,
    ) * scale;
  const fontSize = Math.max(16, Math.min(maxFont, target));
  const blockWidth = Math.max(120, Math.min(width * 0.72, 760));
  return {
    fontSize,
    lineCount,
    breathing,
    blockWidth,
    compact: height < 520,
  };
}
