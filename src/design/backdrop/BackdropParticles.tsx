import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useEffectLoadFactor } from '../../core/performance/PerformanceTier';
import type { SceneTheme } from './types';
import {
  FireflyArt,
  MapleArt,
  MeteorArt,
  PetalArt,
  RainStreakArt,
  SnowflakeArt,
} from './ParticleArt';

interface FieldProps {
  width: number;
  height: number;
  dark: boolean;
  motion: boolean;
  intensity: number;
}

const rand = (min: number, max: number) => min + Math.random() * (max - min);

/**
 * 统一风场：所有飘落物都向下风（右）偏移，摆幅不再左右对称。
 * 每颗粒子各自左右对称摆动时整体会显得「乱」；共享一个风向与偏置后，
 * 整屏的雪 / 花瓣 / 落叶会像被同一阵风带着走，观感立刻真实很多。
 */
const WIND_BIAS = 0.36;

/**
 * 落地淡出：下落进度走到最后一段时透明度收拢，
 * 让雪 / 花瓣 / 落叶像融进地面薄雾，而不是在屏幕底部凭空消失。
 */
function fallOpacity(fall: Animated.Value, opacity: number) {
  return fall.interpolate({
    inputRange: [0, 0.05, 0.88, 1],
    outputRange: [0, opacity, opacity, 0],
  });
}

/** 自上而下循环下落：progress 0→1；phase 用来错开起始时刻，避免整屏同步 */
function useFall(duration: number, phase: number, motion: boolean) {
  const value = useRef(new Animated.Value(motion ? 0 : phase)).current;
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

/** 0→1→0 往复摆动（横向飘移 / 呼吸闪烁） */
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

const LEAF_COLORS = ['#E2582B', '#D9482B', '#F2A03D', '#C93F2C', '#E8782F'];
const LEAF_VEINS = ['#F6B27A', '#F09A6A', '#FFD08A', '#E88E6A', '#F8C082'];

/* ---------------- 雪 ---------------- */

interface SnowItem {
  x: number;
  size: number;
  far: boolean;
  duration: number;
  phase: number;
  sway: number;
  swayDur: number;
  opacity: number;
}

function SnowParticle({
  item,
  height,
  dark,
  motion,
}: {
  item: SnowItem;
  height: number;
  dark: boolean;
  motion: boolean;
}) {
  const fall = useFall(item.duration, item.phase, motion);
  const sway = useOscillate(item.swayDur, item.phase, motion);
  const color = dark ? '#ffffff' : '#5f7fa8';
  const translateY = fall.interpolate({
    inputRange: [0, 1],
    outputRange: [-70, height + 70],
  });
  const translateX = sway.interpolate({
    inputRange: [0, 1],
    outputRange: [-item.sway * WIND_BIAS, item.sway],
  });

  if (item.far) {
    return (
      <Animated.View
        style={[
          styles.dot,
          {
            left: `${item.x}%`,
            width: item.size,
            height: item.size,
            borderRadius: item.size / 2,
            backgroundColor: color,
            opacity: fallOpacity(fall, item.opacity),
            transform: [{ translateY }, { translateX }],
          },
        ]}
      />
    );
  }

  const rotate = fall.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '60deg'],
  });
  return (
    <Animated.View
      style={[
        styles.abs,
        {
          left: `${item.x}%`,
          top: 0,
          width: item.size,
          height: item.size,
          marginLeft: -item.size / 2,
          opacity: fallOpacity(fall, item.opacity),
          transform: [{ translateY }, { translateX }, { rotate }],
        },
      ]}
    >
      {item.size >= 15 ? (
        <View
          style={[
            styles.halo,
            {
              width: item.size * 2.2,
              height: item.size * 2.2,
              borderRadius: item.size * 1.1,
              left: -item.size * 0.6,
              top: -item.size * 0.6,
              backgroundColor: color,
            },
          ]}
        />
      ) : null}
      <SnowflakeArt color={color} size={item.size} />
    </Animated.View>
  );
}

