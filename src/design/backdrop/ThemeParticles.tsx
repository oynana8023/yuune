import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useEffectLoadFactor } from '../../core/performance/PerformanceTier';
import type { DockBackdropTheme } from './dockTint';
import {
  FireflyArt,
  MapleArt,
  MeteorArt,
  PetalArt,
  RainStreakArt,
  SnowflakeArt,
} from './ParticleArt';

interface ThemeParticlesProps {
  theme: DockBackdropTheme;
  dark: boolean;
  motion: boolean;
}

interface ParticleSpec {
  x: number;
  y: number;
  size: number;
  duration: number;
  phase: number;
  drift: number;
  rotate: number;
  opacity: number;
  color: string;
}

const LEAF_COLORS = ['#E2582B', '#D9482B', '#F2A03D', '#C93F2C'];
const LEAF_VEINS = ['#F6B27A', '#F09A6A', '#FFD08A', '#E88E6A'];
const PETAL_COLORS = ['#FF9FBE', '#FF8FB0', '#FFB6CC'];
const PETAL_COLORS_DARK = ['#E08FB0', '#D97BA0', '#F0ADC4'];

function specs(
  theme: DockBackdropTheme,
  dark: boolean,
  count: number,
): ParticleSpec[] {
  const list: ParticleSpec[] = [];
  for (let i = 0; i < count; i++) {
    const seed = (i + 0.5) / count;
    const jitter = ((i * 37) % 13) / 13;
    const base: ParticleSpec = {
      x: Math.min(94, 6 + seed * 88 + (jitter - 0.5) * 6),
      y: jitter * 100,
      size: 12,
      duration: 5200 + jitter * 3200,
      phase: seed,
      drift: 10 + jitter * 14,
      rotate: 360,
      opacity: 0.42,
      color: '#FFFFFF',
    };
    if (theme === 'snow') {
      list.push({
        ...base,
        size: 9 + jitter * 6,
        duration: 5600 + jitter * 3000,
        opacity: dark ? 0.52 : 0.46,
        color: dark ? '#FFFFFF' : '#5F7FA8',
      });
    } else if (theme === 'maple') {
      list.push({
        ...base,
        size: 16 + jitter * 9,
        duration: 6200 + jitter * 3400,
        opacity: dark ? 0.46 : 0.5,
        color: LEAF_COLORS[i % LEAF_COLORS.length],
      });
    } else if (theme === 'sakura') {
      list.push({
        ...base,
        size: 11 + jitter * 7,
        duration: 5800 + jitter * 3200,
        opacity: dark ? 0.48 : 0.56,
        color: (dark ? PETAL_COLORS_DARK : PETAL_COLORS)[
          i % PETAL_COLORS.length
        ],
      });
    } else if (theme === 'firefly') {
      list.push({
        ...base,
        x: 10 + seed * 80,
        y: 28 + jitter * 58,
        size: 16 + jitter * 10,
        duration: 2800 + jitter * 1800,
        drift: 8 + jitter * 10,
        opacity: 0.7,
        color: dark ? '#F6FFD0' : '#FFD79E',
      });
    } else {
      list.push(base);
    }
  }
  return list;
}

function useLoop(duration: number, phase: number, motion: boolean) {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!motion) {
      value.setValue(phase);
      return;
    }
    value.setValue(0);
    const loop = Animated.loop(
      Animated.timing(value, {
        toValue: 1,
        duration,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    const timer = setTimeout(() => loop.start(), phase * duration);
    return () => {
      clearTimeout(timer);
      loop.stop();
    };
  }, [value, duration, phase, motion]);
  return value;
}

