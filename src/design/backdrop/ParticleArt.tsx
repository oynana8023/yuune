import React, { useId } from 'react';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

/**
 * 共享的精致矢量粒子元件（背景与卡片复用，保证两者造型与方向完全一致）。
 * 所有渐变 stopColor 一律用纯 HEX + stopOpacity：安卓 react-native-svg 不解析 rgba()。
 */
function useArtId() {
  return useId().replace(/[^a-zA-Z0-9]/g, '');
}

/** 六角雪晶：主枝 + 侧枝 + 中心星点 */
const FLAKE_PATH =
  'M0 -9 L0 9 M-7.8 -4.5 L7.8 4.5 M-7.8 4.5 L7.8 -4.5 ' +
  'M-3.4 -4.4 L-2 -5.9 M-3.4 -4.4 L-1.3 -8 M3.4 -4.4 L2 -5.9 M3.4 -4.4 L1.3 -8 ' +
  'M-3.4 4.4 L-2 5.9 M-3.4 4.4 L-1.3 8 M3.4 4.4 L2 5.9 M3.4 4.4 L1.3 8 ' +
  'M-5.9 -3.4 L-4.4 -2 M-8 -1.3 L-5.9 -3.4 M-5.9 3.4 L-4.4 2 M-8 1.3 L-5.9 3.4 ' +
  'M5.9 -3.4 L4.4 -2 M8 -1.3 L5.9 -3.4 M5.9 3.4 L4.4 2 M8 1.3 L5.9 3.4';

/** 五裂枫叶（带锯齿与叶柄） */
const LEAF_PATH =
  'M0 -42 C4 -33 9 -27 16 -21 L33 -30 C30 -15 27 -6 25 3 L45 -2 ' +
  'C34 11 26 19 19 27 L37 41 C24 37 12 36 5 36 L3 47 L-3 47 L-5 36 ' +
  'C-12 36 -24 37 -37 41 L-19 27 C-26 19 -34 11 -45 -2 L-25 3 ' +
  'C-27 -6 -30 -15 -33 -30 L-16 -21 C-9 -27 -4 -33 0 -42 Z';
const LEAF_VEIN =
  'M0 36 L0 -30 M0 12 L-22 -6 M0 12 L22 -6 M0 24 L-15 30 M0 24 L15 30';

/** 樱花瓣（顶端带小缺口） */
const PETAL_PATH =
  'M0 -23 C7 -21 14 -16 17 -7 C19 2 14 13 6 20 C3 23 -3 23 -6 20 ' +
  'C-14 13 -19 2 -17 -7 C-14 -16 -7 -21 -2 -23 L0 -19 L2 -23 Z';

export function SnowflakeArt({
  color,
  size,
}: {
  color: string;
  size: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="-11 -11 22 22">
      <Circle cx={0} cy={0} r={2.2} fill={color} opacity={0.32} />
      <Path
        d={FLAKE_PATH}
        stroke={color}
        strokeWidth={1.15}
        strokeLinecap="round"
        fill="none"
      />
    </Svg>
  );
}

export function MapleArt({
  color,
  size,
  vein,
}: {
  color: string;
  size: number;
  vein: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="-50 -50 100 100">
      <Path d={LEAF_PATH} fill={color} />
      <Path
        d={LEAF_VEIN}
        stroke={vein}
        strokeWidth={1.6}
        strokeLinecap="round"
        fill="none"
        opacity={0.4}
      />
    </Svg>
  );
}

export function PetalArt({
  color,
  size,
}: {
  color: string;
  size: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="-26 -26 52 52">
      <Path d={PETAL_PATH} fill={color} />
      <Path
        d="M0 -16 Q2 0 0 16"
        stroke="#FFFFFF"
        strokeWidth={1.2}
        strokeLinecap="round"
        fill="none"
        opacity={0.32}
      />
    </Svg>
  );
}

/**
 * 精致流星：从左向右延伸的拖尾，头部在右端（x = width）；
 * 组件统一朝左下（↙）运动并旋转 180-angle 度，与全局/卡片方向严格一致。
 * 结构：柔光外层 + 亮核心 + 头部光晕 + 十字星芒 + 尾迹星尘。
 */