function SnowField({ height, dark, motion, intensity }: FieldProps) {
  const k = Math.max(0.5, Math.min(1, 0.55 + intensity * 0.45));
  const items = useMemo<SnowItem[]>(() => {
    const list: SnowItem[] = [];
    const far = Math.round(10 * k);
    const mid = Math.round(11 * k);
    const near = Math.round(4 * k);
    for (let i = 0; i < far; i++) {
      list.push({
        x: rand(0, 100),
        size: rand(1.5, 2.8),
        far: true,
        duration: rand(9000, 14000),
        phase: Math.random(),
        sway: rand(3, 9),
        swayDur: rand(4000, 7000),
        opacity: rand(0.3, 0.6),
      });
    }
    for (let i = 0; i < mid; i++) {
      list.push({
        x: rand(0, 100),
        size: rand(8, 12),
        far: false,
        duration: rand(7000, 10500),
        phase: Math.random(),
        sway: rand(8, 18),
        swayDur: rand(3600, 6200),
        opacity: rand(0.42, 0.75),
      });
    }
    for (let i = 0; i < near; i++) {
      list.push({
        x: rand(0, 100),
        size: rand(15, 21),
        far: false,
        duration: rand(5500, 7500),
        phase: Math.random(),
        sway: rand(14, 24),
        swayDur: rand(3000, 5000),
        opacity: rand(0.62, 0.88),
      });
    }
    return list;
  }, [k]);

  return (
    <>
      {items.map((item, i) => (
        <SnowParticle
          key={i}
          item={item}
          height={height}
          dark={dark}
          motion={motion}
        />
      ))}
    </>
  );
}

/* ---------------- 枫叶 ---------------- */

interface LeafItem {
  x: number;
  size: number;
  color: string;
  vein: string;
  duration: number;
  phase: number;
  sway: number;
  swayDur: number;
  rotDur: number;
  opacity: number;
}

function LeafParticle({
  item,
  height,
  motion,
}: {
  item: LeafItem;
  height: number;
  motion: boolean;
}) {
  const fall = useFall(item.duration, item.phase, motion);
  const sway = useOscillate(item.swayDur, item.phase, motion);
  const spin = useFall(item.rotDur, item.phase, motion);
  const translateY = fall.interpolate({
    inputRange: [0, 1],
    outputRange: [-70, height + 70],
  });
  const translateX = sway.interpolate({
    inputRange: [0, 1],
    outputRange: [-item.sway * WIND_BIAS, item.sway],
  });
  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  return (
    <Animated.View
      style={[
        styles.abs,
        {
          left: `${item.x}%`,
          top: 0,
          width: item.size,
          height: item.size,
          marginLeft: -item.size / 2,
          opacity: fallOpacity(fall, item.opacity),
          transform: [{ translateY }, { translateX }, { rotate }],
        },
      ]}
    >
      {item.size >= 28 ? (
        <View
          style={[
            styles.halo,
            {
              width: item.size * 1.5,
              height: item.size * 1.5,
              borderRadius: item.size * 0.75,
              left: -item.size * 0.25,
              top: -item.size * 0.25,
              backgroundColor: item.color,
            },
          ]}
        />
      ) : null}
      <MapleArt color={item.color} vein={item.vein} size={item.size} />
    </Animated.View>
  );
}

function MapleField({ height, motion, intensity }: FieldProps) {
  const k = Math.max(0.5, Math.min(1, 0.55 + intensity * 0.45));
  const items = useMemo<LeafItem[]>(() => {
    const list: LeafItem[] = [];
    const add = (count: number, min: number, max: number) => {
      for (let i = 0; i < count; i++) {
        const ci = Math.floor(rand(0, LEAF_COLORS.length));
        list.push({
          x: rand(0, 100),
          size: rand(min, max),
          color: LEAF_COLORS[ci],
          vein: LEAF_VEINS[ci],
          duration: rand(8000, 12500),
          phase: Math.random(),
          sway: rand(10, 26),
          swayDur: rand(3600, 6400),
          rotDur: rand(4200, 7600),
          opacity: rand(0.68, 0.92),
        });
      }
    };
    add(Math.round(4 * k), 12, 17);
    add(Math.round(7 * k), 18, 25);
    add(Math.round(4 * k), 28, 38);
    return list;
  }, [k]);

  return (
    <>
      {items.map((item, i) => (
        <LeafParticle key={i} item={item} height={height} motion={motion} />
      ))}
    </>
  );
}

/* ---------------- 樱花瓣 ---------------- */

interface PetalItem {
  x: number;
  size: number;
  color: string;
  duration: number;
  phase: number;
  sway: number;
  swayDur: number;
  rotDur: number;
  opacity: number;
  float?: boolean;
  floatY?: number;
}

