import React, {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  Pressable,
  StyleSheet,
  Text,
  type LayoutChangeEvent,
  type StyleProp,
  type TextStyle,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import Svg, {
  Defs,
  LinearGradient as SvgLinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';
import { formatDurationLabel, formatTime } from '../../core/lyrics';
import type { LyricLine } from '../../core/types';
import { mixHex, relativeLuminance, withAlpha } from '../../design/color';
import { Cover } from '../../design/components/Cover';
import { Icon } from '../../design/components/Icon';
import { TransportIcon } from '../../design/components/TransportIcon';
import { haptic } from '../../design/haptics';
import { motionEnabled } from '../../design/motion';
import { useTheme } from '../../design/theme';
import { getDominantColor } from '../../native/bridge';
import type { PlayerLayoutProps } from './playerTypes';
import {
  computeKineticTilt,
  computePortraitLyricViewport,
  computeStageLyricMetrics,
  fitLyricLineFont,
  IMMERSIVE_CHROME_HIDE_MS,
  KINETIC_PROJECT_RATIO,
  LYRIC_TILT_DEG,
  LYRIC_TILT_SCALE,
  lyricDistanceOpacity,
  lyricDistanceScale,
  lyricLineGap,
  lyricLineHeightFactor,
} from './lyricLayout';
import {
  resolveLyricTone,
  stageLyricBackground,
  type LyricTone,
} from './lyricTone';
import { Slider } from './Slider';

/** 封面主色共享取色：背景渲染与歌词对比度校正使用同一结果，避免不同步。 */
export function useCoverDominantColor(artworkUri?: string): string | null {
  const [coverColor, setCoverColor] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setCoverColor(null);
    if (!artworkUri) {
      return () => {
        active = false;
      };
    }
    getDominantColor(artworkUri)
      .then(color => {
        if (active && color && /^#[0-9a-fA-F]{6}$/.test(color)) {
          setCoverColor(color);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [artworkUri]);
  return coverColor;
}

/** 舞台歌词配色：按实际背景色做对比度校正，自动与手动选色均保证可读。 */
export function useStageLyricTone(input: {
  artworkUri?: string;
  fallbackBackground: string;
  tone: 'light' | 'dark';
  activeBase: string;
  idleBase: string;
  userColor?: string | null;
}): LyricTone {
  const coverColor = useCoverDominantColor(input.artworkUri);
  return useMemo(
    () =>
      resolveLyricTone({
        background: stageLyricBackground(
          coverColor,
          input.fallbackBackground,
          input.tone,
        ),
        activeBase: input.activeBase,
        idleBase: input.idleBase,
        userColor: input.userColor,
      }),
    [
      coverColor,
      input.fallbackBackground,
      input.tone,
      input.activeBase,
      input.idleBase,
      input.userColor,
    ],
  );
}

/* ------------------------------------------------------------------ */
/* 共用视觉基础：渐变、柔光、频谱、霓虹波、旋转唱片、歌词行           */
/* ------------------------------------------------------------------ */

/**
 * 竖屏沉浸模式顶栏与播控自动隐藏：进入沉浸且播放中 3.5 秒后隐去，
 * 点击歌词区空白处再次唤出；暂停时保持可见，退出沉浸自动恢复。
 * 与横屏沉浸共用同一交互节奏（IMMERSIVE_CHROME_HIDE_MS）。
 */
function useImmersiveChrome(enabled: boolean, playing: boolean) {
  const [visible, setVisible] = useState(true);
  const visibleRef = useRef(true);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);
  const apply = useCallback(
    (next: boolean, autoHide: boolean) => {
      visibleRef.current = next;
      setVisible(next);
      clearTimer();
      if (next && autoHide) {
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          visibleRef.current = false;
          setVisible(false);
        }, IMMERSIVE_CHROME_HIDE_MS);
      }
    },
    [clearTimer],
  );
  useEffect(() => {
    if (!enabled) {
      apply(true, false);
      return;
    }
    apply(true, playing);
    return clearTimer;
  }, [enabled, playing, apply, clearTimer]);
  const toggle = useCallback(() => {
    apply(!visibleRef.current, playing);
  }, [apply, playing]);
  return { visible, toggle };
}

/**
 * 歌词容器实测高度：布局随沉浸控件显隐、舞台头部有无自动重排，
 * 可见行数随之自适应；未测量前用保守估算兜底，避免首帧为 0。
 */
function useMeasuredLyricHeight(fallback: number) {
  const [height, setHeight] = useState<number | null>(null);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    setHeight(event.nativeEvent.layout.height);
  }, []);
  return { height: height ?? fallback, onLayout };
}

/** 沉浸模式歌词区空白处点击层：唤出 / 隐藏顶栏与播控，歌词行点击不受影响。 */
function ImmersiveTapLayer({
  visible,
  onPress,
}: {
  visible: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={visible ? '隐藏控制栏' : '显示控制栏'}
      style={StyleSheet.absoluteFill}
      onPress={onPress}
    />
  );
}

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

/* ------------------------------------------------------------------ */
/* 歌词窗口：一套淡入位移逻辑，四种排版风格                           */
/* ------------------------------------------------------------------ */

interface LyricWindowItem {
  line: LyricLine | null;
  index: number;
}

/** 以当前行为中心取对称窗口，越界处补空行，保证当前行始终落在视觉中心。 */
function buildLyricWindow(
  lines: LyricLine[],
  safe: number,
  radius: number,
): LyricWindowItem[] {
  const items: LyricWindowItem[] = [];
  for (let index = safe - radius; index <= safe + radius; index += 1) {
    items.push({
      line: index >= 0 && index < lines.length ? lines[index] : null,
      index,
    });
  }
  return items;
}

/** 该行与上一行之间的黄金比例间距。 */
function lyricRowGap(
  base: number,
  items: LyricWindowItem[],
  position: number,
  safe: number,
): number {
  if (position === 0) {
    return 0;
  }
  const distance = Math.min(
    Math.abs(items[position].index - safe),
    Math.abs(items[position - 1].index - safe),
  );
  return lyricLineGap(base, distance);
}

/** 越界空行占位高度，与真实行保持相同节奏。 */
function lyricPlaceholderHeight(base: number, distance: number): number {
  return base * lyricDistanceScale(distance) * lyricLineHeightFactor(distance);
}

interface StageLineProps {
  text: string;
  active: boolean;
  fontSize: number;
  lineHeight: number;
  activeColor: string;
  idleColor: string;
  idleOpacity: number;
  align?: 'left' | 'center';
  activeWeight?: TextStyle['fontWeight'];
  idleWeight?: TextStyle['fontWeight'];
  italic?: boolean;
  activeGlow?: boolean;
  colorOverride?: string | null;
  lyricTone?: LyricTone | null;
  rowStyle?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  marginTop?: number;
  onPress?: () => void;
}

