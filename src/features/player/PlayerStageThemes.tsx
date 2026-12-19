import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  Pressable,
  StyleSheet,
  Text,
  type StyleProp,
  type TextStyle,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import Svg, {
  Circle,
  Defs,
  LinearGradient as SvgLinearGradient,
  Path,
  Stop,
} from 'react-native-svg';
import { formatDurationLabel, formatTime } from '../../core/lyrics';
import type { LyricLine } from '../../core/types';
import { mixHex, relativeLuminance, withAlpha } from '../../design/color';
import { Cover } from '../../design/components/Cover';
import { Icon, type IconName } from '../../design/components/Icon';
import { TransportIcon } from '../../design/components/TransportIcon';
import { motionEnabled } from '../../design/motion';
import { useTheme } from '../../design/theme';
import { getDominantColor } from '../../native/bridge';
import type { PlayerLayoutProps } from './playerTypes';
import { Slider } from './Slider';

/* ------------------------------------------------------------------ */
/* 共用视觉基础：渐变、柔光、频谱、霓虹波、旋转唱片、歌词行、播控     */
/* ------------------------------------------------------------------ */

function VerticalGradient({
  from,
  to,
  steps = 30,
  style,
}: {
  from: string;
  to: string;
  steps?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const bands = useMemo(
    () =>
      Array.from({ length: steps }, (_, index) =>
        mixHex(from, to, index / Math.max(1, steps - 1)),
      ),
    [from, steps, to],
  );
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      {bands.map((color, index) => (
        <View key={index} style={{ flex: 1, backgroundColor: color }} />
      ))}
    </View>
  );
}

/** 从全透明过渡到主题色的纵向渐变（颜色必须是 hex），用于封面柔化衔接。 */
function AlphaFade({
  color,
  style,
}: {
  color: string;
  style?: StyleProp<ViewStyle>;
}) {
  const steps = 28;
  return (
    <View pointerEvents="none" style={style}>
      {Array.from({ length: steps }).map((_, index) => (
        <View
          key={index}
          style={{
            flex: 1,
            backgroundColor: withAlpha(
              color,
              Math.pow((index + 1) / steps, 1.65),
            ),
          }}
        />
      ))}
    </View>
  );
}

