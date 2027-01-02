import React, { useId, useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Easing,
  Image,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, {
  Defs,
  LinearGradient as SvgLinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';
import { mixHex } from '../../design/color';
import { Cover } from '../../design/components/Cover';
import { motionEnabled } from '../../design/motion';
import { useTheme } from '../../design/theme';
import { useCoverDominantColor } from './stageHooks';

export function VerticalGradient({
  from,
  to,
  style,
}: {
  from: string;
  to: string;
  style?: StyleProp<ViewStyle>;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const gradientId = `vg-${uid}`;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <SvgLinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={from} />
            <Stop offset="1" stopColor={to} />
          </SvgLinearGradient>
        </Defs>
        <Rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill={`url(#${gradientId})`}
        />
      </Svg>
    </View>
  );
}

/**
 * 封面氛围背景：整屏铺满「当前封面主色 + 模糊封面图」的朦胧背景。
 * v0.31.2：修复"只看到渐变、看不到封面图"——大幅降低模糊半径、放大封面、
 * 提高封面不透明度、降低渐变遮挡，让封面影像清晰透出，同时保证文字可读。
 * - tone='light'：浅色舞台（深字），主色调亮，保证文字可读；
 * - tone='dark'：深色舞台（浅字），主色调暗，保证文字可读。
 */
export function CoverAmbientBackground({
  artworkUri,
  tone,
  fallbackFrom,
  fallbackTo,
  blur = 18,
}: {
  artworkUri?: string;
  tone: 'light' | 'dark';
  fallbackFrom: string;
  fallbackTo: string;
  blur?: number;
}) {
  const coverColor = useCoverDominantColor(artworkUri);

  // v0.31.2：模糊半径由用户在播放页设置面板调节（0~48）；0 表示不模糊，封面清晰
  const safeBlur = Math.min(Math.max(blur, 0), 48);

  let from = fallbackFrom;
  let to = fallbackTo;
  if (coverColor) {
    // 调色更克制：让封面本身的色彩和影像透出来，而不是被高光渐变盖住
    from = tone === 'light'
      ? mixHex(coverColor, '#FFFFFF', 0.62)
      : mixHex(coverColor, '#0A0718', 0.24);
    to = tone === 'light'
      ? mixHex(coverColor, '#FFFFFF', 0.78)
      : mixHex(coverColor, '#05030D', 0.4);
  }

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {artworkUri ? (
        <Image
          source={{ uri: artworkUri }}
          resizeMode="cover"
          blurRadius={safeBlur}
          style={[
            StyleSheet.absoluteFill,
            {
              // 放大补偿高斯模糊的边缘收缩，避免四周露出底色；提高不透明度让封面可见
              transform: [{ scale: 1.35 }],
              opacity: tone === 'light' ? 0.95 : 0.9,
            },
          ]}
        />
      ) : null}
      {/* 半透明渐变：轻薄盖一层，保证文字可读的同时封面影像清晰透出 */}
      <VerticalGradient
        from={from}
        to={to}
        style={{ opacity: artworkUri ? (tone === 'light' ? 0.36 : 0.3) : 1 }}
      />
    </View>
  );
}

/** 从全透明过渡到主题色的纵向渐变，用于封面柔化衔接。 */
export function AlphaFade({
  color,
  style,
}: {
  color: string;
  style?: StyleProp<ViewStyle>;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const gradientId = `af-${uid}`;
  return (
    <View pointerEvents="none" style={style}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <SvgLinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity="0" />
            <Stop offset="1" stopColor={color} stopOpacity="1" />
          </SvgLinearGradient>
        </Defs>
        <Rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill={`url(#${gradientId})`}
        />
      </Svg>
    </View>
  );
}

/** 用多层低透明同心圆模拟柔光球，避免硬边圆形色块。 */
export function GlowOrb({
  color,
  size,
  opacity = 0.4,
  style,
}: {
  color: string;
  size: number;
  opacity?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const layers = 9;
  return (
    <View pointerEvents="none" style={[{ width: size, height: size }, style]}>
      {Array.from({ length: layers }).map((_, index) => {
        const scale = 1 - index / layers;
        return (
          <View
            key={index}
            style={{
              position: 'absolute',
              width: size * scale,
              height: size * scale,
              borderRadius: size,
              backgroundColor: color,
              opacity: (opacity * 0.55) / layers,
              top: (size - size * scale) / 2,
              left: (size - size * scale) / 2,
            }}
          />
        );
      })}
    </View>
  );
}

/** 参考液态玻璃封面的多彩频谱柱：青 → 紫 → 粉渐变，播放时律动。 */
export function SpectrumBars({
  playing,
  count = 27,
  height = 22,
}: {
  playing: boolean;
  count?: number;
  height?: number;
}) {
  const { reducedMotion } = useTheme();
  const values = useRef(
    Array.from({ length: count }, () => new Animated.Value(0.7)),
  ).current;
  const animate = playing && motionEnabled(reducedMotion);

  useEffect(() => {
    if (!animate) {
      values.forEach((value, index) => {
        const envelope =
          0.45 + 0.4 * Math.sin(((index + 1) / (count + 1)) * Math.PI);
        value.setValue(envelope);
      });
      return;
    }
    const loops = values.map((value, index) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(value, {
            toValue: 0.28 + (index % 3) * 0.08,
            duration: 320 + (index % 7) * 70,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(value, {
            toValue: 0.82 + ((index * 3) % 4) * 0.06,
            duration: 400 + (index % 5) * 80,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
      ),
    );
    loops.forEach(loop => loop.start());
    return () => {
      loops.forEach(loop => loop.stop());
    };
  }, [animate, count, values]);

  const colors = values.map((_, index) => {
    const t = index / Math.max(1, count - 1);
    return t < 0.5
      ? mixHex('#5CE1FF', '#A78BFA', t * 2)
      : mixHex('#A78BFA', '#FF7AA8', (t - 0.5) * 2);
  });

  return (
    <View style={[styles.spectrumRow, { height }]}>
      {values.map((value, index) => (
        <Animated.View
          key={index}
          style={{
            width: 2.4,
            height,
            borderRadius: 2,
            backgroundColor: colors[index],
            opacity: 0.94,
            transform: [{ scaleY: value }],
          }}
        />
      ))}
    </View>
  );
}

function buildWavePath(
  width: number,
  height: number,
  amplitude: number,
  phase: number,
  cycles: number,
): string {
  const count = 26;
  const mid = height / 2;
  const points: { x: number; y: number }[] = [];
  for (let index = 0; index <= count; index += 1) {
    const t = index / count;
    const envelope = Math.sin(Math.PI * t);
    const y =
      mid + Math.sin(t * Math.PI * 2 * cycles + phase) * amplitude * envelope;
    points.push({ x: t * width, y });
  }
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let index = 1; index < points.length; index += 1) {
    const prev = points[index - 1];
    const current = points[index];
    const dx = (current.x - prev.x) / 3;
    d += ` C ${prev.x + dx} ${prev.y}, ${current.x - dx} ${current.y}, ${
      current.x
    } ${current.y}`;
  }
  return d;
}

/** 液态玻璃底部的发光呼吸声波。 */
export function NeonWave({
  width,
  height = 30,
  playing,
  colorA = '#6EE7FF',
  colorB = '#FF7AD9',
}: {
  width: number;
  height?: number;
  playing: boolean;
  colorA?: string;
  colorB?: string;
}) {
  const { reducedMotion } = useTheme();
  const pulse = useRef(new Animated.Value(1)).current;
  const gradientId = `wave-${React.useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const pathA = useMemo(
    () => buildWavePath(width, height, height * 0.36, 0.4, 1.8),
    [height, width],
  );
  const pathB = useMemo(
    () => buildWavePath(width, height, height * 0.28, 2.2, 1.5),
    [height, width],
  );

  useEffect(() => {
    if (!playing || !motionEnabled(reducedMotion)) {
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.55,
          duration: 1500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [playing, pulse, reducedMotion]);

  return (
    <Animated.View style={{ width, height, opacity: pulse }}>
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <Defs>
          <SvgLinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={colorA} stopOpacity="0.15" />
            <Stop offset="0.45" stopColor={colorA} stopOpacity="0.95" />
            <Stop offset="0.72" stopColor={colorB} stopOpacity="0.95" />
            <Stop offset="1" stopColor={colorB} stopOpacity="0.15" />
          </SvgLinearGradient>
        </Defs>
        <Path
          d={pathA}
          stroke={`url(#${gradientId})`}
          strokeWidth={5}
          strokeLinecap="round"
          fill="none"
          opacity={0.26}
        />
        <Path
          d={pathA}
          stroke={`url(#${gradientId})`}
          strokeWidth={1.8}
          strokeLinecap="round"
          fill="none"
        />
        <Path
          d={pathB}
          stroke={`url(#${gradientId})`}
          strokeWidth={4}
          strokeLinecap="round"
          fill="none"
          opacity={0.18}
        />
        <Path
          d={pathB}
          stroke={`url(#${gradientId})`}
          strokeWidth={1.2}
          strokeLinecap="round"
          fill="none"
          opacity={0.75}
        />
      </Svg>
    </Animated.View>
  );
}

/** 旋转封面圆盘：只展示原始封面（等比铺满、无任何纹理叠加），持续缓慢旋转。 */
export function RotatingDisc({
  artworkUri,
  title,
  size,
  playing,
}: {
  artworkUri?: string;
  title: string;
  size: number;
  playing: boolean;
}) {
  const { reducedMotion } = useTheme();
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!playing || !motionEnabled(reducedMotion)) {
      return;
    }
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 32000,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [playing, reducedMotion, spin]);

  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <View
      pointerEvents="none"
      style={[
        styles.discShadow,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          overflow: 'hidden',
        },
      ]}
    >
      <Animated.View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          overflow: 'hidden',
          transform: [{ rotate }],
        }}
      >
        <Cover
          uri={artworkUri}
          title={title}
          size={size}
          borderRadius={size / 2}
        />
      </Animated.View>
    </View>
  );
}


const styles = StyleSheet.create({
  /* 频谱、唱片 */
  spectrumRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  discShadow: {
    backgroundColor: '#2A1B22',
    shadowColor: '#7A3248',
    shadowOpacity: 0.35,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 18 },
    elevation: 14,
  },
});