function StageLine({
  text,
  active,
  fontSize,
  lineHeight,
  activeColor,
  idleColor,
  idleOpacity,
  align = 'left',
  activeWeight = '800',
  idleWeight = '500',
  italic = false,
  activeGlow = false,
  colorOverride = null,
  lyricTone = null,
  rowStyle,
  textStyle,
  marginTop = 0,
  onPress,
}: StageLineProps) {
  const activeTextColor = lyricTone?.active ?? colorOverride ?? activeColor;
  const idleTextColor = lyricTone?.idle ?? colorOverride ?? idleColor;
  const effectiveIdleOpacity = lyricTone?.idleOpacity ?? idleOpacity;
  const { reducedMotion } = useTheme();
  const focus = useRef(new Animated.Value(active ? 1 : 0)).current;

  useEffect(() => {
    if (!motionEnabled(reducedMotion)) {
      focus.setValue(active ? 1 : 0);
      return;
    }
    Animated.timing(focus, {
      toValue: active ? 1 : 0,
      duration: active ? 360 : 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [active, focus, reducedMotion]);

  const translateY = focus.interpolate({
    inputRange: [0, 1],
    outputRange: [10, 0],
  });
  const scale = focus.interpolate({
    inputRange: [0, 1],
    outputRange: [0.97, 1],
  });

  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={text}
      disabled={!onPress}
      onPress={onPress}
      style={[styles.lyricRow, rowStyle, marginTop ? { marginTop } : null]}
    >
      <Animated.View
        style={{
          opacity: active ? focus : effectiveIdleOpacity,
          transform: [{ translateY }, { scale }],
          maxWidth: '100%',
        }}
      >
        <Text
          numberOfLines={2}
          style={[
            {
              fontSize: Math.round(fontSize),
              lineHeight: Math.round(lineHeight),
              textAlign: align,
              color: active ? activeTextColor : idleTextColor,
              fontWeight: active ? activeWeight : idleWeight,
              fontStyle: italic ? 'italic' : 'normal',
            },
            active && activeGlow
              ? {
                  textShadowColor: withAlpha(
                    /^#[0-9a-fA-F]{6}$/.test(activeTextColor)
                      ? activeTextColor
                      : '#FFFFFF',
                    0.45,
                  ),
                  textShadowRadius: 12,
                  textShadowOffset: { width: 0, height: 0 },
                }
              : null,
            textStyle,
          ]}
        >
          {text}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

export function MintLyrics({
  lines,
  activeIndex,
  maxWidth,
  compact,
  lyricColor = null,
  lyricScale = 1,
  lineCount,
  baseFontSize,
  immersive = false,
  viewportHeight,
  lyricTone = null,
  onPressLine,
}: {
  lines: LyricLine[];
  activeIndex: number;
  maxWidth: number;
  compact: boolean;
  lyricColor?: string | null;
  lyricScale?: number;
  lineCount?: number;
  baseFontSize?: number;
  immersive?: boolean;
  viewportHeight?: number;
  lyricTone?: LyricTone | null;
  onPressLine: (line: LyricLine) => void;
}) {
  const safe = activeIndex < 0 ? 0 : Math.min(activeIndex, lines.length - 1);
  const metrics = computeStageLyricMetrics({
    width: maxWidth,
    height: viewportHeight ?? 420,
    lyricScale,
    compact,
    immersive,
  });
  const radiusCount =
    lineCount != null
      ? Math.floor((lineCount - 1) / 2)
      : Math.floor((metrics.lineCount - 1) / 2);
  const base = baseFontSize ?? metrics.fontSize;
  const items = buildLyricWindow(lines, safe, radiusCount);
  return (
    <View style={[styles.lyricColumn, immersive ? styles.lyricCentered : null]}>
      {items.map(({ line, index }, position) => {
        const distance = Math.abs(index - safe);
        const gap = lyricRowGap(base, items, position, safe);
        if (!line) {
          return (
            <View
              key={`gap-${index}`}
              style={{
                height: lyricPlaceholderHeight(base, distance),
                marginTop: gap,
              }}
            />
          );
        }
        const active = index === safe;
        const fontSize = fitLyricLineFont(
          line.text,
          base * lyricDistanceScale(distance),
          maxWidth,
        );
        return (
          <StageLine
            key={`${index}-${line.time}`}
            text={line.text}
            active={active}
            fontSize={fontSize}
            lineHeight={fontSize * lyricLineHeightFactor(distance)}
            marginTop={gap}
            activeColor="#08766F"
            idleColor="#3E9B94"
            colorOverride={lyricColor}
            lyricTone={lyricTone}
            idleOpacity={lyricDistanceOpacity(distance)}
            align={immersive ? 'center' : 'left'}
            onPress={() => onPressLine(line)}
          />
        );
      })}
    </View>
  );
}

export function EditorialLyrics({
  lines,
  activeIndex,
  maxWidth,
  compact,
  lyricColor = null,
  lyricScale = 1,
  lineCount,
  baseFontSize,
  immersive = false,
  viewportHeight,
  lyricTone = null,
  onPressLine,
}: {
  lines: LyricLine[];
  activeIndex: number;
  maxWidth: number;
  compact: boolean;
  lyricColor?: string | null;
  lyricScale?: number;
  lineCount?: number;
  baseFontSize?: number;
  immersive?: boolean;
  viewportHeight?: number;
  lyricTone?: LyricTone | null;
  onPressLine: (line: LyricLine) => void;
}) {
  const safe = activeIndex < 0 ? 0 : Math.min(activeIndex, lines.length - 1);
  const metrics = computeStageLyricMetrics({
    width: maxWidth,
    height: viewportHeight ?? 420,
    lyricScale,
    compact,
    immersive,
  });
  const count = lineCount ?? metrics.lineCount;
  const radiusCount = Math.floor((count - 1) / 2);
  const base = baseFontSize ?? metrics.fontSize;
  const items = buildLyricWindow(lines, safe, radiusCount);
  return (
    <View style={[styles.lyricColumn, immersive ? styles.lyricCentered : null]}>
      {items.map(({ line, index }, position) => {
        const distance = Math.abs(index - safe);
        const gap = lyricRowGap(base, items, position, safe);
        if (!line) {
          return (
            <View
              key={`gap-${index}`}
              style={{
                height: lyricPlaceholderHeight(base, distance),
                marginTop: gap,
              }}
            />
          );
        }
        const active = index === safe;
        const fontSize = fitLyricLineFont(
          line.text,
          base * lyricDistanceScale(distance),
          maxWidth,
        );
        return (
          <StageLine
            key={`${index}-${line.time}`}
            text={line.text}
            active={active}
            fontSize={fontSize}
            lineHeight={fontSize * lyricLineHeightFactor(distance)}
            marginTop={gap}
            activeColor="#FFFFFF"
            idleColor="#FFFFFF"
            colorOverride={lyricColor}
            lyricTone={lyricTone}
            idleOpacity={lyricDistanceOpacity(distance)}
            activeGlow
            align={immersive ? 'center' : 'left'}
            onPress={() => onPressLine(line)}
          />
        );
      })}
    </View>
  );
}

export function GlassLyrics({
  lines,
  activeIndex,
  maxWidth,
  compact,
  lyricColor = null,
  lyricScale = 1,
  radiusCount: radiusOverride,
  baseFontSize,
  immersive = false,
  viewportHeight,
  lyricTone = null,
  onPressLine,
}: {
  lines: LyricLine[];
  activeIndex: number;
  maxWidth: number;
  compact: boolean;
  lyricColor?: string | null;
  lyricScale?: number;
  radiusCount?: number;
  baseFontSize?: number;
  immersive?: boolean;
  viewportHeight?: number;
  lyricTone?: LyricTone | null;
  onPressLine: (line: LyricLine) => void;
}) {
  const safe = activeIndex < 0 ? 0 : Math.min(activeIndex, lines.length - 1);
  const metrics = computeStageLyricMetrics({
    width: maxWidth,
    height: viewportHeight ?? 420,
    lyricScale,
    compact,
    immersive,
  });
  const radiusCount = radiusOverride ?? Math.floor((metrics.lineCount - 1) / 2);
  const base = baseFontSize ?? metrics.fontSize;
  const items = buildLyricWindow(lines, safe, radiusCount);
  return (
    <View style={[styles.lyricColumn, styles.lyricCentered]}>
      {items.map(({ line, index }, position) => {
        const distance = Math.abs(index - safe);
        const gap = lyricRowGap(base, items, position, safe);
        if (!line) {
          return (
            <View
              key={`gap-${index}`}
              style={{
                height: lyricPlaceholderHeight(base, distance),
                marginTop: gap,
              }}
            />
          );
        }
        const active = index === safe;
        const fontSize = fitLyricLineFont(
          line.text,
          base * lyricDistanceScale(distance),
          maxWidth,
        );
        return (
          <StageLine
            key={`${index}-${line.time}`}
            text={line.text}
            active={active}
            fontSize={fontSize}
            lineHeight={fontSize * lyricLineHeightFactor(distance)}
            marginTop={gap}
            activeColor="#FFFFFF"
            idleColor="rgba(255,255,255,0.82)"
            colorOverride={lyricColor}
            lyricTone={lyricTone}
            idleOpacity={lyricDistanceOpacity(distance)}
            align="center"
            activeGlow
            onPress={() => onPressLine(line)}
          />
        );
      })}
    </View>
  );
}

export function KineticLyrics({
  lines,
  activeIndex,
  maxWidth,
  compact,
  lyricColor = null,
  lyricScale = 1,
  lineCount,
  baseFontSize,
  immersive = false,
  viewportHeight,
  lyricTone = null,
  onPressLine,
}: {
  lines: LyricLine[];
  activeIndex: number;
  maxWidth: number;
  compact: boolean;
  lyricColor?: string | null;
  lyricScale?: number;
  lineCount?: number;
  baseFontSize?: number;
  immersive?: boolean;
  viewportHeight?: number;
  lyricTone?: LyricTone | null;
  onPressLine: (line: LyricLine) => void;
}) {
  const safe = activeIndex < 0 ? 0 : Math.min(activeIndex, lines.length - 1);
  const metrics = computeStageLyricMetrics({
    width: maxWidth,
    height: viewportHeight ?? 420,
    lyricScale,
    compact,
    immersive,
  });
  const count = lineCount ?? metrics.lineCount;
  const radiusCount = Math.floor((count - 1) / 2);
  const base = baseFontSize ?? metrics.fontSize;
  const items = buildLyricWindow(lines, safe, radiusCount);
  // 圆盘向左倾斜 60° 后近端（右）放大、远端（左）压缩，视觉重心右偏。
  // 按倾斜角度与透视距离反解内容宽度与居中补偿：投影占比 0.96，充分利用可用宽，
  // 不再叠加 0.618 二次收窄导致左右大块空白与长句折行。
  const tilt = computeKineticTilt(maxWidth, KINETIC_PROJECT_RATIO);
  return (
    <View style={[styles.lyricColumn, styles.lyricCentered, styles.kineticStage]}>
      <View
        style={[
          styles.kineticTilt,
          {
            width: tilt.contentWidth,
            transform: [
              { translateX: tilt.offsetX },
              { perspective: tilt.perspective },
              { rotateY: `-${LYRIC_TILT_DEG}deg` },
              { scaleX: LYRIC_TILT_SCALE },
            ],
          },
        ]}
      >
        {items.map(({ line, index }, position) => {
          const distance = Math.abs(index - safe);
          const gap = lyricRowGap(base, items, position, safe);
          if (!line) {
            return (
              <View
                key={`gap-${index}`}
                style={{
                  height: lyricPlaceholderHeight(base, distance),
                  marginTop: gap,
                }}
              />
            );
          }
          const active = index === safe;
          const fontSize = fitLyricLineFont(
            line.text,
            base * lyricDistanceScale(distance),
            tilt.contentWidth,
          );
          return (
            <StageLine
              key={`${index}-${line.time}`}
              text={line.text}
              active={active}
              fontSize={fontSize}
              lineHeight={fontSize * lyricLineHeightFactor(distance)}
              marginTop={gap}
              activeColor="#6C1B2F"
              idleColor="#C88D9C"
              colorOverride={lyricColor}
              lyricTone={lyricTone}
              idleOpacity={lyricDistanceOpacity(distance)}
              idleWeight={position % 2 === 0 ? '500' : '700'}
              italic={position % 3 === 1}
              activeGlow
              align="center"
              onPress={() => onPressLine(line)}
            />
          );
        })}
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* 通用顶栏 / 播控 / 空歌词占位                                        */
/* ------------------------------------------------------------------ */

/** 舞台头部封面缩略图：四套舞台共用同一尺寸与描边结构，仅随主题换色。 */
function CoverThumb({
  artworkUri,
  title,
  frameBg,
  frameBorder,
}: {
  artworkUri?: string;
  title: string;
  frameBg: string;
  frameBorder: string;
}) {
  return (
    <View
      style={[
        styles.stageCoverFrame,
        { backgroundColor: frameBg, borderColor: frameBorder },
      ]}
    >
      <Cover uri={artworkUri} title={title} size={56} borderRadius={14} />
    </View>
  );
}

function StageTopBar({
  props,
  tint,
  circle = false,
  circleBg = 'rgba(255,255,255,0.12)',
  circleBorder = 'rgba(255,255,255,0.3)',
  overlay = false,
}: {
  props: PlayerLayoutProps;
  tint: string;
  circle?: boolean;
  circleBg?: string;
  circleBorder?: string;
  overlay?: boolean;
}) {
  return (
    <View
      style={[
        styles.stageTopBar,
        overlay ? styles.stageTopBarOverlay : null,
        { paddingTop: props.insetTop + 6 },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={props.lyricsFocus ? '收起歌词' : '收起播放页'}
        hitSlop={10}
        onPress={() => {
          haptic('light');
          if (props.lyricsFocus) {
            props.onExitLyricsFocus();
          } else {
            props.onClose();
          }
        }}
        style={({ pressed }) => [
          styles.stageTopButton,
          circle
            ? [
                styles.stageCircleButton,
                { backgroundColor: circleBg, borderColor: circleBorder },
              ]
            : null,
          { opacity: pressed ? 0.55 : 1 },
        ]}
      >
        <Icon name="chevronDown" size={21} color={tint} />
      </Pressable>
      <View style={styles.stageTopActions}>
        {props.onDownload ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="下载当前歌曲"
            hitSlop={10}
            onPress={() => {
              haptic('light');
              props.onDownload?.();
            }}
            style={({ pressed }) => [
              styles.stageTopButton,
              circle
                ? [
                    styles.stageCircleButton,
                    { backgroundColor: circleBg, borderColor: circleBorder },
                  ]
                : null,
              { opacity: pressed ? 0.55 : 1 },
            ]}
          >
            <Icon name="download" size={19} color={tint} />
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="切换舞台"
          hitSlop={10}
          onPress={() => {
            haptic('light');
            props.onCycleLayout();
          }}
          style={({ pressed }) => [
            styles.stageTopButton,
            circle
              ? [
                  styles.stageCircleButton,
                  { backgroundColor: circleBg, borderColor: circleBorder },
                ]
              : null,
            { opacity: pressed ? 0.55 : 1 },
          ]}
        >
          <Icon name="stage" size={19} color={tint} />
        </Pressable>
      </View>
    </View>
  );
}

export function StageFooter({
  props,
  compact = false,
  dense = false,
  narrow = false,
  tint,
  muted,
  activeTint,
  playBg,
  playInk,
  playBorder,
  playShadow,
  sliderColor,
  trackColor,
  thumbBorderColor,
  timeColor,
  sideCircle,
}: {
  props: PlayerLayoutProps;
  compact?: boolean;
  dense?: boolean;
  narrow?: boolean;
  tint: string;
  muted: string;
  activeTint: string;
  playBg: string;
  playInk: string;
  playBorder?: string;
  playShadow?: string;
  sliderColor: string;
  trackColor: string;
  thumbBorderColor: string;
  timeColor: string;
  sideCircle?: { backgroundColor: string; borderColor: string };
}) {
  const playing = props.status === 'playing' || props.status === 'buffering';
  // 解析音源（尤其是导入歌单首次匹配）需要一点时间，播放键转圈给出明确反馈
  const loading = props.status === 'loading';
  const playSize = narrow ? 42 : compact ? 48 : 58;
  const sideSize = narrow ? 34 : 44;
  const stepSize = narrow ? 36 : 46;
  const narrowSide = narrow
    ? { width: sideSize, height: sideSize, borderRadius: sideSize / 2 }
    : null;
  const narrowStep = narrow ? { width: stepSize, height: stepSize } : null;
  const sideStyle = sideCircle
    ? [
        styles.stageSideCircle,
        {
          backgroundColor: sideCircle.backgroundColor,
          borderColor: sideCircle.borderColor,
        },
      ]
    : null;
  const slider = (
    <Slider
      value={props.position}
      max={props.duration > 0 ? props.duration : 1}
      color={sliderColor}
      trackColor={trackColor}
      thumbBorderColor={thumbBorderColor}
      onSlideEnd={props.onSeek}
    />
  );
  return (
    <View style={styles.stageFooter}>
      {dense ? (
        <View style={styles.stageDenseProgress}>
          <Text style={[styles.timeText, { color: timeColor }]}>
            {formatTime(props.position)}
          </Text>
          <View style={styles.stageDenseSlider}>{slider}</View>
          <Text style={[styles.timeText, { color: timeColor }]}>
            {formatDurationLabel(props.duration)}
          </Text>
        </View>
      ) : (
        <>
          {slider}
          <View style={styles.timeRow}>
            <Text style={[styles.timeText, { color: timeColor }]}>
              {formatTime(props.position)}
            </Text>
            <Text style={[styles.timeText, { color: timeColor }]}>
              {formatDurationLabel(props.duration)}
            </Text>
          </View>
        </>
      )}
      <View style={styles.stageTransportRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={props.isFavorite ? '取消收藏' : '收藏'}
          hitSlop={8}
          onPress={() => {
            haptic('light');
            props.onToggleFavorite();
          }}
          style={({ pressed }) => [
            styles.stageTransportSide,
            sideStyle,
            narrowSide,
            { transform: [{ scale: pressed ? 0.86 : 1 }] },
          ]}
        >
          <Icon
            name="heart"
            size={narrow ? 18 : compact ? 20 : 22}
            color={props.isFavorite ? activeTint : tint}
            filled={props.isFavorite}
          />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="上一首"
          hitSlop={8}
          onPress={props.onPrevious}
          style={({ pressed }) => [
            styles.stageTransportStep,
            narrowStep,
            { transform: [{ scale: pressed ? 0.88 : 1 }] },
          ]}
        >
          <TransportIcon
            name="prev"
            size={narrow ? 19 : compact ? 23 : 27}
            color={tint}
          />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={loading ? '正在加载' : playing ? '暂停' : '播放'}
          onPress={props.onTogglePlay}
          style={({ pressed }) => [
            styles.stageTransportPlay,
            {
              width: playSize,
              height: playSize,
              borderRadius: playSize / 2,
              backgroundColor: playBg,
              borderColor: playBorder ?? 'transparent',
              borderWidth: playBorder ? 1 : 0,
              shadowColor: playShadow ?? playBg,
              transform: [{ scale: pressed ? 0.93 : 1 }],
            },
          ]}
        >
          {loading ? (
            <ActivityIndicator size="small" color={playInk} />
          ) : (
            <TransportIcon
              name={playing ? 'pause' : 'play'}
              size={narrow ? 18 : compact ? 20 : 24}
              color={playInk}
            />
          )}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="下一首"
          hitSlop={8}
          onPress={props.onNext}
          style={({ pressed }) => [
            styles.stageTransportStep,
            narrowStep,
            { transform: [{ scale: pressed ? 0.88 : 1 }] },
          ]}
        >
          <TransportIcon
            name="next"
            size={narrow ? 19 : compact ? 23 : 27}
            color={tint}
          />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="更多功能"
          hitSlop={8}
          onPress={() => {
            haptic('light');
            props.onOpenMore();
          }}
          style={({ pressed }) => [
            styles.stageTransportSide,
            sideStyle,
            narrowSide,
            { transform: [{ scale: pressed ? 0.86 : 1 }] },
          ]}
        >
          <Icon
            name="more"
            size={narrow ? 18 : compact ? 21 : 23}
            color={muted}
          />
        </Pressable>
      </View>
    </View>
  );
}

/** 空歌词占位：加载中显示提示，无歌词时提供一键按音源顺序搜索歌词。 */
export function LyricsPlaceholder({
  loading,
  searching = false,
  onSearchLyrics,
  color,
  muted,
  orbBg,
  buttonBg,
  buttonBorder,
  buttonColor,
}: {
  loading: boolean;
  searching?: boolean;
  onSearchLyrics: () => void;
  color: string;
  muted: string;
  orbBg: string;
  buttonBg: string;
  buttonBorder: string;
  buttonColor: string;
}) {
  return (
    <View style={styles.lyricsEmpty}>
      <View style={[styles.lyricsEmptyOrb, { backgroundColor: orbBg }]}>
        <Icon name={searching ? 'search' : 'lyrics'} size={22} color={color} />
      </View>
      <Text style={{ color: muted, fontSize: 13 }}>
        {loading
          ? '正在加载歌词'
          : searching
          ? '正在按音源顺序搜索歌词…'
          : '还没有歌词'}
      </Text>
      {!loading ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="搜索歌词"
          disabled={searching}
          onPress={onSearchLyrics}
          style={({ pressed }) => [
            styles.lyricsSearchButton,
            {
              backgroundColor: buttonBg,
              borderColor: buttonBorder,
              opacity: pressed || searching ? 0.6 : 1,
            },
          ]}
        >
          <Icon name="search" size={15} color={buttonColor} />
          <Text style={[styles.lyricsSearchText, { color: buttonColor }]}>
            {searching ? '搜索中…' : '搜索歌词'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* 舞台一 · 清透（薄荷白、左对齐青绿歌词）                             */
/* ------------------------------------------------------------------ */

const MINT_TEAL = '#0B7B75';
const MINT_INK = '#123D3A';
const MINT_PALE = '#3E9B94';

function MintTheme(props: PlayerLayoutProps) {
  const { width, height } = useWindowDimensions();
  const compact = height < 660;
  const { track, lines, activeLineIndex, lyricsLoading } = props;
  const titleScale = props.titleScale ?? 1;
  // 沉浸模式顶栏与播控自动隐藏后，歌词区扩大到安全区全屏
  const chromeVisible = props.lyricsFocus
    ? props.immersiveChromeVisible !== false
    : true;
  const viewport = computePortraitLyricViewport({
    screenHeight: height,
    insetTop: props.insetTop,
    insetBottom: props.insetBottom,
    hasHeader: !props.lyricsFocus,
    immersive: props.lyricsFocus,
    chromeHidden: props.lyricsFocus && !chromeVisible,
  });
  const lyricArea = useMeasuredLyricHeight(viewport.height);
  const lyricTone = useStageLyricTone({
    artworkUri: track.artworkUri,
    fallbackBackground: '#E7F7F3',
    tone: 'light',
    activeBase: '#08766F',
    idleBase: '#3E9B94',
    userColor: props.lyricColor,
  });

  return (
    <View style={styles.flex}>
      {/* v0.31.1：清透舞台用封面主色整屏朦胧背景 */}
      <CoverAmbientBackground
        artworkUri={track.artworkUri}
        tone="light"
        fallbackFrom="#FFFFFF"
        fallbackTo="#E7F7F3"
        blur={props.ambientBlur ?? 14}
      />
      <GlowOrb
        color="#CDEFE9"
        size={width * 0.95}
        opacity={0.5}
        style={{
          position: 'absolute',
          top: -width * 0.45,
          right: -width * 0.35,
        }}
      />
      <View style={[styles.flex, { paddingBottom: props.insetBottom + 8 }]}>
        {chromeVisible ? (
          <StageTopBar
            props={props}
            tint={MINT_INK}
            circle
            circleBg={withAlpha(MINT_INK, 0.05)}
            circleBorder={withAlpha(MINT_INK, 0.14)}
          />
        ) : null}
        <View style={[styles.flex, styles.mintPortraitBody]}>
          {props.lyricsFocus && props.onToggleImmersiveChrome ? (
            <ImmersiveTapLayer
              visible={chromeVisible}
              onPress={props.onToggleImmersiveChrome}
            />
          ) : null}
          {!props.lyricsFocus ? (
            <View style={styles.mintHeader}>
              <CoverThumb
                artworkUri={track.artworkUri}
                title={track.title}
                frameBg={withAlpha(MINT_INK, 0.06)}
                frameBorder={withAlpha(MINT_INK, 0.12)}
              />
              <View style={styles.trackInfo}>
                <Text numberOfLines={1} style={[styles.mintTitle, { fontSize: Math.round(21 * titleScale) }]}>
                  {track.title}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.mintArtist,
                    { color: withAlpha(MINT_TEAL, 0.82) },
                  ]}
                >
                  {track.artist}
                </Text>
              </View>
            </View>
          ) : null}
          <View
            style={[styles.flex, styles.mintLyricsWrap]}
            onLayout={lyricArea.onLayout}
          >
            {lines.length > 0 ? (
              <MintLyrics
                lines={lines}
                activeIndex={activeLineIndex}
                maxWidth={width - 44}
                compact={compact}
                lyricColor={props.lyricColor}
                lyricScale={props.lyricScale}
                immersive={props.lyricsFocus}
                viewportHeight={lyricArea.height}
                lyricTone={lyricTone}
                onPressLine={line => props.onSeek(line.time)}
              />
            ) : (
              <LyricsPlaceholder
                loading={lyricsLoading}
                searching={props.lyricsSearching}
                onSearchLyrics={props.onSearchLyrics}
                color={MINT_TEAL}
                muted={MINT_PALE}
                orbBg={withAlpha(MINT_TEAL, 0.1)}
                buttonBg={withAlpha(MINT_TEAL, 0.1)}
                buttonBorder={withAlpha(MINT_TEAL, 0.24)}
                buttonColor={MINT_TEAL}
              />
            )}
          </View>
        </View>
        {chromeVisible ? (
          <View style={styles.mintFooter}>
            <StageFooter
              props={props}
              compact={compact}
              tint={MINT_INK}
              muted={withAlpha(MINT_INK, 0.56)}
              activeTint={MINT_TEAL}
              playBg={MINT_TEAL}
              playInk="#FFFFFF"
              playShadow={MINT_TEAL}
              sliderColor={MINT_TEAL}
              trackColor={withAlpha(MINT_TEAL, 0.14)}
              thumbBorderColor="#FFFFFF"
              timeColor={withAlpha(MINT_TEAL, 0.68)}
              sideCircle={{
                backgroundColor: withAlpha(MINT_INK, 0.05),
                borderColor: withAlpha(MINT_INK, 0.12),
              }}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* 舞台二 · 封面（满幅封面渐隐、底色取封面、白色大歌词）               */
/* ------------------------------------------------------------------ */

function EditorialTheme(props: PlayerLayoutProps) {
  const { colors, reducedMotion } = useTheme();
  const { width, height } = useWindowDimensions();
  const { track, lines, activeLineIndex, lyricsLoading } = props;
  const playing = props.status === 'playing' || props.status === 'buffering';
  const titleScale = props.titleScale ?? 1;

  // 直接读取当前封面主色，保证背景始终由封面颜色推导
  const coverColor = useCoverDominantColor(track.artworkUri);

  const rawAccent = coverColor ?? colors.accent;
  const accent = /^#[0-9a-fA-F]{6}$/.test(rawAccent) ? rawAccent : '#2F5F9E';
  const accentLum = relativeLuminance(accent);
  const panelBase =
    accentLum > 0.56
      ? mixHex(accent, '#143A63', 0.52)
      : accentLum < 0.13
      ? mixHex(accent, '#426392', 0.42)
      : mixHex(accent, '#0D213C', 0.24);
  const panelDeep = mixHex(panelBase, '#07101E', 0.36);

  const zoom = useRef(new Animated.Value(1.06)).current;
  useEffect(() => {
    if (!playing || !motionEnabled(reducedMotion)) {
      zoom.setValue(1.06);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(zoom, {
          toValue: 1.12,
          duration: 9000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(zoom, {
          toValue: 1.06,
          duration: 9000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [playing, reducedMotion, zoom]);

  const heroHeight = Math.min(width * 1.12, height * 0.56);
  const compact = height < 680;
  // 沉浸模式顶栏与播控自动隐藏后，歌词区扩大到安全区全屏
  const chromeVisible = props.lyricsFocus
    ? props.immersiveChromeVisible !== false
    : true;
  const viewport = computePortraitLyricViewport({
    screenHeight: height,
    insetTop: props.insetTop,
    insetBottom: props.insetBottom,
    hasHeader: !props.lyricsFocus,
    immersive: props.lyricsFocus,
    chromeHidden: props.lyricsFocus && !chromeVisible,
  });
  const lyricArea = useMeasuredLyricHeight(viewport.height);
  const lyricTone = useStageLyricTone({
    artworkUri: track.artworkUri,
    fallbackBackground: panelBase,
    tone: 'dark',
    activeBase: '#FFFFFF',
    idleBase: '#FFFFFF',
    userColor: props.lyricColor,
  });

  return (
    <View style={[styles.flex, { backgroundColor: panelBase }]}>
      <VerticalGradient from={panelBase} to={panelDeep} />
      <GlowOrb
        color="#FFFFFF"
        size={width * 0.9}
        opacity={0.16}
        style={{
          position: 'absolute',
          bottom: -width * 0.35,
          right: -width * 0.25,
        }}
      />
      {chromeVisible ? (
        <StageTopBar
          props={props}
          tint="#FFFFFF"
          circle
          circleBg="rgba(10,18,32,0.26)"
          circleBorder="rgba(255,255,255,0.32)"
          overlay
        />
      ) : null}
      <View style={styles.flex}>
        {!props.lyricsFocus ? (
          <View
            style={[
              styles.editorialHero,
              { height: heroHeight, backgroundColor: panelBase },
            ]}
          >
            <Animated.View
              style={[styles.absoluteFill, { transform: [{ scale: zoom }] }]}
            >
              {track.artworkUri ? (
                <Image
                  source={{ uri: track.artworkUri }}
                  resizeMode="cover"
                  style={styles.fillImage}
                />
              ) : (
                <Cover
                  uri={undefined}
                  title={track.title}
                  size={width}
                  borderRadius={0}
                />
              )}
            </Animated.View>
            <AlphaFade color={panelBase} style={styles.editorialHeroFade} />
            <View style={styles.editorialMetaRow}>
              <Text numberOfLines={1} style={[styles.editorialTitle, { fontSize: Math.round(19 * titleScale) }]}>
                {track.title}
              </Text>
              <Text numberOfLines={1} style={styles.editorialArtist}>
                {track.artist}
              </Text>
            </View>
          </View>
        ) : null}

        <View
          style={[
            styles.editorialBody,
            props.lyricsFocus
              ? {
                  paddingTop: chromeVisible
                    ? props.insetTop + 62
                    : props.insetTop + 14,
                }
              : null,
          ]}
        >
          {props.lyricsFocus && props.onToggleImmersiveChrome ? (
            <ImmersiveTapLayer
              visible={chromeVisible}
              onPress={props.onToggleImmersiveChrome}
            />
          ) : null}
          <View style={styles.flex} onLayout={lyricArea.onLayout}>
            {lines.length > 0 ? (
              <EditorialLyrics
                lines={lines}
                activeIndex={activeLineIndex}
                maxWidth={width - 44}
                compact={compact}
                lyricColor={props.lyricColor}
                lyricScale={props.lyricScale}
                immersive={props.lyricsFocus}
                viewportHeight={lyricArea.height}
                lyricTone={lyricTone}
                onPressLine={line => props.onSeek(line.time)}
              />
            ) : (
              <LyricsPlaceholder
                loading={lyricsLoading}
                searching={props.lyricsSearching}
                onSearchLyrics={props.onSearchLyrics}
                color="#FFFFFF"
                muted="rgba(255,255,255,0.68)"
                orbBg="rgba(255,255,255,0.14)"
                buttonBg="rgba(255,255,255,0.14)"
                buttonBorder="rgba(255,255,255,0.34)"
                buttonColor="#FFFFFF"
              />
            )}
          </View>
          {chromeVisible ? (
            <View style={styles.editorialFooter}>
              <StageFooter
                props={props}
                compact={compact}
                tint="#FFFFFF"
                muted="rgba(255,255,255,0.7)"
                activeTint="#FF9DB8"
                playBg="rgba(255,255,255,0.16)"
                playInk="#FFFFFF"
                playBorder="rgba(255,255,255,0.5)"
                playShadow="#000000"
                sliderColor="#FFFFFF"
                trackColor="rgba(255,255,255,0.24)"
                thumbBorderColor={panelBase}
                timeColor="rgba(255,255,255,0.66)"
                sideCircle={{
                  backgroundColor: 'rgba(255,255,255,0.1)',
                  borderColor: 'rgba(255,255,255,0.28)',
                }}
              />
            </View>
          ) : null}
        </View>
      </View>
      <View style={{ height: props.insetBottom + 4 }} />
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* 舞台三 · 液态玻璃（模糊封面、彩云光晕、玻璃歌词卡、频谱、霓虹波）   */
/* ------------------------------------------------------------------ */

function GlassTheme(props: PlayerLayoutProps) {
  const { width, height } = useWindowDimensions();
  const { track, lines, activeLineIndex, lyricsLoading } = props;
  const playing = props.status === 'playing' || props.status === 'buffering';
  const compact = height < 680;
  const titleScale = props.titleScale ?? 1;
  // 沉浸模式顶栏与播控自动隐藏后，歌词区扩大到安全区全屏
  const chromeVisible = props.lyricsFocus
    ? props.immersiveChromeVisible !== false
    : true;
  const viewport = computePortraitLyricViewport({
    screenHeight: height,
    insetTop: props.insetTop,
    insetBottom: props.insetBottom,
    hasHeader: !props.lyricsFocus,
    immersive: props.lyricsFocus,
    chromeHidden: props.lyricsFocus && !chromeVisible,
  });
  const lyricArea = useMeasuredLyricHeight(
    Math.max(140, viewport.height - 60),
  );
  const lyricTone = useStageLyricTone({
    artworkUri: track.artworkUri,
    fallbackBackground: '#1B1240',
    tone: 'dark',
    activeBase: '#FFFFFF',
    idleBase: '#FFFFFF',
    userColor: props.lyricColor,
  });

  return (
    <View style={[styles.flex, styles.glassRoot]}>
      {/* v0.31.1：玻璃舞台用封面主色整屏朦胧背景 */}
      <CoverAmbientBackground
        artworkUri={track.artworkUri}
        tone="dark"
        fallbackFrom="#1B1240"
        fallbackTo="#070614"
        blur={props.ambientBlur ?? 16}
      />
      {!track.artworkUri ? (
        <View style={styles.glassFallbackArt}>
          <Cover
            uri={undefined}
            title={track.title}
            size={Math.max(width, height) * 0.9}
            borderRadius={0}
          />
        </View>
      ) : null}
      <GlowOrb
        color="#FF7A9C"
        size={width * 0.8}
        opacity={0.62}
        style={{
          position: 'absolute',
          top: -width * 0.32,
          right: -width * 0.28,
        }}
      />
      <GlowOrb
        color="#FF9E5E"
        size={width * 0.64}
        opacity={0.44}
        style={{
          position: 'absolute',
          top: height * 0.24,
          left: -width * 0.36,
        }}
      />
      <GlowOrb
        color="#7B61FF"
        size={width * 0.9}
        opacity={0.5}
        style={{
          position: 'absolute',
          bottom: -width * 0.44,
          right: -width * 0.25,
        }}
      />
      <GlowOrb
        color="#5AD8FF"
        size={width * 0.58}
        opacity={0.36}
        style={{
          position: 'absolute',
          bottom: height * 0.14,
          left: -width * 0.26,
        }}
      />
      {/* 斜向玻璃光束，增强液态玻璃的通透层次 */}
      <View
        pointerEvents="none"
        style={[
          styles.glassBeam,
          {
            height: height * 1.4,
            top: -height * 0.25,
            left: width * 0.08,
          },
        ]}
      />
      <View
        pointerEvents="none"
        style={[
          styles.glassBeam,
          styles.glassBeamThin,
          {
            height: height * 1.2,
            top: -height * 0.15,
            right: width * 0.04,
          },
        ]}
      />

      <View style={[styles.flex, { paddingBottom: props.insetBottom + 8 }]}>
        {chromeVisible ? (
          <StageTopBar
            props={props}
            tint="#FFFFFF"
            circle
            circleBg="rgba(255,255,255,0.12)"
            circleBorder="rgba(255,255,255,0.34)"
          />
        ) : null}

        <View style={[styles.flex, styles.glassPortraitBody]}>
          {!props.lyricsFocus ? (
            <View style={styles.row}>
              <CoverThumb
                artworkUri={track.artworkUri}
                title={track.title}
                frameBg="rgba(255,255,255,0.16)"
                frameBorder="rgba(255,255,255,0.36)"
              />
              <View style={[styles.trackInfo, { marginLeft: 12 }]}>
                <Text numberOfLines={1} style={[styles.glassTitle, { fontSize: Math.round(18 * titleScale) }]}>
                  {track.title}
                </Text>
                <Text numberOfLines={1} style={styles.glassArtist}>
                  {track.artist}
                </Text>
              </View>
            </View>
          ) : null}

          <View style={styles.glassPanel}>
            <View pointerEvents="none" style={styles.glassPanelSheen} />
            <View pointerEvents="none" style={styles.glassPanelSheenLower} />
            <View pointerEvents="none" style={styles.glassPanelInner} />
            <View pointerEvents="none" style={styles.glassPanelEdge} />
            <View pointerEvents="none" style={styles.glassPanelBottomEdge} />
            <View style={styles.glassSpectrum}>
              <SpectrumBars
                playing={playing}
                count={compact ? 21 : 29}
                height={compact ? 16 : 22}
              />
            </View>
            <View style={styles.flex} onLayout={lyricArea.onLayout}>
              {props.lyricsFocus && props.onToggleImmersiveChrome ? (
                <ImmersiveTapLayer
                  visible={chromeVisible}
                  onPress={props.onToggleImmersiveChrome}
                />
              ) : null}
              {lines.length > 0 ? (
                <GlassLyrics
                  lines={lines}
                  activeIndex={activeLineIndex}
                  maxWidth={Math.min(width - 72, 640)}
                  compact={compact}
                  lyricColor={props.lyricColor}
                  lyricScale={props.lyricScale}
                  immersive={props.lyricsFocus}
                  viewportHeight={lyricArea.height}
                  lyricTone={lyricTone}
                  onPressLine={line => props.onSeek(line.time)}
                />
              ) : (
                <LyricsPlaceholder
                  loading={lyricsLoading}
                  searching={props.lyricsSearching}
                  onSearchLyrics={props.onSearchLyrics}
                  color="#FFFFFF"
                  muted="rgba(255,255,255,0.7)"
                  orbBg="rgba(255,255,255,0.14)"
                  buttonBg="rgba(255,255,255,0.14)"
                  buttonBorder="rgba(255,255,255,0.34)"
                  buttonColor="#FFFFFF"
                />
              )}
            </View>
            <View style={styles.glassNeonWave}>
              <NeonWave
                width={Math.min(width - 132, 290)}
                height={compact ? 22 : 30}
                playing={playing}
              />
            </View>
          </View>

          {chromeVisible ? (
            <View style={styles.glassFooter}>
              <StageFooter
                props={props}
                compact={compact}
                tint="#FFFFFF"
                muted="rgba(255,255,255,0.78)"
                activeTint="#FF9DB8"
                playBg="rgba(255,255,255,0.16)"
                playInk="#FFFFFF"
                playBorder="rgba(255,255,255,0.58)"
                playShadow="#7B61FF"
                sliderColor="#FFFFFF"
                trackColor="rgba(255,255,255,0.24)"
                thumbBorderColor="rgba(255,255,255,0.9)"
                timeColor="rgba(255,255,255,0.66)"
                sideCircle={{
                  backgroundColor: 'rgba(255,255,255,0.1)',
                  borderColor: 'rgba(255,255,255,0.28)',
                }}
              />
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* 舞台四 · 圆盘（绯粉留白、左上旋转唱片、错落 3D 歌词）              */
/* ------------------------------------------------------------------ */

const DISC_INK = '#5C1F2C';
const DISC_ACTIVE = '#6C1B2F';
const DISC_ROSE = '#B97483';

function DiscTheme(props: PlayerLayoutProps) {
  const { width, height } = useWindowDimensions();
  const { track, lines, activeLineIndex, lyricsLoading, lyricsFocus } = props;
  const playing = props.status === 'playing' || props.status === 'buffering';
  const compact = height < 680;
  // 圆盘略微收小，右缘约 0.224w；歌词左缘 0.231w 起，完全避开圆盘又不浪费右侧空间
  const discSize = Math.min(width * 0.68, 300);
  const discLeftPad = Math.max(width * 0.22, discSize * 0.34);
  const discRightPad = 12;
  const titleScale = props.titleScale ?? 1;
  // 沉浸模式顶栏、歌名与播控自动隐藏后，歌词区扩大到安全区全屏
  const chromeVisible = lyricsFocus
    ? props.immersiveChromeVisible !== false
    : true;
  const viewport = computePortraitLyricViewport({
    screenHeight: height,
    insetTop: props.insetTop,
    insetBottom: props.insetBottom,
    hasHeader: !(lyricsFocus && !chromeVisible),
    immersive: lyricsFocus,
    chromeHidden: lyricsFocus && !chromeVisible,
  });
  const lyricArea = useMeasuredLyricHeight(viewport.height);
  const lyricTone = useStageLyricTone({
    artworkUri: track.artworkUri,
    fallbackBackground: '#F7E4E9',
    tone: 'light',
    activeBase: DISC_ACTIVE,
    idleBase: DISC_ROSE,
    userColor: props.lyricColor,
  });

  return (
    <View style={styles.flex}>
      {/* v0.31.1：圆盘舞台用封面主色整屏朦胧背景 */}
      <CoverAmbientBackground
        artworkUri={track.artworkUri}
        tone="light"
        fallbackFrom="#FFF9F8"
        fallbackTo="#F7E4E9"
        blur={props.ambientBlur ?? 14}
      />
      <AlphaFade color="#F2D3DC" style={styles.discBottomFade} />
      <GlowOrb
        color="#FFFFFF"
        size={width * 0.9}
        opacity={0.55}
        style={{
          position: 'absolute',
          top: -width * 0.35,
          right: -width * 0.3,
        }}
      />
      <GlowOrb
        color="#F3B7C7"
        size={width * 0.8}
        opacity={0.34}
        style={{
          position: 'absolute',
          bottom: -width * 0.35,
          left: -width * 0.3,
        }}
      />

      <View style={[styles.flex, { paddingBottom: props.insetBottom + 8 }]}>
        {chromeVisible ? (
          <StageTopBar
            props={props}
            tint={DISC_INK}
            circle
            circleBg={withAlpha(DISC_INK, 0.05)}
            circleBorder={withAlpha(DISC_INK, 0.14)}
          />
        ) : null}
        {!lyricsFocus ? (
          <View
            pointerEvents="none"
            style={[
              styles.discHero,
              {
                width: discSize,
                height: discSize,
                top: props.insetTop + 112,
                left: -discSize * 0.67,
              },
            ]}
          >
            <RotatingDisc
              artworkUri={track.artworkUri}
              title={track.title}
              size={discSize}
              playing={playing}
            />
          </View>
        ) : null}
        {chromeVisible ? (
          <View style={styles.discHeader}>
            <View style={styles.trackInfo}>
              <Text numberOfLines={1} style={[styles.discTitle, { fontSize: Math.round(25 * titleScale) }]}>
                {track.title}
              </Text>
              <Text numberOfLines={1} style={styles.discArtist}>
                {track.artist}
              </Text>
            </View>
          </View>
        ) : null}

        <View
          style={[
            styles.flex,
            styles.discLyricsWrap,
            lyricsFocus
              ? { paddingHorizontal: 12 }
              : { paddingLeft: discLeftPad, paddingRight: discRightPad },
          ]}
          onLayout={lyricArea.onLayout}
        >
          {lyricsFocus && props.onToggleImmersiveChrome ? (
            <ImmersiveTapLayer
              visible={chromeVisible}
              onPress={props.onToggleImmersiveChrome}
            />
          ) : null}
          {lines.length > 0 ? (
            <KineticLyrics
              lines={lines}
              activeIndex={activeLineIndex}
              maxWidth={
                lyricsFocus
                  ? width - 24
                  : width - discLeftPad - discRightPad
              }
              compact={compact}
              lyricColor={props.lyricColor}
              lyricScale={props.lyricScale}
              immersive={lyricsFocus}
              viewportHeight={lyricArea.height}
              lyricTone={lyricTone}
              onPressLine={line => props.onSeek(line.time)}
            />
          ) : (
            <LyricsPlaceholder
              loading={lyricsLoading}
              searching={props.lyricsSearching}
              onSearchLyrics={props.onSearchLyrics}
              color={DISC_ACTIVE}
              muted={DISC_ROSE}
              orbBg="rgba(108,27,47,0.08)"
              buttonBg="rgba(108,27,47,0.08)"
              buttonBorder="rgba(108,27,47,0.22)"
              buttonColor={DISC_ACTIVE}
            />
          )}
        </View>

        {chromeVisible ? (
          <View style={styles.discFooter}>
            <StageFooter
              props={props}
              compact={compact}
              tint={DISC_INK}
              muted={withAlpha(DISC_ROSE, 0.95)}
              activeTint={DISC_ACTIVE}
              playBg="#8A3346"
              playInk="#FFFFFF"
              playShadow="rgba(138,51,70,0.4)"
              sliderColor="#8A3346"
              trackColor="rgba(122,34,54,0.16)"
              thumbBorderColor="#FFF8F7"
              timeColor="rgba(92,31,44,0.62)"
              sideCircle={{
                backgroundColor: withAlpha(DISC_INK, 0.05),
                borderColor: withAlpha(DISC_INK, 0.12),
              }}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** 竖屏播放页入口：四套独立舞台，只由竖屏系统渲染。 */
export function PlayerStageView(props: PlayerLayoutProps) {
  // 沉浸模式控件自动隐藏：播放 3.5 秒后隐去，点击歌词区空白处唤出
  const playing = props.status === 'playing' || props.status === 'buffering';
  const chrome = useImmersiveChrome(props.lyricsFocus, playing);
  const stageProps: PlayerLayoutProps = {
    ...props,
    immersiveChromeVisible: chrome.visible,
    onToggleImmersiveChrome: chrome.toggle,
  };
  if (stageProps.layout === 'minimal') {
    return <MintTheme {...stageProps} />;
  }
  if (stageProps.layout === 'theater') {
    return <GlassTheme {...stageProps} />;
  }
  if (stageProps.layout === 'disc') {
    return <DiscTheme {...stageProps} />;
  }
  return <EditorialTheme {...stageProps} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  absoluteFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  fillImage: {
    width: '100%',
    height: '100%',
  },
  trackInfo: {
    flex: 1,
    marginLeft: 14,
    marginRight: 10,
  },

  /* 通用顶栏 */
  stageTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 6,
  },
  stageTopActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stageTopBarOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 6,
  },
  stageTopButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageCircleButton: {
    borderWidth: StyleSheet.hairlineWidth,
  },

  /* 通用播控 */
  stageFooter: {
    paddingTop: 4,
  },
  stageDenseProgress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 2,
    height: 36,
  },
  stageDenseSlider: {
    flex: 1,
  },
  stageTransportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
    marginTop: 6,
  },
  stageTransportSide: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageSideCircle: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  stageTransportStep: {
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageTransportPlay: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.32,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: -2,
    paddingHorizontal: 2,
  },
  timeText: {
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },

  /* 歌词公共：所有舞台都裁剪在各自安全窗口内，禁止穿模覆盖顶栏与播控 */
  lyricColumn: {
    flex: 1,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  lyricCentered: {
    alignItems: 'center',
  },
  lyricRow: {
    alignSelf: 'stretch',
  },
  /** 圆盘舞台外层：预留 3D 投影空间，但不得越出歌词安全窗口。 */
  kineticStage: {
    overflow: 'hidden',
  },
  /** 圆盘舞台：整块歌词绕竖轴向左倾斜，scaleX 补偿投影压缩，字号不变小。 */
  kineticTilt: {
    overflow: 'visible',
    alignSelf: 'center',
  },

  /* 空歌词 */
  lyricsEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 20,
  },
  lyricsEmptyOrb: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lyricsSearchButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    paddingHorizontal: 18,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
  },
  lyricsSearchText: {
    fontSize: 13.5,
    fontWeight: '600',
  },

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
  /* 清透 */
  mintPortraitBody: {
    paddingHorizontal: 22,
  },
  mintHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
  },
  mintTitle: {
    color: MINT_INK,
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  mintArtist: {
    marginTop: 3,
    fontSize: 12.5,
    fontWeight: '500',
  },
  mintLyricsWrap: {
    paddingTop: 8,
    paddingBottom: 6,
  },
  mintFooter: {
    paddingHorizontal: 22,
  },

  /* 封面 */
  editorialHero: {
    width: '100%',
    overflow: 'hidden',
  },
  editorialHeroFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '62%',
  },
  editorialMetaRow: {
    position: 'absolute',
    left: 22,
    right: 22,
    bottom: 14,
  },
  editorialTitle: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  editorialArtist: {
    color: 'rgba(255,255,255,0.76)',
    fontSize: 12.5,
    marginTop: 3,
    fontWeight: '500',
  },
  editorialBody: {
    flex: 1,
    paddingHorizontal: 22,
    paddingTop: 10,
  },
  editorialFooter: {
    paddingTop: 4,
    paddingBottom: 2,
  },

  /* 液态玻璃 */
  glassRoot: {
    backgroundColor: '#0E0B20',
    overflow: 'hidden',
  },
  glassFallbackArt: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.42,
  },
  glassBeam: {
    position: 'absolute',
    width: 92,
    backgroundColor: 'rgba(255,255,255,0.06)',
    transform: [{ rotate: '22deg' }],
  },
  glassBeamThin: {
    width: 34,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  glassPortraitBody: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  stageCoverFrame: {
    padding: 3,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
  glassTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  glassArtist: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 12.5,
    marginTop: 3,
    fontWeight: '500',
  },
  glassPanel: {
    flex: 1,
    marginTop: 12,
    marginBottom: 6,
    borderRadius: 32,
    borderWidth: 1.2,
    borderColor: 'rgba(255,255,255,0.34)',
    backgroundColor: 'rgba(255,255,255,0.11)',
    overflow: 'hidden',
    paddingHorizontal: 16,
    paddingVertical: 8,
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 14 },
    elevation: 10,
  },
  glassPanelSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '46%',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  glassPanelSheenLower: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '34%',
    backgroundColor: 'rgba(123,97,255,0.10)',
  },
  glassPanelInner: {
    position: 'absolute',
    top: 5,
    left: 5,
    right: 5,
    bottom: 5,
    borderRadius: 27,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  glassPanelEdge: {
    position: 'absolute',
    top: 0,
    left: 34,
    right: 34,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: 'rgba(255,255,255,0.5)',
  },
  glassPanelBottomEdge: {
    position: 'absolute',
    bottom: 0,
    left: 50,
    right: 50,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  glassSpectrum: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 4,
  },
  glassNeonWave: {
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 2,
  },
  glassFooter: {
    paddingHorizontal: 22,
  },

  /* 圆盘 */
  discBottomFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '58%',
  },
  discHero: {
    position: 'absolute',
    zIndex: 0,
  },
  discHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 22,
    marginTop: 26,
    zIndex: 2,
  },
  discTitle: {
    color: DISC_INK,
    fontSize: 25,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  discArtist: {
    color: withAlpha(DISC_ROSE, 0.95),
    fontSize: 12.5,
    marginTop: 3,
    fontWeight: '500',
  },
  discLyricsWrap: {
    paddingTop: 8,
    paddingBottom: 6,
    overflow: 'hidden',
    zIndex: 2,
  },
  discFooter: {
    paddingHorizontal: 22,
    zIndex: 3,
  },
});