function useOscillate(duration: number, phase: number, motion: boolean) {
  const value = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    if (!motion) {
      value.setValue(0.5);
      return;
    }
    value.setValue(0);
    const half = duration / 2;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(value, {
          toValue: 1,
          duration: half,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(value, {
          toValue: 0,
          duration: half,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    const timer = setTimeout(() => loop.start(), phase * duration);
    return () => {
      clearTimeout(timer);
      loop.stop();
    };
  }, [value, duration, phase, motion]);
  return value;
}

function Dot({
  item,
  height,
  motion,
  kind,
}: {
  item: ParticleSpec;
  height: number;
  motion: boolean;
  kind: 'snow' | 'maple' | 'sakura';
}) {
  const fall = useLoop(item.duration, item.phase, motion);
  const sway = useOscillate(item.duration * 0.65, item.phase + 0.27, motion);
  const translateY = fall.interpolate({
    inputRange: [0, 1],
    outputRange: [-item.size, height + item.size],
  });
  const translateX = sway.interpolate({
    inputRange: [0, 1],
    outputRange: [-item.drift, item.drift],
  });
  const rotate = fall.interpolate({
    inputRange: [0, 1],
    outputRange: ['-18deg', `${item.rotate - 18}deg`],
  });
  const opacity = fall.interpolate({
    inputRange: [0, 0.12, 0.85, 1],
    outputRange: [0, item.opacity, item.opacity, 0],
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.abs,
        {
          left: `${item.x}%`,
          top: 0,
          width: item.size,
          height: item.size,
          marginLeft: -item.size / 2,
          opacity,
          transform: [{ translateY }, { translateX }, { rotate }],
        },
      ]}
    >
      {kind === 'snow' ? (
        <SnowflakeArt color={item.color} size={item.size} />
      ) : kind === 'maple' ? (
        <MapleArt
          color={item.color}
          vein={LEAF_VEINS[Math.round(item.x) % LEAF_VEINS.length]}
          size={item.size}
        />
      ) : (
        <PetalArt color={item.color} size={item.size} />
      )}
    </Animated.View>
  );
}

function Fly({ item, dark, motion }: { item: ParticleSpec; dark: boolean; motion: boolean }) {
  const move = useOscillate(item.duration, item.phase, motion);
  const pulse = useOscillate(item.duration * 0.48, item.phase + 0.2, motion);
  const translateX = move.interpolate({
    inputRange: [0, 1],
    outputRange: [-item.drift, item.drift],
  });
  const translateY = move.interpolate({
    inputRange: [0, 1],
    outputRange: [item.drift * 0.55, -item.drift * 0.55],
  });
  const opacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.16, 0.82],
  });
  const scale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.8, 1.15],
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.abs,
        {
          left: `${item.x}%`,
          top: `${item.y}%`,
          width: item.size,
          height: item.size,
          marginLeft: -item.size / 2,
          marginTop: -item.size / 2,
          opacity,
          transform: [{ translateX }, { translateY }, { scale }],
        },
      ]}
    >
      <FireflyArt size={item.size} dark={dark} compact />
    </Animated.View>
  );
}

interface MeteorSpec {
  x: number;
  y: number;
  length: number;
  angle: number;
  distance: number;
  duration: number;
  phase: number;
}

/**
 * 卡片内流星：与全局背景方向严格一致（从右上向左下 ↙ 划落）。
 * 头部在 MeteorArt 右端，旋转 (180 - angle) 度后指向左下。
 */
function Meteor({
  spec,
  dark,
  motion,
}: {
  spec: MeteorSpec;
  dark: boolean;
  motion: boolean;
}) {
  const progress = useLoop(spec.duration, spec.phase, motion);
  const rad = (spec.angle * Math.PI) / 180;
  const dx = -Math.cos(rad) * spec.distance;
  const dy = Math.sin(rad) * spec.distance;
  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, dx],
  });
  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, dy],
  });
  const opacity = progress.interpolate({
    inputRange: [0, 0.1, 0.72, 1],
    outputRange: [0, 0.82, 0.62, 0],
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.abs,
        {
          left: `${spec.x}%`,
          top: `${spec.y}%`,
          width: spec.length,
          height: 14,
          opacity,
          transform: [
            { translateX },
            { translateY },
            { rotate: `${180 - spec.angle}deg` },
          ],
        },
      ]}
    >
      <MeteorArt length={spec.length} height={14} dark={dark} compact />
    </Animated.View>
  );
}

function Rain({
  item,
  height,
  dark,
  motion,
}: {
  item: ParticleSpec;
  height: number;
  motion: boolean;
  dark: boolean;
}) {
  const fall = useLoop(item.duration * 0.24, item.phase, motion);
  const translateY = fall.interpolate({
    inputRange: [0, 1],
    outputRange: [-24, height + 24],
  });
  const translateX = fall.interpolate({
    inputRange: [0, 1],
    outputRange: [10, -14],
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.abs,
        {
          left: `${item.x}%`,
          top: 0,
          width: 1.8,
          height: item.size,
          opacity: item.opacity,
          transform: [{ translateY }, { translateX }, { rotate: '9deg' }],
        },
      ]}
    >
      <RainStreakArt width={1.8} height={item.size} dark={dark} near />
    </Animated.View>
  );
}