function PetalParticle({
  item,
  width,
  height,
  motion,
}: {
  item: PetalItem;
  width: number;
  height: number;
  motion: boolean;
}) {
  const fall = useFall(item.duration, item.phase, motion);
  const sway = useOscillate(item.swayDur, item.phase, motion);
  const spin = useFall(item.rotDur, item.phase, motion);

  if (item.float) {
    const translateX = fall.interpolate({
      inputRange: [0, 1],
      outputRange: [-30, width + 30],
    });
    const bob = sway.interpolate({
      inputRange: [0, 1],
      outputRange: [-3, 3],
    });
    return (
      <Animated.View
        style={[
          styles.abs,
          {
            left: `${item.x}%`,
            top: `${item.floatY ?? 88}%`,
            width: item.size,
            height: item.size,
            marginLeft: -item.size / 2,
            opacity: 0.85,
            transform: [{ translateX }, { translateY: bob }],
          },
        ]}
      >
        <PetalArt color={item.color} size={item.size} />
      </Animated.View>
    );
  }

  const translateY = fall.interpolate({
    inputRange: [0, 1],
    outputRange: [-60, height + 60],
  });
  const translateX = sway.interpolate({
    inputRange: [0, 1],
    outputRange: [-item.sway * WIND_BIAS, item.sway],
  });
  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  return (
    <Animated.View
      style={[
        styles.abs,
        {
          left: `${item.x}%`,
          top: 0,
          width: item.size,
          height: item.size,
          marginLeft: -item.size / 2,
          opacity: fallOpacity(fall, item.opacity),
          transform: [{ translateY }, { translateX }, { rotate }],
        },
      ]}
    >
      {item.size >= 22 ? (
        <View
          style={[
            styles.halo,
            {
              width: item.size * 1.6,
              height: item.size * 1.6,
              borderRadius: item.size * 0.8,
              left: -item.size * 0.3,
              top: -item.size * 0.3,
              backgroundColor: item.color,
            },
          ]}
        />
      ) : null}
      <PetalArt color={item.color} size={item.size} />
    </Animated.View>
  );
}

function SakuraField({ width, height, dark, motion, intensity }: FieldProps) {
  const k = Math.max(0.5, Math.min(1, 0.55 + intensity * 0.45));
  const colors = useMemo(
    () =>
      dark
        ? ['#e08fb0', '#d97ba0', '#f0adc4']
        : ['#FF9FBE', '#FF8FB0', '#FFB6CC'],
    [dark],
  );
  const items = useMemo<PetalItem[]>(() => {
    const list: PetalItem[] = [];
    const add = (count: number, min: number, max: number) => {
      for (let i = 0; i < count; i++) {
        list.push({
          x: rand(0, 100),
          size: rand(min, max),
          color: colors[Math.floor(rand(0, colors.length))],
          duration: rand(8200, 13000),
          phase: Math.random(),
          sway: rand(12, 30),
          swayDur: rand(3800, 6600),
          rotDur: rand(4600, 8200),
          opacity: rand(0.72, 0.95),
        });
      }
    };
    add(Math.round(5 * k), 10, 14);
    add(Math.round(8 * k), 15, 20);
    add(Math.round(4 * k), 22, 30);
    const floaters = Math.round(3 * k);
    for (let i = 0; i < floaters; i++) {
      list.push({
        x: rand(0, 70),
        size: rand(10, 15),
        color: colors[Math.floor(rand(0, colors.length))],
        duration: rand(9000, 15000),
        phase: Math.random(),
        sway: 4,
        swayDur: rand(2400, 3800),
        rotDur: 9000,
        opacity: 0.85,
        float: true,
        floatY: rand(84.5, 92),
      });
    }
    return list;
  }, [k, colors]);

  return (
    <>
      {items.map((item, i) => (
        <PetalParticle
          key={i}
          item={item}
          width={width}
          height={height}
          motion={motion}
        />
      ))}
    </>
  );
}

/* ---------------- 萤火 ---------------- */

interface FlyItem {
  x: number;
  y: number;
  size: number;
  xDur: number;
  yDur: number;
  pulseDur: number;
  phase: number;
  dx: number;
  dy: number;
  tilt: number;
}