/** 用多层低透明同心圆模拟柔光球，避免硬边圆形色块。 */
function GlowOrb({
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
function SpectrumBars({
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
            opacity: 0.92,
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
function NeonWave({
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

/** 参考图一的旋转封面唱片：黑胶纹理 + 光泽弧线 + 持续缓慢旋转。 */
function RotatingDisc({
  artworkUri,
  title,
  size,
  playing,
  ringColor = 'rgba(255,255,255,0.28)',
}: {
  artworkUri?: string;
  title: string;
  size: number;
  playing: boolean;
  ringColor?: string;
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
        { width: size, height: size, borderRadius: size / 2 },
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
        <Svg
          width={size}
          height={size}
          style={StyleSheet.absoluteFill}
          viewBox={`0 0 ${size} ${size}`}
        >
          {[0.42, 0.33, 0.24, 0.15].map(ratio => (
            <Circle
              key={ratio}
              cx={size / 2}
              cy={size / 2}
              r={size * ratio}
              stroke={ringColor}
              strokeWidth={size * 0.006}
              fill="none"
            />
          ))}
          <Path
            d={`M ${size * 0.16} ${size * 0.3} A ${size * 0.42} ${
              size * 0.42
            } 0 0 1 ${size * 0.72} ${size * 0.13}`}
            stroke="rgba(255,255,255,0.5)"
            strokeWidth={size * 0.018}
            strokeLinecap="round"
            fill="none"
          />
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={size * 0.035}
            fill="rgba(255,255,255,0.72)"
          />
        </Svg>
        <View style={[styles.discSheen, { borderRadius: size / 2 }]} />
      </Animated.View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* 歌词窗口：一套淡入位移逻辑，四种排版风格                           */
/* ------------------------------------------------------------------ */

function stageUnits(text: string): number {
  let units = 0;
  for (const char of text) {
    units += /[\u2e80-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]/.test(char)
      ? 1
      : 0.56;
  }
  return Math.max(units, 1);
}

function fitStageFont(text: string, base: number, maxWidth: number): number {
  return Math.max(
    Math.round(base * 0.68),
    Math.min(base, maxWidth / stageUnits(text)),
  );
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
  rowStyle?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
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
  rowStyle,
  textStyle,
  onPress,
}: StageLineProps) {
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
      style={[styles.lyricRow, rowStyle]}
    >
      <Animated.View
        style={{
          opacity: active ? focus : idleOpacity,
          transform: [{ translateY }, { scale }],
          maxWidth: '100%',
        }}
      >
        <Text
          numberOfLines={3}
          style={[
            {
              fontSize,
              lineHeight,
              textAlign: align,
              color: active ? activeColor : idleColor,
              fontWeight: active ? activeWeight : idleWeight,
              fontStyle: italic ? 'italic' : 'normal',
            },
            active && activeGlow
              ? {
                  textShadowColor: withAlpha(activeColor, 0.45),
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

function MintLyrics({
  lines,
  activeIndex,
  maxWidth,
  compact,
  onPressLine,
}: {
  lines: LyricLine[];
  activeIndex: number;
  maxWidth: number;
  compact: boolean;
  onPressLine: (line: LyricLine) => void;
}) {
  const safe = activeIndex < 0 ? 0 : Math.min(activeIndex, lines.length - 1);
  const radiusCount = compact ? 2 : 3;
  const start = Math.max(0, safe - radiusCount);
  const end = Math.min(lines.length - 1, safe + radiusCount);
  const items: { line: LyricLine; index: number }[] = [];
  for (let index = start; index <= end; index += 1) {
    items.push({ line: lines[index], index });
  }
  return (
    <View style={styles.lyricColumn}>
      {items.map(({ line, index }) => {
        const active = index === safe;
        const distance = Math.abs(index - safe);
        const base = active ? (compact ? 25 : 29) : compact ? 18 : 21;
        const fontSize = fitStageFont(line.text, base, maxWidth);
        return (
          <StageLine
            key={`${index}-${line.time}`}
            text={line.text}
            active={active}
            fontSize={fontSize}
            lineHeight={Math.round(fontSize * (active ? 1.3 : 1.52))}
            activeColor="#08766F"
            idleColor="#3E9B94"
            idleOpacity={distance === 1 ? 0.42 : distance === 2 ? 0.22 : 0.1}
            rowStyle={active ? styles.rowActive : styles.rowIdle}
            onPress={() => onPressLine(line)}
          />
        );
      })}
    </View>
  );
}

function EditorialLyrics({
  lines,
  activeIndex,
  maxWidth,
  compact,
  onPressLine,
}: {
  lines: LyricLine[];
  activeIndex: number;
  maxWidth: number;
  compact: boolean;
  onPressLine: (line: LyricLine) => void;
}) {
  const safe = activeIndex < 0 ? 0 : Math.min(activeIndex, lines.length - 1);
  const count = compact ? 2 : 3;
  const start = Math.min(safe, Math.max(0, lines.length - count));
  const end = Math.min(lines.length - 1, start + count - 1);
  const items: { line: LyricLine; index: number }[] = [];
  for (let index = start; index <= end; index += 1) {
    items.push({ line: lines[index], index });
  }
  return (
    <View style={styles.lyricColumn}>
      {items.map(({ line, index }) => {
        const active = index === safe;
        const distance = index - safe;
        const base = active ? (compact ? 26 : 31) : compact ? 19 : 24;
        const fontSize = fitStageFont(line.text, base, maxWidth);
        return (
          <StageLine
            key={`${index}-${line.time}`}
            text={line.text}
            active={active}
            fontSize={fontSize}
            lineHeight={Math.round(fontSize * (active ? 1.26 : 1.42))}
            activeColor="#FFFFFF"
            idleColor="#FFFFFF"
            idleOpacity={distance === 1 ? 0.32 : 0.17}
            activeGlow
            rowStyle={
              active ? styles.editorialRowActive : styles.editorialRowIdle
            }
            onPress={() => onPressLine(line)}
          />
        );
      })}
    </View>
  );
}

function GlassLyrics({
  lines,
  activeIndex,
  maxWidth,
  compact,
  onPressLine,
}: {
  lines: LyricLine[];
  activeIndex: number;
  maxWidth: number;
  compact: boolean;
  onPressLine: (line: LyricLine) => void;
}) {
  const safe = activeIndex < 0 ? 0 : Math.min(activeIndex, lines.length - 1);
  const radiusCount = compact ? 1 : 2;
  const start = Math.max(0, safe - radiusCount);
  const end = Math.min(lines.length - 1, safe + radiusCount);
  const items: { line: LyricLine; index: number }[] = [];
  for (let index = start; index <= end; index += 1) {
    items.push({ line: lines[index], index });
  }
  return (
    <View style={[styles.lyricColumn, styles.lyricCentered]}>
      {items.map(({ line, index }) => {
        const active = index === safe;
        const distance = Math.abs(index - safe);
        const base = active ? (compact ? 21 : 27) : compact ? 15 : 18;
        const fontSize = fitStageFont(line.text, base, maxWidth);
        return (
          <StageLine
            key={`${index}-${line.time}`}
            text={line.text}
            active={active}
            fontSize={fontSize}
            lineHeight={Math.round(fontSize * (active ? 1.32 : 1.55))}
            activeColor="#FFFFFF"
            idleColor="rgba(255,255,255,0.78)"
            idleOpacity={distance === 1 ? 0.5 : 0.24}
            align="center"
            activeGlow
            rowStyle={active ? styles.glassRowActive : styles.glassRowIdle}
            onPress={() => onPressLine(line)}
          />
        );
      })}
    </View>
  );
}

function KineticLyrics({
  lines,
  activeIndex,
  maxWidth,
  compact,
  width,
  onPressLine,
}: {
  lines: LyricLine[];
  activeIndex: number;
  maxWidth: number;
  compact: boolean;
  width: number;
  onPressLine: (line: LyricLine) => void;
}) {
  const safe = activeIndex < 0 ? 0 : Math.min(activeIndex, lines.length - 1);
  const count = compact ? 3 : 4;
  const start = Math.min(safe, Math.max(0, lines.length - count));
  const end = Math.min(lines.length - 1, start + count - 1);
  const items: { line: LyricLine; index: number }[] = [];
  for (let index = start; index <= end; index += 1) {
    items.push({ line: lines[index], index });
  }
  const offsets = [0.04, 0, 0.09, 0.02];
  return (
    <View style={[styles.lyricColumn, styles.kinetic3d]}>
      {items.map(({ line, index }, position) => {
        const active = index === safe;
        const distance = Math.abs(index - safe);
        const base = active ? (compact ? 23 : 27) : compact ? 21 : 25;
        const offset = offsets[position % offsets.length] * width;
        const fontSize = fitStageFont(
          line.text,
          base,
          Math.max(120, maxWidth - offset - 10),
        );
        return (
          <StageLine
            key={`${index}-${line.time}`}
            text={line.text}
            active={active}
            fontSize={fontSize}
            lineHeight={Math.round(fontSize * 1.36)}
            activeColor="#6C1B2F"
            idleColor="#C88D9C"
            idleOpacity={distance === 1 ? 0.8 : 0.48}
            idleWeight={position % 2 === 0 ? '500' : '700'}
            italic={position % 3 === 1}
            activeGlow
            rowStyle={[styles.kineticRow, { marginLeft: offset }]}
            onPress={() => onPressLine(line)}
          />
        );
      })}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* 通用播控按钮                                                        */
/* ------------------------------------------------------------------ */

function PillAction({
  icon,
  label,
  active = false,
  color,
  activeColor,
  onPress,
  background,
  border,
  size = 20,
}: {
  icon: IconName;
  label: string;
  active?: boolean;
  color: string;
  activeColor?: string;
  onPress: () => void;
  background?: string;
  border?: string;
  size?: number;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [
        styles.pillAction,
        background
          ? {
              backgroundColor: background,
              borderColor: border ?? 'transparent',
              borderWidth: StyleSheet.hairlineWidth,
            }
          : null,
        { opacity: pressed ? 0.55 : 1 },
      ]}
    >
      <Icon
        name={icon}
        size={size}
        color={active ? activeColor ?? color : color}
      />
    </Pressable>
  );
}

function TransportRow({
  props,
  tint,
  muted,
  activeTint,
  playBg,
  playInk,
  playBorder,
  playShadow,
  compact = false,
}: {
  props: PlayerLayoutProps;
  tint: string;
  muted: string;
  activeTint: string;
  playBg: string;
  playInk: string;
  playBorder?: string;
  playShadow?: string;
  compact?: boolean;
}) {
  const playing = props.status === 'playing' || props.status === 'buffering';
  const playSize = compact ? 52 : 62;
  return (
    <View style={styles.transportRow}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={props.shuffle ? '关闭随机播放' : '开启随机播放'}
        hitSlop={8}
        onPress={props.onToggleShuffle}
        style={({ pressed }) => [
          styles.transportSide,
          { opacity: pressed ? 0.55 : props.shuffle ? 1 : 0.78 },
        ]}
      >
        <Icon
          name="shuffle"
          size={compact ? 18 : 20}
          color={props.shuffle ? activeTint : muted}
        />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="上一首"
        hitSlop={8}
        onPress={props.onPrevious}
        style={({ pressed }) => [
          styles.transportStep,
          { transform: [{ scale: pressed ? 0.88 : 1 }] },
        ]}
      >
        <TransportIcon name="prev" size={compact ? 23 : 27} color={tint} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={playing ? '暂停' : '播放'}
        onPress={props.onTogglePlay}
        style={({ pressed }) => [
          styles.transportPlay,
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
        <TransportIcon
          name={playing ? 'pause' : 'play'}
          size={compact ? 21 : 25}
          color={playInk}
        />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="下一首"
        hitSlop={8}
        onPress={props.onNext}
        style={({ pressed }) => [
          styles.transportStep,
          { transform: [{ scale: pressed ? 0.88 : 1 }] },
        ]}
      >
        <TransportIcon name="next" size={compact ? 23 : 27} color={tint} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          props.repeat === 'off'
            ? '顺序播放'
            : props.repeat === 'all'
            ? '列表循环'
            : '单曲循环'
        }
        hitSlop={8}
        onPress={props.onCycleRepeat}
        style={({ pressed }) => [
          styles.transportSide,
          { opacity: pressed ? 0.55 : props.repeat === 'off' ? 0.78 : 1 },
        ]}
      >
        <Icon
          name={props.repeat === 'one' ? 'repeatOne' : 'repeat'}
          size={compact ? 18 : 20}
          color={props.repeat === 'off' ? muted : activeTint}
        />
      </Pressable>
    </View>
  );
}

function TimeRow({
  position,
  duration,
  color,
}: {
  position: number;
  duration: number;
  color: string;
}) {
  return (
    <View style={styles.timeRow}>
      <Text style={[styles.timeText, { color }]}>{formatTime(position)}</Text>
      <Text style={[styles.timeText, { color }]}>
        {formatDurationLabel(duration)}
      </Text>
    </View>
  );
}

function LyricsPlaceholder({
  loading,
  color,
  muted,
  orbBg,
}: {
  loading: boolean;
  color: string;
  muted: string;
  orbBg: string;
}) {
  return (
    <View style={styles.lyricsEmpty}>
      <View style={[styles.lyricsEmptyOrb, { backgroundColor: orbBg }]}>
        <Icon name="lyrics" size={22} color={color} />
      </View>
      <Text style={{ color: muted, fontSize: 13 }}>
        {loading ? '正在加载歌词' : '暂无歌词'}
      </Text>
    </View>
  );
}

function GlassCircleButton({
  icon,
  label,
  onPress,
  active = false,
  size = 36,
  activeColor = '#C8F4FF',
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  active?: boolean;
  size?: number;
  activeColor?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [
        styles.glassCircle,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          opacity: pressed ? 0.65 : 1,
        },
      ]}
    >
      <Icon
        name={icon}
        size={size * 0.46}
        color={active ? activeColor : 'rgba(255,255,255,0.86)'}
      />
    </Pressable>
  );
}

/* ------------------------------------------------------------------ */
/* 主题一 · 清透（参考图四：薄荷白、左对齐青绿歌词、悬浮胶囊坞）       */
/* ------------------------------------------------------------------ */

const MINT_TEAL = '#0B7B75';
const MINT_INK = '#123D3A';
const MINT_PALE = '#3E9B94';

function MintTheme(props: PlayerLayoutProps) {
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const compact = landscape || height < 720;
  const { track, lines, activeLineIndex, lyricsLoading, lyricsFocus } = props;
  const playing = props.status === 'playing' || props.status === 'buffering';

  const actions: {
    key: string;
    icon: IconName;
    label: string;
    active?: boolean;
    onPress: () => void;
  }[] = [
    {
      key: 'lyrics',
      icon: 'lyrics',
      label: '歌词',
      active: lyricsFocus,
      onPress: lyricsFocus ? props.onExitLyricsFocus : props.onOpenLyrics,
    },
    { key: 'queue', icon: 'queue', label: '队列', onPress: props.onOpenQueue },
    {
      key: 'sleep',
      icon: 'timer',
      label: '定时',
      active: Boolean(props.sleepTimer),
      onPress: props.onOpenSleep,
    },
    { key: 'source', icon: 'swap', label: '换源', onPress: props.onOpenSource },
  ];

  const lyricsWidth = landscape ? width - 360 : width - 48;

  return (
    <View style={styles.flex}>
      <VerticalGradient from="#FFFFFF" to="#E7F7F3" />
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
      <View
        style={[
          styles.flex,
          {
            paddingTop: props.insetTop + 6,
            paddingBottom: props.insetBottom + 10,
          },
        ]}
      >
        <View style={styles.mintTopBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={lyricsFocus ? '收起歌词' : '收起播放页'}
            hitSlop={10}
            onPress={lyricsFocus ? props.onExitLyricsFocus : props.onClose}
            style={({ pressed }) => [{ opacity: pressed ? 0.5 : 1 }]}
          >
            <Icon name="chevronDown" size={24} color={MINT_INK} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="切换歌词页风格"
            hitSlop={10}
            onPress={props.onCycleLayout}
            style={styles.mintDots}
          >
            <View
              style={[
                styles.mintDot,
                { backgroundColor: withAlpha(MINT_TEAL, 0.22) },
              ]}
            />
            <View
              style={[styles.mintDotLong, { backgroundColor: MINT_TEAL }]}
            />
            <View
              style={[
                styles.mintDot,
                { backgroundColor: withAlpha(MINT_TEAL, 0.22) },
              ]}
            />
          </Pressable>
          <View style={styles.mintTopActions}>
            <PillAction
              icon="queue"
              label="队列"
              color={withAlpha(MINT_INK, 0.72)}
              onPress={props.onOpenQueue}
            />
            <PillAction
              icon="timer"
              label="定时"
              color={withAlpha(MINT_INK, 0.72)}
              onPress={props.onOpenSleep}
            />
            <PillAction
              icon="swap"
              label="换源"
              color={withAlpha(MINT_INK, 0.72)}
              onPress={props.onOpenSource}
            />
          </View>
        </View>

        <View
          style={[
            styles.flex,
            landscape ? styles.row : styles.mintPortraitBody,
          ]}
        >
          {!landscape || !lyricsFocus ? (
            <View style={landscape ? styles.mintLandscapeLeft : null}>
              <View
                style={[
                  styles.mintHeader,
                  landscape ? styles.mintHeaderLandscape : null,
                ]}
              >
                <Cover
                  uri={track.artworkUri}
                  title={track.title}
                  size={landscape ? 104 : 64}
                  borderRadius={14}
                />
                <View style={styles.trackInfo}>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.mintTitle,
                      { fontSize: landscape ? 19 : 22 },
                    ]}
                  >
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
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={props.isFavorite ? '取消收藏' : '收藏'}
                  hitSlop={10}
                  onPress={props.onToggleFavorite}
                  style={({ pressed }) => [
                    styles.plainHeart,
                    { transform: [{ scale: pressed ? 0.85 : 1 }] },
                  ]}
                >
                  <Icon
                    name="heart"
                    size={25}
                    color={MINT_TEAL}
                    filled={props.isFavorite}
                  />
                </Pressable>
              </View>
            </View>
          ) : null}

          <View
            style={[
              styles.flex,
              styles.mintLyricsWrap,
              landscape && styles.mintLyricsWrapLandscape,
            ]}
          >
            {lines.length > 0 ? (
              <MintLyrics
                lines={lines}
                activeIndex={activeLineIndex}
                maxWidth={lyricsWidth}
                compact={compact}
                onPressLine={line => props.onSeek(line.time)}
              />
            ) : (
              <LyricsPlaceholder
                loading={lyricsLoading}
                color={MINT_TEAL}
                muted={MINT_PALE}
                orbBg={withAlpha(MINT_TEAL, 0.1)}
              />
            )}
          </View>
        </View>

        <View
          style={[
            styles.mintFooter,
            landscape ? styles.mintFooterLandscape : null,
          ]}
        >
          <Slider
            value={props.position}
            max={props.duration > 0 ? props.duration : 1}
            color={MINT_TEAL}
            trackColor={withAlpha(MINT_TEAL, 0.14)}
            thumbBorderColor="#FFFFFF"
            onSlideEnd={props.onSeek}
          />
          <TimeRow
            position={props.position}
            duration={props.duration}
            color={withAlpha(MINT_TEAL, 0.68)}
          />
          <View style={styles.mintControls}>
            <View style={styles.mintDock}>
              {actions.map(action => (
                <Pressable
                  key={action.key}
                  accessibilityRole="button"
                  accessibilityLabel={action.label}
                  onPress={action.onPress}
                  style={({ pressed }) => [
                    styles.mintDockItem,
                    {
                      opacity: pressed ? 0.5 : action.active ? 1 : 0.62,
                    },
                  ]}
                >
                  <Icon
                    name={action.icon}
                    size={20}
                    color={action.active ? MINT_TEAL : MINT_INK}
                  />
                  {action.active ? (
                    <View
                      style={[
                        styles.mintActiveDot,
                        { backgroundColor: MINT_TEAL },
                      ]}
                    />
                  ) : null}
                </Pressable>
              ))}
            </View>
            <View style={styles.mintTransport}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="上一首"
                hitSlop={6}
                onPress={props.onPrevious}
                style={({ pressed }) => [{ opacity: pressed ? 0.5 : 0.88 }]}
              >
                <TransportIcon name="prev" size={22} color={MINT_INK} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={playing ? '暂停' : '播放'}
                onPress={props.onTogglePlay}
                style={({ pressed }) => [
                  styles.mintPlay,
                  { transform: [{ scale: pressed ? 0.92 : 1 }] },
                ]}
              >
                <TransportIcon
                  name={playing ? 'pause' : 'play'}
                  size={20}
                  color="#FFFFFF"
                />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="下一首"
                hitSlop={6}
                onPress={props.onNext}
                style={({ pressed }) => [{ opacity: pressed ? 0.5 : 0.88 }]}
              >
                <TransportIcon name="next" size={22} color={MINT_INK} />
              </Pressable>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* 主题二 · 封面（参考图三：满幅封面渐隐、底色取封面、白色大歌词）     */
/* ------------------------------------------------------------------ */

function EditorialTheme(props: PlayerLayoutProps) {
  const { colors, reducedMotion } = useTheme();
  const { width, height } = useWindowDimensions();
  const { track, lines, activeLineIndex, lyricsLoading, lyricsFocus } = props;
  const playing = props.status === 'playing' || props.status === 'buffering';
  const landscape = width > height;

  // 直接读取当前封面主色，保证背景始终由封面颜色推导
  const [coverColor, setCoverColor] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setCoverColor(null);
    if (!track.artworkUri) {
      return () => {
        active = false;
      };
    }
    getDominantColor(track.artworkUri)
      .then(color => {
        if (active && color && /^#[0-9a-fA-F]{6}$/.test(color)) {
          setCoverColor(color);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [track.artworkUri]);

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

  const heroHeight = landscape ? height : Math.min(width * 1.16, height * 0.58);
  const artWidth = landscape
    ? Math.max(200, Math.min(height * 0.84, width * 0.4))
    : width;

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

      {landscape ? (
        <View
          style={[
            styles.flex,
            {
              paddingTop: props.insetTop + 6,
              paddingBottom: props.insetBottom + 8,
            },
          ]}
        >
          <View style={styles.editorialTopBar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={lyricsFocus ? '收起歌词' : '收起播放页'}
              hitSlop={10}
              onPress={lyricsFocus ? props.onExitLyricsFocus : props.onClose}
              style={({ pressed }) => [
                styles.editorialCircleButton,
                { opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <Icon name="chevronDown" size={19} color="#FFFFFF" />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="切换歌词页风格"
              onPress={props.onCycleLayout}
              style={({ pressed }) => [
                styles.editorialStylePill,
                { opacity: pressed ? 0.7 : 1 },
              ]}
            >
              <Text style={styles.editorialStyleText}>封面</Text>
            </Pressable>
          </View>
          <View
            style={[styles.flex, styles.row, styles.editorialLandscapeBody]}
          >
            {!lyricsFocus ? (
              <View
                style={[
                  styles.editorialLandscapeArt,
                  { width: artWidth, backgroundColor: panelBase },
                ]}
              >
                <Animated.View
                  style={[
                    styles.absoluteFill,
                    { transform: [{ scale: zoom }] },
                  ]}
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
                      size={artWidth}
                      borderRadius={0}
                    />
                  )}
                </Animated.View>
                <AlphaFade
                  color={panelBase}
                  style={styles.editorialLandscapeFade}
                />
                <View style={styles.editorialMetaRow}>
                  <View style={styles.trackInfo}>
                    <Text numberOfLines={1} style={styles.editorialTitle}>
                      {track.title}
                    </Text>
                    <Text numberOfLines={1} style={styles.editorialArtist}>
                      {track.artist}
                    </Text>
                  </View>
                  <View style={styles.editorialHeroControls}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="上一首"
                      hitSlop={6}
                      onPress={props.onPrevious}
                    >
                      <TransportIcon name="prev" size={20} color="#FFFFFF" />
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={playing ? '暂停' : '播放'}
                      hitSlop={6}
                      onPress={props.onTogglePlay}
                    >
                      <TransportIcon
                        name={playing ? 'pause' : 'play'}
                        size={23}
                        color="#FFFFFF"
                      />
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="下一首"
                      hitSlop={6}
                      onPress={props.onNext}
                    >
                      <TransportIcon name="next" size={20} color="#FFFFFF" />
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={
                        props.isFavorite ? '取消收藏' : '收藏'
                      }
                      hitSlop={6}
                      onPress={props.onToggleFavorite}
                    >
                      <Icon
                        name="heart"
                        size={21}
                        color="#FFFFFF"
                        filled={props.isFavorite}
                      />
                    </Pressable>
                  </View>
                </View>
              </View>
            ) : null}
            <View style={[styles.flex, styles.editorialLandscapeRight]}>
              <View style={styles.flex}>
                {lines.length > 0 ? (
                  <EditorialLyrics
                    lines={lines}
                    activeIndex={activeLineIndex}
                    maxWidth={width - artWidth - 80}
                    compact={height < 440}
                    onPressLine={line => props.onSeek(line.time)}
                  />
                ) : (
                  <LyricsPlaceholder
                    loading={lyricsLoading}
                    color="#FFFFFF"
                    muted="rgba(255,255,255,0.68)"
                    orbBg="rgba(255,255,255,0.14)"
                  />
                )}
              </View>
              <Slider
                value={props.position}
                max={props.duration > 0 ? props.duration : 1}
                color="#FFFFFF"
                trackColor="rgba(255,255,255,0.24)"
                thumbBorderColor={panelBase}
                onSlideEnd={props.onSeek}
              />
              <TimeRow
                position={props.position}
                duration={props.duration}
                color="rgba(255,255,255,0.68)"
              />
              {!lyricsFocus ? (
                <View style={styles.editorialActions}>
                  <PillAction
                    icon="lyrics"
                    label="歌词"
                    color="rgba(255,255,255,0.8)"
                    onPress={props.onOpenLyrics}
                  />
                  <PillAction
                    icon="queue"
                    label="队列"
                    color="rgba(255,255,255,0.8)"
                    onPress={props.onOpenQueue}
                  />
                  <PillAction
                    icon="timer"
                    label="定时"
                    color="rgba(255,255,255,0.8)"
                    onPress={props.onOpenSleep}
                  />
                  <PillAction
                    icon="swap"
                    label="换源"
                    color="rgba(255,255,255,0.8)"
                    onPress={props.onOpenSource}
                  />
                </View>
              ) : null}
            </View>
          </View>
        </View>
      ) : (
        <View style={styles.flex}>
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
            <View
              style={[
                styles.editorialTopBar,
                styles.editorialAbsoluteTop,
                { paddingTop: props.insetTop + 8 },
              ]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={lyricsFocus ? '收起歌词' : '收起播放页'}
                hitSlop={10}
                onPress={lyricsFocus ? props.onExitLyricsFocus : props.onClose}
                style={({ pressed }) => [
                  styles.editorialCircleButton,
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <Icon name="chevronDown" size={19} color="#FFFFFF" />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="切换歌词页风格"
                onPress={props.onCycleLayout}
                style={({ pressed }) => [
                  styles.editorialStylePill,
                  { opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <Text style={styles.editorialStyleText}>封面</Text>
              </Pressable>
            </View>
            {landscape ? null : (
              <View style={styles.editorialMetaRow}>
                <View style={styles.trackInfo}>
                  <Text numberOfLines={1} style={styles.editorialTitle}>
                    {track.title}
                  </Text>
                  <Text numberOfLines={1} style={styles.editorialArtist}>
                    {track.artist}
                  </Text>
                </View>
                <View style={styles.editorialHeroControls}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="上一首"
                    hitSlop={6}
                    onPress={props.onPrevious}
                  >
                    <TransportIcon name="prev" size={19} color="#FFFFFF" />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={playing ? '暂停' : '播放'}
                    hitSlop={6}
                    onPress={props.onTogglePlay}
                  >
                    <TransportIcon
                      name={playing ? 'pause' : 'play'}
                      size={22}
                      color="#FFFFFF"
                    />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="下一首"
                    hitSlop={6}
                    onPress={props.onNext}
                  >
                    <TransportIcon name="next" size={19} color="#FFFFFF" />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={props.isFavorite ? '取消收藏' : '收藏'}
                    hitSlop={6}
                    onPress={props.onToggleFavorite}
                  >
                    <Icon
                      name="heart"
                      size={21}
                      color="#FFFFFF"
                      filled={props.isFavorite}
                    />
                  </Pressable>
                </View>
              </View>
            )}
          </View>

          <View style={styles.editorialBody}>
            <View style={styles.flex}>
              {lines.length > 0 ? (
                <EditorialLyrics
                  lines={lines}
                  activeIndex={activeLineIndex}
                  maxWidth={width - 52}
                  compact={height < 740}
                  onPressLine={line => props.onSeek(line.time)}
                />
              ) : (
                <LyricsPlaceholder
                  loading={lyricsLoading}
                  color="#FFFFFF"
                  muted="rgba(255,255,255,0.68)"
                  orbBg="rgba(255,255,255,0.14)"
                />
              )}
            </View>
            <View style={styles.editorialFooter}>
              <Slider
                value={props.position}
                max={props.duration > 0 ? props.duration : 1}
                color="#FFFFFF"
                trackColor="rgba(255,255,255,0.24)"
                thumbBorderColor={panelBase}
                onSlideEnd={props.onSeek}
              />
              <TimeRow
                position={props.position}
                duration={props.duration}
                color="rgba(255,255,255,0.66)"
              />
              {!lyricsFocus ? (
                <View style={styles.editorialActions}>
                  <PillAction
                    icon="lyrics"
                    label="歌词"
                    color="rgba(255,255,255,0.82)"
                    onPress={props.onOpenLyrics}
                  />
                  <PillAction
                    icon="queue"
                    label="队列"
                    color="rgba(255,255,255,0.82)"
                    onPress={props.onOpenQueue}
                  />
                  <PillAction
                    icon="timer"
                    label="定时"
                    color={
                      props.sleepTimer ? '#FFFFFF' : 'rgba(255,255,255,0.82)'
                    }
                    active={Boolean(props.sleepTimer)}
                    activeColor="#FFFFFF"
                    onPress={props.onOpenSleep}
                  />
                  <PillAction
                    icon="swap"
                    label="换源"
                    color="rgba(255,255,255,0.82)"
                    onPress={props.onOpenSource}
                  />
                </View>
              ) : null}
            </View>
          </View>
          <View style={{ height: props.insetBottom + 4 }} />
        </View>
      )}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* 主题三 · 液态玻璃（参考图二：模糊封面、彩云光晕、玻璃歌词卡、霓虹波） */
/* ------------------------------------------------------------------ */

function GlassTheme(props: PlayerLayoutProps) {
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const { track, lines, activeLineIndex, lyricsLoading, lyricsFocus } = props;
  const playing = props.status === 'playing' || props.status === 'buffering';
  const compact = height < 740 || landscape;
  const coverSize = landscape ? Math.max(76, Math.min(height - 200, 132)) : 56;

  const topActions: {
    key: string;
    icon: IconName;
    label: string;
    active?: boolean;
    onPress: () => void;
  }[] = [
    {
      key: 'lyrics',
      icon: 'lyrics',
      label: '歌词',
      active: lyricsFocus,
      onPress: lyricsFocus ? props.onExitLyricsFocus : props.onOpenLyrics,
    },
    { key: 'queue', icon: 'queue', label: '队列', onPress: props.onOpenQueue },
    {
      key: 'sleep',
      icon: 'timer',
      label: '定时',
      active: Boolean(props.sleepTimer),
      onPress: props.onOpenSleep,
    },
    { key: 'source', icon: 'swap', label: '换源', onPress: props.onOpenSource },
  ];

  const trackInfo = (
    <View style={styles.row}>
      <View style={styles.glassCoverFrame}>
        <Cover
          uri={track.artworkUri}
          title={track.title}
          size={coverSize}
          borderRadius={landscape ? 18 : 14}
        />
      </View>
      <View style={[styles.trackInfo, { marginLeft: 12 }]}>
        <Text
          numberOfLines={1}
          style={[styles.glassTitle, { fontSize: landscape ? 16 : 17 }]}
        >
          {track.title}
        </Text>
        <Text
          numberOfLines={1}
          style={[styles.glassArtist, { fontSize: landscape ? 11 : 12 }]}
        >
          {track.artist}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={props.isFavorite ? '取消收藏' : '收藏'}
        hitSlop={10}
        onPress={props.onToggleFavorite}
        style={({ pressed }) => [
          styles.plainHeart,
          { transform: [{ scale: pressed ? 0.86 : 1 }] },
        ]}
      >
        <Icon
          name="heart"
          size={23}
          color={props.isFavorite ? '#FF9DB8' : 'rgba(255,255,255,0.9)'}
          filled={props.isFavorite}
        />
      </Pressable>
    </View>
  );

  const glassPanel = (
    <View style={styles.glassPanel}>
      <View pointerEvents="none" style={styles.glassPanelSheen} />
      <View pointerEvents="none" style={styles.glassPanelEdge} />
      {(!compact || height > 400) && !landscape ? (
        <View style={styles.glassSpectrum}>
          <SpectrumBars playing={playing} count={27} height={20} />
        </View>
      ) : null}
      <View style={styles.flex}>
        {lines.length > 0 ? (
          <GlassLyrics
            lines={lines}
            activeIndex={activeLineIndex}
            maxWidth={
              landscape ? Math.min(width * 0.5, 560) : Math.min(width - 96, 520)
            }
            compact={compact}
            onPressLine={line => props.onSeek(line.time)}
          />
        ) : (
          <LyricsPlaceholder
            loading={lyricsLoading}
            color="#FFFFFF"
            muted="rgba(255,255,255,0.66)"
            orbBg="rgba(255,255,255,0.14)"
          />
        )}
      </View>
      {!landscape ? (
        <View style={styles.glassNeonWave}>
          <NeonWave
            width={Math.min(width - 120, 280)}
            height={28}
            playing={playing}
          />
        </View>
      ) : null}
    </View>
  );

  const footer = (
    <View style={styles.glassFooter}>
      <Slider
        value={props.position}
        max={props.duration > 0 ? props.duration : 1}
        color="#FFFFFF"
        trackColor="rgba(255,255,255,0.26)"
        thumbBorderColor="rgba(255,255,255,0.85)"
        onSlideEnd={props.onSeek}
      />
      <TimeRow
        position={props.position}
        duration={props.duration}
        color="rgba(255,255,255,0.62)"
      />
      <TransportRow
        props={props}
        compact={compact}
        tint="#FFFFFF"
        muted="rgba(255,255,255,0.62)"
        activeTint="#C8F4FF"
        playBg="rgba(255,255,255,0.18)"
        playInk="#FFFFFF"
        playBorder="rgba(255,255,255,0.55)"
        playShadow="#7B61FF"
      />
    </View>
  );

  return (
    <View style={[styles.flex, styles.glassRoot]}>
      {track.artworkUri ? (
        <Image
          source={{ uri: track.artworkUri }}
          resizeMode="cover"
          blurRadius={48}
          style={[StyleSheet.absoluteFill, { opacity: 0.55 }]}
        />
      ) : (
        <View style={styles.glassFallbackArt}>
          <Cover
            uri={undefined}
            title={track.title}
            size={Math.max(width, height) * 0.9}
            borderRadius={0}
          />
        </View>
      )}
      <VerticalGradient from="#2A1550" to="#0E0B20" style={{ opacity: 0.72 }} />
      <GlowOrb
        color="#FF7A9C"
        size={width * 0.78}
        opacity={0.5}
        style={{
          position: 'absolute',
          top: -width * 0.3,
          right: -width * 0.28,
        }}
      />
      <GlowOrb
        color="#FF9E5E"
        size={width * 0.62}
        opacity={0.36}
        style={{
          position: 'absolute',
          top: height * 0.28,
          left: -width * 0.34,
        }}
      />
      <GlowOrb
        color="#7B61FF"
        size={width * 0.85}
        opacity={0.42}
        style={{
          position: 'absolute',
          bottom: -width * 0.42,
          right: -width * 0.25,
        }}
      />
      <GlowOrb
        color="#5AD8FF"
        size={width * 0.55}
        opacity={0.28}
        style={{
          position: 'absolute',
          bottom: height * 0.16,
          left: -width * 0.25,
        }}
      />

      <View
        style={[
          styles.flex,
          {
            paddingTop: props.insetTop + 8,
            paddingBottom: props.insetBottom + 8,
          },
        ]}
      >
        <View style={styles.glassTopBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={lyricsFocus ? '收起歌词' : '收起播放页'}
            hitSlop={8}
            onPress={lyricsFocus ? props.onExitLyricsFocus : props.onClose}
            style={({ pressed }) => [
              styles.glassCircle,
              styles.glassCloseButton,
              { opacity: pressed ? 0.65 : 1 },
            ]}
          >
            <Icon name="chevronDown" size={19} color="#FFFFFF" />
          </Pressable>
          <View style={styles.glassTopActions}>
            {topActions.map(action => (
              <GlassCircleButton
                key={action.key}
                icon={action.icon}
                label={action.label}
                active={action.active}
                onPress={action.onPress}
              />
            ))}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="切换歌词页风格"
              onPress={props.onCycleLayout}
              style={({ pressed }) => [
                styles.glassStylePill,
                { opacity: pressed ? 0.7 : 1 },
              ]}
            >
              <Text style={styles.glassStyleText}>液态玻璃</Text>
            </Pressable>
          </View>
        </View>

        {landscape ? (
          <View style={[styles.flex, styles.row, styles.glassLandscapeBody]}>
            {!lyricsFocus ? (
              <View style={styles.glassLandscapeLeft}>
                <View style={styles.glassCoverFrame}>
                  <Cover
                    uri={track.artworkUri}
                    title={track.title}
                    size={coverSize}
                    borderRadius={18}
                  />
                </View>
                <Text
                  numberOfLines={1}
                  style={[styles.glassTitle, { marginTop: 12, fontSize: 17 }]}
                >
                  {track.title}
                </Text>
                <Text numberOfLines={1} style={styles.glassArtist}>
                  {track.artist}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={props.isFavorite ? '取消收藏' : '收藏'}
                  hitSlop={10}
                  onPress={props.onToggleFavorite}
                  style={({ pressed }) => [
                    styles.plainHeart,
                    {
                      marginTop: 8,
                      transform: [{ scale: pressed ? 0.86 : 1 }],
                    },
                  ]}
                >
                  <Icon
                    name="heart"
                    size={22}
                    color={
                      props.isFavorite ? '#FF9DB8' : 'rgba(255,255,255,0.9)'
                    }
                    filled={props.isFavorite}
                  />
                </Pressable>
              </View>
            ) : null}
            <View style={[styles.flex, styles.glassLandscapeRight]}>
              {glassPanel}
              {footer}
            </View>
          </View>
        ) : (
          <View style={[styles.flex, styles.glassPortraitBody]}>
            {trackInfo}
            {glassPanel}
            {footer}
          </View>
        )}
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* 主题四 · 圆盘（参考图一：绯粉留白、左上旋转大唱片、错落排版歌词）   */
/* ------------------------------------------------------------------ */

const DISC_INK = '#5C1F2C';
const DISC_ACTIVE = '#6C1B2F';
const DISC_ROSE = '#B97483';

function DiscTheme(props: PlayerLayoutProps) {
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const { track, lines, activeLineIndex, lyricsLoading, lyricsFocus } = props;
  const playing = props.status === 'playing' || props.status === 'buffering';
  const compact = landscape || height < 720;

  const discSize = landscape
    ? Math.max(170, Math.min(height * 0.8, width * 0.34))
    : Math.min(width * 0.84, 350);

  const actions: {
    key: string;
    icon: IconName;
    label: string;
    active?: boolean;
    onPress: () => void;
  }[] = [
    {
      key: 'lyrics',
      icon: 'lyrics',
      label: '词',
      active: lyricsFocus,
      onPress: lyricsFocus ? props.onExitLyricsFocus : props.onOpenLyrics,
    },
    { key: 'queue', icon: 'queue', label: '队列', onPress: props.onOpenQueue },
    {
      key: 'sleep',
      icon: 'timer',
      label: '定时',
      active: Boolean(props.sleepTimer),
      onPress: props.onOpenSleep,
    },
    { key: 'source', icon: 'swap', label: '换源', onPress: props.onOpenSource },
  ];

  const disc = (
    <RotatingDisc
      artworkUri={track.artworkUri}
      title={track.title}
      size={discSize}
      playing={playing}
    />
  );

  const kinetic = (
    <View style={styles.flex}>
      {lines.length > 0 ? (
        <KineticLyrics
          lines={lines}
          activeIndex={activeLineIndex}
          maxWidth={
            landscape ? width * 0.42 : lyricsFocus ? width * 0.82 : width * 0.66
          }
          compact={compact}
          width={width}
          onPressLine={line => props.onSeek(line.time)}
        />
      ) : (
        <LyricsPlaceholder
          loading={lyricsLoading}
          color={DISC_ACTIVE}
          muted={DISC_ROSE}
          orbBg="rgba(108,27,47,0.08)"
        />
      )}
    </View>
  );

  const footer = (
    <View style={styles.discFooter}>
      <Slider
        value={props.position}
        max={props.duration > 0 ? props.duration : 1}
        color="#8A3346"
        trackColor="rgba(122,34,54,0.16)"
        thumbBorderColor="#FFF8F7"
        onSlideEnd={props.onSeek}
      />
      <TimeRow
        position={props.position}
        duration={props.duration}
        color="rgba(92,31,44,0.62)"
      />
      <TransportRow
        props={props}
        compact={compact}
        tint={DISC_INK}
        muted={withAlpha(DISC_ROSE, 0.85)}
        activeTint={DISC_ACTIVE}
        playBg="#8A3346"
        playInk="#FFFFFF"
        playShadow="rgba(138,51,70,0.4)"
      />
      {!lyricsFocus ? (
        <View style={styles.discSecondary}>
          {actions.map(action => (
            <Pressable
              key={action.key}
              accessibilityRole="button"
              accessibilityLabel={action.label}
              onPress={action.onPress}
              style={({ pressed }) => [
                styles.discAction,
                action.key === 'lyrics' ? styles.discLyricPill : null,
                {
                  opacity: pressed ? 0.55 : action.active ? 1 : 0.68,
                },
              ]}
            >
              <Icon
                name={action.icon}
                size={16}
                color={action.active ? DISC_ACTIVE : DISC_ROSE}
              />
              {action.key === 'lyrics' ? (
                <Text style={styles.discLyricPillText}>词</Text>
              ) : null}
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={styles.flex}>
      {track.artworkUri ? (
        <Image
          source={{ uri: track.artworkUri }}
          resizeMode="cover"
          blurRadius={56}
          style={[styles.fillImage, styles.absoluteFill, { opacity: 0.62 }]}
        />
      ) : null}
      <VerticalGradient
        from="#FFF9F8"
        to="#F7E4E9"
        style={{ opacity: track.artworkUri ? 0.74 : 1 }}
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

      <View
        style={[
          styles.flex,
          {
            paddingTop: props.insetTop + 6,
            paddingBottom: props.insetBottom + 8,
          },
        ]}
      >
        <View style={styles.discTopBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={lyricsFocus ? '收起歌词' : '收起播放页'}
            hitSlop={10}
            onPress={lyricsFocus ? props.onExitLyricsFocus : props.onClose}
            style={({ pressed }) => [{ opacity: pressed ? 0.55 : 1 }]}
          >
            <Icon name="chevronDown" size={22} color={DISC_INK} />
          </Pressable>
          <View style={styles.discTopActions}>
            <PillAction
              icon="queue"
              label="队列"
              color={withAlpha(DISC_INK, 0.72)}
              onPress={props.onOpenQueue}
            />
            <PillAction
              icon="timer"
              label="定时"
              color={withAlpha(DISC_INK, 0.72)}
              onPress={props.onOpenSleep}
            />
            <PillAction
              icon="swap"
              label="换源"
              color={withAlpha(DISC_INK, 0.72)}
              onPress={props.onOpenSource}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="切换歌词页风格"
              onPress={props.onCycleLayout}
              style={({ pressed }) => [
                styles.discStylePill,
                { opacity: pressed ? 0.7 : 1 },
              ]}
            >
              <Text style={styles.discStyleText}>圆盘</Text>
            </Pressable>
          </View>
        </View>

        {landscape ? (
          <View style={[styles.flex, styles.row, styles.discLandscapeBody]}>
            {!lyricsFocus ? (
              <View style={styles.discLandscapeLeft}>
                {disc}
                <View style={styles.discMetaRow}>
                  <View style={styles.trackInfo}>
                    <Text numberOfLines={1} style={styles.discTitleSmall}>
                      {track.title}
                    </Text>
                    <Text numberOfLines={1} style={styles.discArtist}>
                      {track.artist}
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={props.isFavorite ? '取消收藏' : '收藏'}
                    hitSlop={10}
                    onPress={props.onToggleFavorite}
                  >
                    <Icon
                      name="heart"
                      size={22}
                      color={DISC_ACTIVE}
                      filled={props.isFavorite}
                    />
                  </Pressable>
                </View>
              </View>
            ) : null}
            <View style={[styles.flex, styles.discLandscapeRight]}>
              <View style={styles.flex}>{kinetic}</View>
              {footer}
            </View>
          </View>
        ) : (
          <View style={styles.flex}>
            {!lyricsFocus ? (
              <View
                pointerEvents="none"
                style={[
                  styles.discHero,
                  {
                    width: discSize,
                    height: discSize,
                    top: props.insetTop + 122,
                    left: -discSize * 0.67,
                  },
                ]}
              >
                {disc}
              </View>
            ) : null}
            <View style={styles.discHeader}>
              <View style={styles.trackInfo}>
                <Text numberOfLines={1} style={styles.discTitle}>
                  {track.title}
                </Text>
                <Text numberOfLines={1} style={styles.discArtist}>
                  {track.artist}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={props.isFavorite ? '取消收藏' : '收藏'}
                hitSlop={10}
                onPress={props.onToggleFavorite}
                style={({ pressed }) => [
                  { transform: [{ scale: pressed ? 0.86 : 1 }] },
                ]}
              >
                <Icon
                  name="heart"
                  size={23}
                  color={DISC_ACTIVE}
                  filled={props.isFavorite}
                />
              </Pressable>
            </View>

            <View
              style={[
                styles.flex,
                styles.discLyricsWrap,
                { paddingLeft: lyricsFocus ? 12 : width * 0.3 },
              ]}
            >
              {kinetic}
            </View>
            {footer}
          </View>
        )}
      </View>
    </View>
  );
}

export function PlayerStageView(props: PlayerLayoutProps) {
  if (props.layout === 'minimal') {
    return <MintTheme {...props} />;
  }
  if (props.layout === 'theater') {
    return <GlassTheme {...props} />;
  }
  if (props.layout === 'disc') {
    return <DiscTheme {...props} />;
  }
  return <EditorialTheme {...props} />;
}

export function PlayerStageLandscapeView(props: PlayerLayoutProps) {
  return <PlayerStageView {...props} />;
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
  editorialLandscapeFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '58%',
  },
  discBottomFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '58%',
  },
  kinetic3d: {
    paddingRight: 14,
    transform: [
      { perspective: 900 },
      { rotateZ: '-4deg' },
      { rotateY: '-6deg' },
    ],
  },
  trackInfo: {
    flex: 1,
    marginLeft: 14,
    marginRight: 10,
  },
  plainHeart: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lyricColumn: {
    flex: 1,
    justifyContent: 'center',
  },
  lyricCentered: {
    alignItems: 'center',
  },
  lyricRow: {
    alignSelf: 'stretch',
    paddingVertical: 4,
  },
  rowActive: {
    paddingVertical: 10,
  },
  rowIdle: {
    paddingVertical: 6,
  },
  editorialRowActive: {
    paddingVertical: 10,
  },
  editorialRowIdle: {
    paddingVertical: 5,
  },
  glassRowActive: {
    paddingVertical: 9,
  },
  glassRowIdle: {
    paddingVertical: 5,
  },
  kineticRow: {
    paddingVertical: 5,
  },
  pillAction: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 19,
  },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    marginTop: 8,
  },
  transportSide: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transportStep: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transportPlay: {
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
    fontSize: 11,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  lyricsEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  lyricsEmptyOrb: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    fontSize: 13,
  },

  /* 共用：频谱、唱片 */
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
  discSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },

  /* 清透 */
  mintTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    height: 40,
  },
  mintDots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  mintDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  mintDotLong: {
    width: 16,
    height: 5,
    borderRadius: 3,
  },
  mintTopActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  mintPortraitBody: {
    paddingHorizontal: 22,
  },
  mintLandscapeLeft: {
    width: 200,
    alignItems: 'center',
    justifyContent: 'center',
    paddingRight: 12,
  },
  mintHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
  },
  mintHeaderLandscape: {
    flexDirection: 'column',
    alignItems: 'center',
  },
  mintTitle: {
    color: MINT_INK,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  mintArtist: {
    marginTop: 4,
    fontSize: 12.5,
    fontWeight: '500',
  },
  mintLyricsWrap: {
    paddingTop: 10,
  },
  mintLyricsWrapLandscape: {
    paddingHorizontal: 24,
  },
  mintFooter: {
    paddingHorizontal: 22,
  },
  mintFooterLandscape: {
    maxWidth: 700,
    width: '100%',
    alignSelf: 'center',
  },
  mintControls: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    gap: 10,
  },
  mintDock: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(255,255,255,0.78)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(11,123,117,0.08)',
    shadowColor: '#4C8E88',
    shadowOpacity: 0.14,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  mintDockItem: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mintActiveDot: {
    position: 'absolute',
    bottom: 4,
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  mintTransport: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  mintPlay: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: MINT_TEAL,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: MINT_TEAL,
    shadowOpacity: 0.32,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },

  /* 封面 */
  editorialTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
  },
  editorialAbsoluteTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  editorialCircleButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(10,18,32,0.26)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.32)',
  },
  editorialStylePill: {
    height: 34,
    paddingHorizontal: 13,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(10,18,32,0.26)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.32)',
  },
  editorialStyleText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  editorialMetaRow: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
  },
  editorialTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  editorialArtist: {
    color: 'rgba(255,255,255,0.76)',
    fontSize: 12,
    marginTop: 3,
  },
  editorialHeroControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  editorialBody: {
    flex: 1,
    paddingHorizontal: 22,
    paddingTop: 8,
  },
  editorialFooter: {
    paddingTop: 4,
  },
  editorialActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    marginTop: 4,
  },
  editorialLandscapeBody: {
    paddingHorizontal: 18,
    alignItems: 'stretch',
  },
  editorialLandscapeArt: {
    alignSelf: 'stretch',
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: '#101B2C',
    marginRight: 18,
  },
  editorialLandscapeRight: {
    justifyContent: 'center',
    paddingRight: 4,
  },

  /* 液态玻璃 */
  glassRoot: {
    backgroundColor: '#120D26',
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
  glassTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
  },
  glassCloseButton: {
    width: 38,
    height: 38,
  },
  glassTopActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  glassCircle: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  glassStylePill: {
    height: 34,
    paddingHorizontal: 11,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  glassStyleText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  glassPortraitBody: {
    paddingHorizontal: 22,
    paddingTop: 10,
  },
  glassCoverFrame: {
    padding: 2.5,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.32)',
  },
  glassTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },
  glassArtist: {
    color: 'rgba(255,255,255,0.64)',
    fontSize: 12,
    marginTop: 3,
  },
  glassPanel: {
    flex: 1,
    marginTop: 10,
    marginBottom: 6,
    borderRadius: 30,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    backgroundColor: 'rgba(255,255,255,0.1)',
    overflow: 'hidden',
    paddingHorizontal: 18,
    paddingVertical: 8,
  },
  glassPanelSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 95,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  glassPanelEdge: {
    position: 'absolute',
    top: 0,
    left: 28,
    right: 28,
    height: 1.4,
    backgroundColor: 'rgba(255,255,255,0.42)',
  },
  glassSpectrum: {
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 4,
  },
  glassNeonWave: {
    alignItems: 'center',
    paddingTop: 2,
    paddingBottom: 4,
  },
  glassFooter: {
    paddingHorizontal: 24,
  },
  glassLandscapeBody: {
    paddingHorizontal: 18,
    marginTop: 4,
    alignItems: 'stretch',
  },
  glassLandscapeLeft: {
    width: 170,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  glassLandscapeRight: {
    justifyContent: 'center',
  },

  /* 圆盘 */
  discTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    height: 40,
    zIndex: 3,
  },
  discTopActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  discStylePill: {
    height: 30,
    paddingHorizontal: 11,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(108,27,47,0.26)',
    backgroundColor: 'rgba(255,255,255,0.4)',
    marginLeft: 4,
  },
  discStyleText: {
    color: DISC_INK,
    fontSize: 11,
    fontWeight: '600',
  },
  discHero: {
    position: 'absolute',
    zIndex: 0,
  },
  discHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 22,
    marginTop: 42,
    zIndex: 2,
  },
  discTitle: {
    color: DISC_INK,
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  discTitleSmall: {
    color: DISC_INK,
    fontSize: 18,
    fontWeight: '800',
  },
  discArtist: {
    color: withAlpha(DISC_ROSE, 0.95),
    fontSize: 11.5,
    marginTop: 3,
  },
  discLyricsWrap: {
    paddingRight: 20,
    paddingTop: 70,
    zIndex: 2,
  },
  discFooter: {
    paddingHorizontal: 22,
    zIndex: 3,
  },
  discSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
    marginTop: 2,
  },
  discAction: {
    minWidth: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 4,
  },
  discLyricPill: {
    paddingHorizontal: 10,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(108,27,47,0.22)',
    backgroundColor: 'rgba(255,255,255,0.45)',
  },
  discLyricPillText: {
    color: DISC_ACTIVE,
    fontSize: 12,
    fontWeight: '700',
  },
  discLandscapeBody: {
    paddingHorizontal: 18,
    marginTop: 4,
    alignItems: 'stretch',
  },
  discLandscapeLeft: {
    width: 230,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  discMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    width: '85%',
  },
  discLandscapeRight: {
    paddingRight: 4,
  },
});
