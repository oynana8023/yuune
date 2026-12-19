import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { motionEnabled } from '../motion';
import { useTheme } from '../theme';

interface EqualizerBarsProps {
  playing: boolean;
  color?: string;
  size?: number;
  barCount?: number;
}

const IDLE_PATTERN = [0.55, 1, 0.7, 0.45];

/** 播放中跳动的迷你均衡器，暂停时保持静止波形。 */
export function EqualizerBars({
  playing,
  color,
  size = 14,
  barCount = 3,
}: EqualizerBarsProps) {
  const { colors, reducedMotion } = useTheme();
  const tint = color ?? colors.accent;
  const values = useRef(
    Array.from({ length: barCount }, () => new Animated.Value(1)),
  ).current;
  const active = playing && motionEnabled(reducedMotion);

  useEffect(() => {
    if (!active) {
      values.forEach((value, index) => {
        value.setValue(IDLE_PATTERN[index % IDLE_PATTERN.length]);
      });
      return;
    }
    const loops = values.map((value, index) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(value, {
            toValue: 0.3,
            duration: 340 + index * 90,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(value, {
            toValue: 1,
            duration: 420 + index * 70,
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
  }, [active, values]);

  const barWidth = Math.max(2, size * 0.22);
  const gap = Math.max(1.5, size * 0.16);

  return (
    <View style={[styles.row, { height: size, gap }]}>
      {values.map((value, index) => (
        <Animated.View
          key={index}
          style={{
            width: barWidth,
            height: size,
            borderRadius: barWidth,
            backgroundColor: tint,
            transform: [{ scaleY: value }],
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