function FlyParticle({
  item,
  dark,
  motion,
}: {
  item: FlyItem;
  dark: boolean;
  motion: boolean;
}) {
  const moveX = useOscillate(item.xDur, item.phase, motion);
  const moveY = useOscillate(item.yDur, item.phase + 0.31, motion);
  const pulse = useOscillate(item.pulseDur, item.phase + 0.17, motion);
  const translateX = moveX.interpolate({
    inputRange: [0, 1],
    outputRange: [-item.dx, item.dx],
  });
  const translateY = moveY.interpolate({
    inputRange: [0, 1],
    outputRange: [-item.dy, item.dy],
  });
  const opacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.22, 1],
  });
  const scale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.78, 1.18],
  });
  const rotate = moveX.interpolate({
    inputRange: [0, 1],
    outputRange: [`-${item.tilt}deg`, `${item.tilt}deg`],
  });
  return (
    <Animated.View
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
          transform: [{ translateX }, { translateY }, { rotate }, { scale }],
        },
      ]}
    >
      <FireflyArt size={item.size} dark={dark} />
    </Animated.View>
  );
}

function FireflyField({ dark, motion, intensity }: FieldProps) {
  const k = Math.max(0.5, Math.min(1, 0.55 + intensity * 0.45));
  const items = useMemo<FlyItem[]>(() => {
    const list: FlyItem[] = [];
    const count = Math.round(18 * k);
    for (let i = 0; i < count; i++) {
      const near = Math.random() < 0.34;
      list.push({
        x: rand(4, 96),
        y: rand(56, 90),
        size: near ? rand(22, 30) : rand(12, 20),
        xDur: rand(5200, 9800),
        yDur: rand(6200, 11200),
        pulseDur: rand(1800, 3800),
        phase: Math.random(),
        dx: rand(10, 26),
        dy: rand(7, 18),
        tilt: rand(6, 16),
      });
    }
    return list;
  }, [k]);

  return (
    <>
      {items.map((item, i) => (
        <FlyParticle key={i} item={item} dark={dark} motion={motion} />
      ))}
    </>
  );
}

/* ---------------- 雨 ---------------- */

interface RainItem {
  x: number;
  length: number;
  width: number;
  duration: number;
  phase: number;
  opacity: number;
  drift: number;
  near: boolean;
  far: boolean;
}

function RainStreak({
  item,
  height,
  dark,
  motion,
}: {
  item: RainItem;
  height: number;
  dark: boolean;
  motion: boolean;
}) {
  const fall = useFall(item.duration, item.phase, motion);
  const translateY = fall.interpolate({
    inputRange: [0, 1],
    outputRange: [-90, height + 90],
  });
  const translateX = fall.interpolate({
    inputRange: [0, 1],
    outputRange: [item.drift, -item.drift * 1.6],
  });
  return (
    <Animated.View
      style={[
        styles.abs,
        {
          left: `${item.x}%`,
          top: 0,
          width: item.width,
          height: item.length,
          opacity: item.opacity,
          transform: [{ translateY }, { translateX }, { rotate: '9deg' }],
        },
      ]}
    >
      <RainStreakArt
        width={item.width}
        height={item.length}
        dark={dark}
        near={item.near}
      />
    </Animated.View>
  );
}

const RIPPLES = [
  { x: 20, y: 86.5, w: 46, h: 11 },
  { x: 52, y: 89, w: 62, h: 14 },
  { x: 82, y: 87.5, w: 44, h: 11 },
  { x: 35, y: 92.5, w: 52, h: 12 },
  { x: 72, y: 96, w: 38, h: 9 },
];

function Ripple({
  index,
  ring,
  dark,
  motion,
}: {
  index: number;
  ring: { x: number; y: number; w: number; h: number };
  dark: boolean;
  motion: boolean;
}) {
  const progress = useFall(2400, index / RIPPLES.length, motion);
  const scale = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0.3, 1.35],
  });
  const opacity = progress.interpolate({
    inputRange: [0, 0.12, 0.55, 1],
    outputRange: [0, 0.62, 0.32, 0],
  });
  const splash = progress.interpolate({
    inputRange: [0, 0.1, 0.28, 0.4, 1],
    outputRange: [0, 0.75, 0.25, 0, 0],
  });
  const rim = dark ? 'rgba(200,222,255,0.85)' : 'rgba(255,255,255,0.95)';
  return (
    <Animated.View
      style={[
        styles.abs,
        {
          left: `${ring.x}%`,
          top: `${ring.y}%`,
          width: ring.w,
          height: ring.h,
          marginLeft: -ring.w / 2,
          marginTop: -ring.h / 2,
        },
      ]}
    >
      <Animated.View
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: ring.w,
          height: ring.h,
          borderRadius: ring.h / 2,
          borderWidth: 1.1,
          borderColor: rim,
          opacity,
          transform: [{ scale }],
        }}
      />
      <Animated.View
        style={{
          position: 'absolute',
          left: ring.w * 0.16,
          top: ring.h * 0.16,
          width: ring.w * 0.68,
          height: ring.h * 0.68,
          borderRadius: ring.h / 2,
          borderWidth: 0.8,
          borderColor: rim,
          opacity,
          transform: [{ scale }],
        }}
      />
      <Animated.View
        style={{
          position: 'absolute',
          left: ring.w / 2 - 1,
          top: -7,
          width: 3,
          height: 7,
          borderRadius: 1.5,
          backgroundColor: rim,
          opacity: splash,
        }}
      />
    </Animated.View>
  );
}