export function MeteorArt({
  length,
  height = 18,
  dark,
  compact = false,
}: {
  length: number;
  height?: number;
  dark: boolean;
  compact?: boolean;
}) {
  const id = useArtId();
  const head = dark ? '#FFFFFF' : '#FFF9E8';
  const core = dark ? '#DCE8FF' : '#FFE9BE';
  const halo = dark ? '#9FC0FF' : '#FFD49A';
  const h = height;
  const cy = h / 2;
  const headX = length - 5;
  const dust = compact ? 2 : 4;
  return (
    <Svg width={length} height={h} viewBox={`0 0 ${length} ${h}`}>
      <Defs>
        <LinearGradient id={`${id}glow`} x1="0%" y1="0%" x2="100%" y2="0%">
          <Stop offset="0" stopColor={halo} stopOpacity="0" />
          <Stop offset="0.55" stopColor={halo} stopOpacity="0.16" />
          <Stop offset="0.9" stopColor={halo} stopOpacity="0.42" />
          <Stop offset="1" stopColor={head} stopOpacity="0" />
        </LinearGradient>
        <LinearGradient id={`${id}core`} x1="0%" y1="0%" x2="100%" y2="0%">
          <Stop offset="0" stopColor={core} stopOpacity="0" />
          <Stop offset="0.45" stopColor={core} stopOpacity="0.35" />
          <Stop offset="0.88" stopColor={head} stopOpacity="0.95" />
          <Stop offset="1" stopColor={head} stopOpacity="0.2" />
        </LinearGradient>
        <RadialGradient id={`${id}halo`} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={head} stopOpacity="0.9" />
          <Stop offset="0.35" stopColor={halo} stopOpacity="0.42" />
          <Stop offset="1" stopColor={halo} stopOpacity="0" />
        </RadialGradient>
        <LinearGradient id={`${id}flareH`} x1="0%" y1="0%" x2="100%" y2="0%">
          <Stop offset="0" stopColor={head} stopOpacity="0" />
          <Stop offset="0.5" stopColor={head} stopOpacity="0.75" />
          <Stop offset="1" stopColor={head} stopOpacity="0" />
        </LinearGradient>
        <LinearGradient id={`${id}flareV`} x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0" stopColor={head} stopOpacity="0" />
          <Stop offset="0.5" stopColor={head} stopOpacity="0.7" />
          <Stop offset="1" stopColor={head} stopOpacity="0" />
        </LinearGradient>
      </Defs>
      {/* 柔光外层 */}
      <Rect
        x={0}
        y={cy - (compact ? 3 : 4.6)}
        width={headX}
        height={compact ? 6 : 9.2}
        rx={compact ? 3 : 4.6}
        fill={`url(#${id}glow)`}
      />
      {/* 细亮核心 */}
      <Rect
        x={length * 0.14}
        y={cy - (compact ? 0.8 : 1.2)}
        width={headX - length * 0.14}
        height={compact ? 1.6 : 2.4}
        rx={compact ? 0.8 : 1.2}
        fill={`url(#${id}core)`}
      />
      {/* 头部光晕与核心 */}
      <Circle
        cx={headX}
        cy={cy}
        r={compact ? 6 : 9}
        fill={`url(#${id}halo)`}
      />
      {/* 十字星芒 */}
      <Rect
        x={headX - (compact ? 9 : 14)}
        y={cy - 0.5}
        width={compact ? 18 : 28}
        height={1}
        rx={0.5}
        fill={`url(#${id}flareH)`}
      />
      <Rect
        x={headX - 0.5}
        y={cy - (compact ? 6 : 8)}
        width={1}
        height={compact ? 12 : 16}
        rx={0.5}
        fill={`url(#${id}flareV)`}
      />
      <Circle cx={headX} cy={cy} r={compact ? 1.5 : 2.2} fill={head} />
      {/* 尾迹星尘 */}
      {Array.from({ length: dust }).map((_, i) => {
        const t = 0.22 + i * 0.16;
        return (
          <Circle
            key={i}
            cx={length * t}
            cy={cy + (i % 2 ? 1.4 : -1.2)}
            r={compact ? 0.7 : 1}
            fill={core}
            opacity={0.18 + i * 0.12}
          />
        );
      })}
    </Svg>
  );
}

