import React, { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  type StyleProp,
  type TextStyle,
  View,
  type ViewStyle,
} from 'react-native';
import type { LyricLine } from '../../core/types';
import { withAlpha } from '../../design/color';
import { motionEnabled } from '../../design/motion';
import { useTheme } from '../../design/theme';
import {
  computeKineticTilt,
  computeStageLyricMetrics,
  fitLyricLineFont,
  KINETIC_PROJECT_RATIO,
  LYRIC_TILT_DEG,
  LYRIC_TILT_SCALE,
  lyricDistanceOpacity,
  lyricDistanceScale,
  lyricLineGap,
  lyricLineHeightFactor,
} from './lyricLayout';
import type { LyricTone } from './lyricTone';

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

  // v0.90.0：文本样式按依赖缓存，滚动时相邻行重渲染不再重建样式对象
  const textStyleMemo = useMemo(
    () => [
      {
        fontSize: Math.round(fontSize),
        lineHeight: Math.round(lineHeight),
        textAlign: align,
        color: active ? activeTextColor : idleTextColor,
        fontWeight: active ? activeWeight : idleWeight,
        fontStyle: italic ? ('italic' as const) : ('normal' as const),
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
    ],
    [
      fontSize,
      lineHeight,
      align,
      active,
      activeTextColor,
      idleTextColor,
      activeWeight,
      idleWeight,
      italic,
      activeGlow,
      textStyle,
    ],
  );
  const rowStyleMemo = useMemo(
    () => [styles.lyricRow, rowStyle, marginTop ? { marginTop } : null],
    [rowStyle, marginTop],
  );

  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={text}
      disabled={!onPress}
      onPress={onPress}
      style={rowStyleMemo}
    >
      <Animated.View
        style={{
          opacity: active ? focus : effectiveIdleOpacity,
          transform: [{ translateY }, { scale }],
          maxWidth: '100%',
        }}
      >
        <Text numberOfLines={2} style={textStyleMemo}>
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


const styles = StyleSheet.create({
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
});