function RainField({ dark, motion, intensity, height }: FieldProps) {
  const k = Math.max(0.5, Math.min(1, 0.55 + intensity * 0.45));
  const items = useMemo<RainItem[]>(() => {
    const list: RainItem[] = [];
    // 远景雨雾（细、短、慢）
    const far = Math.round(22 * k);
    for (let i = 0; i < far; i++) {
      list.push({
        x: rand(0, 110),
        length: rand(10, 18),
        width: 0.9,
        duration: rand(1150, 1650),
        phase: Math.random(),
        opacity: rand(0.12, 0.24),
        drift: rand(10, 18),
        near: false,
        far: true,
      });
    }
    // 中景雨丝
    const mid = Math.round(20 * k);
    for (let i = 0; i < mid; i++) {
      list.push({
        x: rand(0, 110),
        length: rand(18, 30),
        width: 1.4,
        duration: rand(850, 1250),
        phase: Math.random(),
        opacity: rand(0.24, 0.44),
        drift: rand(18, 30),
        near: false,
        far: false,
      });
    }
    // 近景亮雨滴
    const near = Math.round(10 * k);
    for (let i = 0; i < near; i++) {
      list.push({
        x: rand(0, 110),
        length: rand(32, 48),
        width: 2.1,
        duration: rand(580, 860),
        phase: Math.random(),
        opacity: rand(0.42, 0.68),
        drift: rand(28, 44),
        near: true,
        far: false,
      });
    }
    return list;
  }, [k]);

  return (
    <>
      {items.map((item, i) => (
        <RainStreak
          key={i}
          item={item}
          height={height}
          dark={dark}
          motion={motion}
        />
      ))}
      {RIPPLES.map((ring, i) => (
        <Ripple
          key={`r${i}`}
          index={i}
          ring={ring}
          dark={dark}
          motion={motion}
        />
      ))}
    </>
  );
}

/* ---------------- 流星 ---------------- */

interface StarItem {
  x: number;
  y: number;
  size: number;
  duration: number;
  phase: number;
  opacity: number;
}

function StarParticle({
  item,
  motion,
}: {
  item: StarItem;
  motion: boolean;
}) {
  const twinkle = useOscillate(item.duration, item.phase, motion);
  const opacity = twinkle.interpolate({
    inputRange: [0, 1],
    outputRange: [item.opacity * 0.25, item.opacity],
  });
  return (
    <Animated.View
      style={[
        styles.dot,
        {
          left: `${item.x}%`,
          top: `${item.y}%`,
          width: item.size,
          height: item.size,
          borderRadius: item.size / 2,
          backgroundColor: '#ffffff',
          opacity,
        },
      ]}
    />
  );
}

interface MeteorItem {
  x: number;
  y: number;
  length: number;
  angle: number;
  distance: number;
  duration: number;
  phase: number;
  near: boolean;
}

/**
 * 流星统一朝左下（↙）划落：与卡片内流星方向一致。
 * 头部在 MeteorArt 右端，旋转 (180 - angle) 度后指向左下。
 */
function MeteorStreak({
  item,
  dark,
  motion,
}: {
  item: MeteorItem;
  dark: boolean;
  motion: boolean;
}) {
  const progress = useFall(item.duration, item.phase, motion);
  const rad = (item.angle * Math.PI) / 180;
  const dx = -Math.cos(rad) * item.distance;
  const dy = Math.sin(rad) * item.distance;
  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, dx],
  });
  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, dy],
  });
  const opacity = progress.interpolate({
    inputRange: [0, 0.08, 0.7, 1],
    outputRange: [0, 1, 0.85, 0],
  });
  return (
    <Animated.View
      style={[
        styles.abs,
        {
          left: `${item.x}%`,
          top: `${item.y}%`,
          width: item.length,
          height: 18,
          opacity,
          transform: [
            { translateX },
            { translateY },
            { rotate: `${180 - item.angle}deg` },
          ],
        },
      ]}
    >
      <MeteorArt
        length={item.length}
        height={18}
        dark={dark}
        compact={!item.near}
      />
    </Animated.View>
  );
}