/**
 * 精致萤火虫：柔和外光晕 + 呼吸内核 + 虫体 + 半透明双翅 + 尾光点。
 * size 为整体光晕直径。
 */
export function FireflyArt({
  size,
  dark,
  compact = false,
}: {
  size: number;
  dark: boolean;
  compact?: boolean;
}) {
  const id = useArtId();
  const haloColor = dark ? '#D6F58C' : '#FFCF6B';
  const coreColor = dark ? '#F6FFD0' : '#FFF0B8';
  const bodyColor = dark ? '#3A4A38' : '#6E6348';
  const wingColor = dark ? '#E6F4D6' : '#FFF6E0';
  const cx = size / 2;
  const cy = size / 2;
  const bodyRx = Math.max(1.2, size * (compact ? 0.055 : 0.06));
  const bodyRy = Math.max(2.2, size * (compact ? 0.11 : 0.12));
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <Defs>
        <RadialGradient id={`${id}halo`} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={coreColor} stopOpacity="0.75" />
          <Stop offset="0.32" stopColor={haloColor} stopOpacity="0.34" />
          <Stop offset="0.7" stopColor={haloColor} stopOpacity="0.1" />
          <Stop offset="1" stopColor={haloColor} stopOpacity="0" />
        </RadialGradient>
        <RadialGradient id={`${id}tail`} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={haloColor} stopOpacity="0.45" />
          <Stop offset="1" stopColor={haloColor} stopOpacity="0" />
        </RadialGradient>
      </Defs>
      {/* 柔光光晕 */}
      <Circle cx={cx} cy={cy} r={cx} fill={`url(#${id}halo)`} />
      {/* 尾光点 */}
      {!compact ? (
        <>
          <Circle
            cx={cx - size * 0.16}
            cy={cy + size * 0.16}
            r={size * 0.08}
            fill={`url(#${id}tail)`}
          />
          <Circle
            cx={cx - size * 0.28}
            cy={cy + size * 0.27}
            r={size * 0.05}
            fill={`url(#${id}tail)`}
          />
        </>
      ) : null}
      {/* 虫体与发光腹部 */}
      <Ellipse
        cx={cx}
        cy={cy}
        rx={bodyRx}
        ry={bodyRy}
        fill={bodyColor}
        opacity={0.85}
      />
      <Circle
        cx={cx}
        cy={cy + bodyRy * 0.55}
        r={Math.max(1.4, size * 0.085)}
        fill={coreColor}
      />
      {/* 半透明双翅 */}
      <Ellipse
        cx={cx - bodyRx * 2.2}
        cy={cy - bodyRy * 0.35}
        rx={bodyRx * 2}
        ry={bodyRy * 0.7}
        fill={wingColor}
        opacity={0.42}
        transform={`rotate(-28 ${cx} ${cy})`}
      />
      <Ellipse
        cx={cx + bodyRx * 2.2}
        cy={cy - bodyRy * 0.35}
        rx={bodyRx * 2}
        ry={bodyRy * 0.7}
        fill={wingColor}
        opacity={0.42}
        transform={`rotate(28 ${cx} ${cy})`}
      />
    </Svg>
  );
}

/**
 * 精致雨丝：上端渐隐、下端清亮的渐变雨线（细长 SVG，旋转实现斜雨）。
 */
export function RainStreakArt({
  width,
  height,
  dark,
  near,
}: {
  width: number;
  height: number;
  dark: boolean;
  near: boolean;
}) {
  const id = useArtId();
  const color = dark ? '#CFE3FF' : '#7D9BB8';
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <Defs>
        <LinearGradient id={`${id}r`} x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0" stopColor={color} stopOpacity="0" />
          <Stop offset="0.45" stopColor={color} stopOpacity={near ? 0.55 : 0.3} />
          <Stop offset="1" stopColor={color} stopOpacity={near ? 0.95 : 0.6} />
        </LinearGradient>
      </Defs>
      <Rect
        x={0}
        y={0}
        width={width}
        height={height}
        rx={width / 2}
        fill={`url(#${id}r)`}
      />
      {near ? (
        <Circle
          cx={width / 2}
          cy={height - width / 2}
          r={width * 0.75}
          fill="#FFFFFF"
          opacity={0.55}
        />
      ) : null}
    </Svg>
  );
}
