import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  View,
  type DimensionValue,
} from 'react-native';
import { withAlpha } from '../color';
import { motionEnabled } from '../motion';
import { useTheme } from '../theme';

interface StageFxProps {
  /** 是否显示舞台光束，默认开启 */
  beams?: boolean;
  /** 漂浮粒子数量，0 为关闭 */
  particles?: number;
  /** 整体强度 0~1，默认 1 */
  intensity?: number;
}

const PARTICLES = [
  { left: 0.08, top: 0.72, size: 5, delay: 0, duration: 7200 },
  { left: 0.16, top: 0.48, size: 3, delay: 1200, duration: 8200 },
  { left: 0.27, top: 0.8, size: 4, delay: 2300, duration: 6800 },
  { left: 0.38, top: 0.62, size: 3, delay: 600, duration: 9000 },
  { left: 0.52, top: 0.76, size: 6, delay: 1800, duration: 7600 },
  { left: 0.64, top: 0.52, size: 3, delay: 3000, duration: 8600 },
  { left: 0.76, top: 0.7, size: 4, delay: 900, duration: 7200 },
  { left: 0.86, top: 0.6, size: 5, delay: 2600, duration: 8000 },
  { left: 0.93, top: 0.82, size: 3, delay: 500, duration: 9400 },
  { left: 0.46, top: 0.38, size: 3, delay: 3500, duration: 7800 },
];

/** 歌词舞台/播放页的光束与漂浮粒子特效，全部由原生驱动的 View 动画构成。 */
export function StageFx({
  beams = true,
  particles = 0,
  intensity = 1,
}: StageFxProps) {
  const { colors, mode, reducedMotion } = useTheme();
  const motion = motionEnabled(reducedMotion);
  const beamA = useRef(new Animated.Value(0.5)).current;
  const beamB = useRef(new Animated.Value(0.5)).current;
  const particleValues = useRef(
    PARTICLES.map(() => new Animated.Value(0.5)),
  ).current;
  const count = Math.max(0, Math.min(particles, PARTICLES.length));

  useEffect(() => {
    if (!motion) {
      beamA.setValue(0.5);
      beamB.setValue(0.5);
      return;
    }
    const makeLoop = (value: Animated.Value, duration: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(value, {
            toValue: 1,
            duration,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(value, {
            toValue: 0,
            duration,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
      );
    const loopA = makeLoop(beamA, 15000);
    const loopB = makeLoop(beamB, 19000);
    loopA.start();
    loopB.start();
    return () => {
      loopA.stop();
      loopB.stop();
    };
  }, [beamA, beamB, motion]);

  useEffect(() => {
    const activeValues = particleValues.slice(0, count);
    if (!motion) {
      activeValues.forEach(value => value.setValue(0.5));
      return;
    }
    const loops = activeValues.map((value, index) => {
      const item = PARTICLES[index];
      value.setValue(0);
      return Animated.loop(
        Animated.sequence([
          Animated.delay(item.delay),
          Animated.timing(value, {
            toValue: 1,
            duration: item.duration,
            easing: Easing.linear,
            useNativeDriver: true,
          }),
          Animated.timing(value, {
            toValue: 0,
            duration: 0,
            useNativeDriver: true,
          }),
        ]),
      );
    });
    loops.forEach(loop => loop.start());
    return () => {
      loops.forEach(loop => loop.stop());
    };
  }, [count, motion, particleValues]);

  const dark = mode === 'dark';
  const beamAOpacity = beamA.interpolate({
    inputRange: [0, 1],
    outputRange: [0.55, 1],
  });
  const beamBOpacity = beamB.interpolate({
    inputRange: [0, 1],
    outputRange: [0.5, 0.95],
  });
  const beamAX = beamA.interpolate({
    inputRange: [0, 1],
    outputRange: [-18, 18],
  });
  const beamAY = beamA.interpolate({
    inputRange: [0, 1],
    outputRange: [-14, 16],
  });
  const beamBX = beamB.interpolate({
    inputRange: [0, 1],
    outputRange: [16, -18],
  });
  const beamBY = beamB.interpolate({
    inputRange: [0, 1],
    outputRange: [16, -14],
  });

  return (
    <View pointerEvents="none" style={styles.root}>
      {beams ? (
        <>
          <Animated.View
            style={[
              styles.beam,
              {
                width: 150,
                height: 840,
                left: -130,
                top: -160,
                backgroundColor: withAlpha(
                  colors.accent,
                  (dark ? 0.15 : 0.11) * intensity,
                ),
                opacity: beamAOpacity,
                transform: [
                  { translateX: beamAX },
                  { translateY: beamAY },
                  { rotate: '24deg' },
                ],
              },
            ]}
          />
          <Animated.View
            style={[
              styles.beam,
              {
                width: 86,
                height: 760,
                right: -70,
                top: -150,
                backgroundColor: withAlpha(
                  '#FFC49B',
                  (dark ? 0.11 : 0.24) * intensity,
                ),
                opacity: beamBOpacity,
                transform: [
                  { translateX: beamBX },
                  { translateY: beamBY },
                  { rotate: '-19deg' },
                ],
              },
            ]}
          />
          <Animated.View
            style={[
              styles.beam,
              {
                width: 58,
                height: 700,
                left: 92,
                bottom: -280,
                backgroundColor: withAlpha(
                  '#C9B8FF',
                  (dark ? 0.14 : 0.15) * intensity,
                ),
                opacity: beamAOpacity,
                transform: [{ translateY: beamBY }, { rotate: '-32deg' }],
              },
            ]}
          />
        </>
      ) : null}

      {PARTICLES.slice(0, count).map((item, index) => {
        const value = particleValues[index];
        const translateY = value.interpolate({
          inputRange: [0, 1],
          outputRange: [26, -132],
        });
        const opacity = value.interpolate({
          inputRange: [0, 0.12, 0.7, 1],
          outputRange: [0, 0.55, 0.4, 0],
        });
        const scale = value.interpolate({
          inputRange: [0, 1],
          outputRange: [0.6, 1.15],
        });
        return (
          <Animated.View
            key={index}
            style={{
              position: 'absolute',
              left: `${item.left * 100}%` as DimensionValue,
              top: `${item.top * 100}%` as DimensionValue,
              width: item.size,
              height: item.size,
              borderRadius: item.size / 2,
              backgroundColor:
                index % 2 === 1
                  ? withAlpha('#FFD1AE', (dark ? 0.7 : 0.6) * intensity)
                  : withAlpha(colors.accent, (dark ? 0.7 : 0.55) * intensity),
              opacity,
              transform: [{ translateY }, { scale }],
            }}
          />
        );
      })}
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
  beam: {
    position: 'absolute',
    borderRadius: 999,
  },
});
