import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { withAlpha } from '../color';
import { motionEnabled } from '../motion';
import { useTheme } from '../theme';

interface AmbientBackdropProps {
  /** 柔光强度，0~1，默认 1 */
  intensity?: number;
}

/** 全屏氛围柔光：几枚缓慢漂移的大色斑，跟随封面取色主色。 */
export function AmbientBackdrop({ intensity = 1 }: AmbientBackdropProps) {
  const { colors, mode, reducedMotion } = useTheme();
  const driftA = useRef(new Animated.Value(0.5)).current;
  const driftB = useRef(new Animated.Value(0.5)).current;
  const driftC = useRef(new Animated.Value(0.5)).current;

  useEffect(() => {
    if (!motionEnabled(reducedMotion)) {
      driftA.setValue(0.5);
      driftB.setValue(0.5);
      driftC.setValue(0.5);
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
    const loops = [
      makeLoop(driftA, 9000),
      makeLoop(driftB, 12000),
      makeLoop(driftC, 15000),
    ];
    loops.forEach(loop => loop.start());
    return () => {
      loops.forEach(loop => loop.stop());
    };
  }, [driftA, driftB, driftC, reducedMotion]);

  const dark = mode === 'dark';
  const opacity = (dark ? 0.9 : 1) * intensity;
  const warm = dark ? '#FFB98F' : '#FFC7A1';
  const lavender = dark ? '#9C8CFF' : '#C9B8FF';

  const moveA = {
    transform: [
      {
        translateX: driftA.interpolate({
          inputRange: [0, 1],
          outputRange: [-26, 26],
        }),
      },
      {
        translateY: driftA.interpolate({
          inputRange: [0, 1],
          outputRange: [-12, 22],
        }),
      },
      {
        scale: driftA.interpolate({
          inputRange: [0, 1],
          outputRange: [1, 1.12],
        }),
      },
    ],
  };
  const moveB = {
    transform: [
      {
        translateX: driftB.interpolate({
          inputRange: [0, 1],
          outputRange: [18, -22],
        }),
      },
      {
        translateY: driftB.interpolate({
          inputRange: [0, 1],
          outputRange: [-18, 18],
        }),
      },
      {
        scale: driftB.interpolate({
          inputRange: [0, 1],
          outputRange: [0.94, 1.1],
        }),
      },
    ],
  };
  const moveC = {
    transform: [
      {
        translateX: driftC.interpolate({
          inputRange: [0, 1],
          outputRange: [-18, 20],
        }),
      },
      {
        translateY: driftC.interpolate({
          inputRange: [0, 1],
          outputRange: [12, -18],
        }),
      },
      {
        scale: driftC.interpolate({
          inputRange: [0, 1],
          outputRange: [1, 1.14],
        }),
      },
    ],
  };

  return (
    <View pointerEvents="none" style={styles.root}>
      <Animated.View
        style={[
          styles.blob,
          styles.blobTop,
          moveA,
          {
            opacity,
            backgroundColor: withAlpha(colors.accent, dark ? 0.32 : 0.26),
          },
        ]}
      />
      <Animated.View
        style={[
          styles.blob,
          styles.blobLeft,
          moveB,
          {
            opacity,
            backgroundColor: withAlpha(warm, dark ? 0.16 : 0.34),
          },
        ]}
      />
      <Animated.View
        style={[
          styles.blob,
          styles.blobBottom,
          moveC,
          {
            opacity,
            backgroundColor: withAlpha(lavender, dark ? 0.16 : 0.2),
          },
        ]}
      />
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
  blob: {
    position: 'absolute',
  },
  blobTop: {
    width: 320,
    height: 320,
    borderRadius: 160,
    top: -150,
    right: -110,
  },
  blobLeft: {
    width: 280,
    height: 280,
    borderRadius: 140,
    top: 170,
    left: -160,
  },
  blobBottom: {
    width: 360,
    height: 360,
    borderRadius: 180,
    bottom: -210,
    right: -160,
  },
});