function SmokePuff({
  index,
  dark,
  motion,
}: {
  index: number;
  dark: boolean;
  motion: boolean;
}) {
  const progress = useFall(5200, index / 4, motion);
  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -76],
  });
  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 20],
  });
  const scale = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0.45, 2.2],
  });
  const opacity = progress.interpolate({
    inputRange: [0, 0.18, 0.62, 1],
    outputRange: [0, 0.5, 0.3, 0],
  });
  return (
    <Animated.View
      style={[
        styles.dot,
        {
          left: '75.9%',
          top: '76%',
          width: 9,
          height: 9,
          borderRadius: 5,
          backgroundColor: dark
            ? 'rgba(180,196,236,1)'
            : 'rgba(255,248,238,1)',
          opacity,
          transform: [{ translateX }, { translateY }, { scale }],
        },
      ]}
    />
  );
}

function MeteorField({ dark, motion, intensity }: FieldProps) {
  const k = Math.max(0.5, Math.min(1, 0.55 + intensity * 0.45));
  const stars = useMemo<StarItem[]>(() => {
    const list: StarItem[] = [];
    const count = Math.round(42 * k);
    for (let i = 0; i < count; i++) {
      list.push({
        x: rand(0, 100),
        y: rand(1, 56),
        size: rand(1.2, 2.7),
        duration: rand(2400, 5600),
        phase: Math.random(),
        opacity: rand(0.35, 0.95),
      });
    }
    return list;
  }, [k]);
  const meteors = useMemo<MeteorItem[]>(() => {
    const list: MeteorItem[] = [];
    const count = Math.round(7 * k);
    for (let i = 0; i < count; i++) {
      const near = i % 3 === 0;
      list.push({
        x: rand(52, 104),
        y: rand(3, 34),
        length: near ? rand(108, 152) : rand(64, 104),
        angle: rand(21, 31),
        distance: rand(240, 380),
        duration: rand(950, 1500),
        phase: Math.random(),
        near,
      });
    }
    return list;
  }, [k]);

  return (
    <>
      {dark
        ? stars.map((item, i) => (
            <StarParticle key={`s${i}`} item={item} motion={motion} />
          ))
        : null}
      {meteors.map((item, i) => (
        <MeteorStreak
          key={`m${i}`}
          item={item}
          dark={dark}
          motion={motion}
        />
      ))}
      {[0, 1, 2, 3].map(i => (
        <SmokePuff key={`p${i}`} index={i} dark={dark} motion={motion} />
      ))}
    </>
  );
}

/* ---------------- 汇总 ---------------- */

export function BackdropParticles({
  theme,
  width,
  height,
  dark,
  motion,
  intensity,
}: FieldProps & { theme: SceneTheme }) {
  // 设备性能降级：低端机上按比例减少粒子数量，
  // 避免矢量场景层 + 粒子场同时铺满导致 ANR / OOM 闪退。
  const loadFactor = useEffectLoadFactor();
  const effectiveIntensity = intensity * loadFactor;
  const props: FieldProps = {
    width,
    height,
    dark,
    motion,
    intensity: effectiveIntensity,
  };
  let field: React.ReactNode = null;
  if (theme === 'snow') {
    field = <SnowField {...props} />;
  } else if (theme === 'maple') {
    field = <MapleField {...props} />;
  } else if (theme === 'sakura') {
    field = <SakuraField {...props} />;
  } else if (theme === 'firefly') {
    field = <FireflyField {...props} />;
  } else if (theme === 'rain') {
    field = <RainField {...props} />;
  } else if (theme === 'meteor') {
    field = <MeteorField {...props} />;
  }
  return (
    <View pointerEvents="none" style={styles.root}>
      {field}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
  },
  abs: {
    position: 'absolute',
  },
  dot: {
    position: 'absolute',
  },
  halo: {
    position: 'absolute',
    opacity: 0.14,
  },
});