function CardRipple({
  x,
  index,
  dark,
  motion,
}: {
  x: number;
  index: number;
  dark: boolean;
  motion: boolean;
}) {
  const progress = useLoop(2600, index * 0.45, motion);
  const scale = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0.35, 1.2],
  });
  const opacity = progress.interpolate({
    inputRange: [0, 0.15, 0.6, 1],
    outputRange: [0, dark ? 0.32 : 0.26, 0.14, 0],
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.abs,
        {
          left: `${x}%`,
          bottom: 4,
          width: 26,
          height: 7,
          marginLeft: -13,
          borderRadius: 4,
          borderWidth: 0.8,
          borderColor: dark ? '#CFE3FF' : '#7D9BB8',
          opacity,
          transform: [{ scale }],
        },
      ]}
    />
  );
}

/**
 * 主题粒子（卡片 / 底栏内嵌）
 * - 与全局背景共用 ParticleArt，流星方向、萤火虫、雨丝造型完全一致。
 * - 容器自行裁剪；粒子轻、透明度克制，不干扰正文阅读。
 */
export function ThemeParticles({
  theme,
  dark,
  motion,
}: ThemeParticlesProps) {
  const [size, setSize] = useState({ width: 300, height: 140 });
  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setSize(prev =>
        Math.abs(prev.width - width) < 1 && Math.abs(prev.height - height) < 1
          ? prev
          : { width, height },
      );
    }
  };

  // 设备性能降级：一张卡片里跑 4~10 个粒子、每个还带 1~2 条 Animated 循环，
  // 一屏叠 2~4 张卡片时动画实例相当密集。
  // 低端机上按比例削减粒子数，优先保证不 ANR / 不 OOM。
  const loadFactor = useEffectLoadFactor();
  const count = Math.max(
    1,
    Math.round((theme === 'rain' ? 10 : theme === 'firefly' ? 5 : 4) * loadFactor),
  );
  const items = useMemo(
    () => specs(theme, dark, count),
    [theme, dark, count],
  );
  // 流星固定 4 条，按性能档位等比缩减；至少保留 1 条以维持主题观感
  const meteorCount = Math.max(1, Math.round(4 * loadFactor));
  const meteors = useMemo<MeteorSpec[]>(
    () =>
      Array.from({ length: meteorCount }, (_, i) => ({
        // 数量变化时保持落点在 54%~99% 之间均匀分布，避免缩减后全部挤在左侧
        x: 54 + (i * 45) / Math.max(1, meteorCount - 1),
        y: -6 + (i % 3) * 20,
        length: 54 + (i % 2) * 22,
        angle: 23 + (i % 3) * 3,
        distance: size.width * 0.72 + 80,
        duration: 2400 + i * 480,
        phase: i * 0.25,
      })),
    [size.width, meteorCount],
  );

  if (theme === 'none') {
    return null;
  }

  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      onLayout={onLayout}
    >
      {theme === 'meteor'
        ? meteors.map((spec, i) => (
            <Meteor
              key={`m${i}`}
              spec={spec}
              dark={dark}
              motion={motion}
            />
          ))
        : null}
      {theme === 'rain' ? (
        <>
          {items.map((item, i) => (
            <Rain
              key={`r${i}`}
              item={{
                ...item,
                size: 18 + (i % 3) * 8,
                opacity: dark ? 0.34 + (i % 3) * 0.1 : 0.26 + (i % 3) * 0.08,
              }}
              height={size.height}
              dark={dark}
              motion={motion}
            />
          ))}
          <CardRipple x={24} index={0} dark={dark} motion={motion} />
          {loadFactor >= 0.7 ? (
            <CardRipple x={74} index={1} dark={dark} motion={motion} />
          ) : null}
        </>
      ) : null}
      {theme === 'firefly'
        ? items.map((item, i) => (
            <Fly key={`f${i}`} item={item} dark={dark} motion={motion} />
          ))
        : null}
      {(theme === 'snow' || theme === 'maple' || theme === 'sakura')
        ? items.map((item, i) => (
            <Dot
              key={`d${i}`}
              kind={theme}
              item={item}
              height={size.height}
              motion={motion}
            />
          ))
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  abs: {
    position: 'absolute',
  },
});
