import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { withAlpha } from '../color';
import { motionEnabled } from '../motion';
import { radius } from '../tokens';
import { useTheme } from '../theme';
import { Cover } from './Cover';
import { Icon } from './Icon';

interface VinylCoverProps {
  uri?: string;
  title: string;
  size: number;
  playing: boolean;
  borderRadius?: number;
  glow?: boolean;
  interactive?: boolean;
}

const GROOVES = [0.92, 0.82, 0.72, 0.62];

/** 带光晕的大封面：轻点可在方圆封面与旋转黑胶唱片之间切换。 */
export function VinylCover({
  uri,
  title,
  size,
  playing,
  borderRadius = radius[28],
  glow = true,
  interactive = true,
}: VinylCoverProps) {
  const { colors, mode, reducedMotion } = useTheme();
  const [vinyl, setVinyl] = useState(false);
  const spin = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0.5)).current;
  const animate = vinyl && playing && motionEnabled(reducedMotion);
  const breathing = playing && motionEnabled(reducedMotion);

  useEffect(() => {
    if (!animate) {
      spin.stopAnimation();
      spin.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 14000,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [animate, spin]);

  useEffect(() => {
    if (!breathing) {
      pulse.stopAnimation();
      pulse.setValue(0.5);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 2600,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 2600,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [breathing, pulse]);

  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const glowScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.96, 1.06],
  });
  const innerGlowScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.98, 1.03],
  });
  const glowOpacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.78, 1],
  });

  const stage = size + 44;
  const glowSize = size * 1.24;
  const glowOffset = (stage - glowSize) / 2;
  const innerGlow = size * 1.08;
  const innerOffset = (stage - innerGlow) / 2;
  const labelSize = size * 0.46;
  const labelOffset = (size - labelSize) / 2;
  const holeSize = Math.max(4, size * 0.05);

  return (
    <View style={[styles.stage, { width: stage, height: stage }]}>
      {glow ? (
        <>
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: glowOffset,
              top: glowOffset,
              width: glowSize,
              height: glowSize,
              borderRadius: glowSize / 2,
              backgroundColor: withAlpha(
                colors.accent,
                mode === 'dark' ? 0.16 : 0.13,
              ),
              opacity: glowOpacity,
              transform: [{ scale: glowScale }],
            }}
          />
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: innerOffset,
              top: innerOffset,
              width: innerGlow,
              height: innerGlow,
              borderRadius: innerGlow / 2,
              backgroundColor: withAlpha(
                colors.accent,
                mode === 'dark' ? 0.22 : 0.18,
              ),
              opacity: glowOpacity,
              transform: [{ scale: innerGlowScale }],
            }}
          />
        </>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={vinyl ? '切回专辑封面' : '切换为黑胶唱片'}
        disabled={!interactive}
        onPress={() => setVinyl(prev => !prev)}
        style={({ pressed }) => [
          styles.press,
          {
            width: size,
            height: size,
            borderRadius: vinyl ? size / 2 : borderRadius,
            backgroundColor: vinyl ? '#161210' : colors.surface,
            shadowColor: colors.accent,
            shadowOpacity: mode === 'dark' ? 0.45 : 0.32,
            shadowRadius: 22,
            shadowOffset: { width: 0, height: 12 },
            elevation: 14,
          },
          pressed && interactive ? styles.pressed : null,
        ]}
      >
        {vinyl ? (
          <>
            <Animated.View
              style={{
                width: size,
                height: size,
                borderRadius: size / 2,
                backgroundColor: '#161210',
                transform: [{ rotate }],
              }}
            >
              {GROOVES.map(ratio => {
                const grooveSize = size * ratio;
                const offset = (size - grooveSize) / 2;
                return (
                  <View
                    key={ratio}
                    style={{
                      position: 'absolute',
                      left: offset,
                      top: offset,
                      width: grooveSize,
                      height: grooveSize,
                      borderRadius: grooveSize / 2,
                      borderWidth: 1,
                      borderColor: 'rgba(255, 255, 255, 0.07)',
                    }}
                  />
                );
              })}
              <View
                style={{
                  position: 'absolute',
                  left: labelOffset,
                  top: labelOffset,
                  width: labelSize,
                  height: labelSize,
                  borderRadius: labelSize / 2,
                  overflow: 'hidden',
                }}
              >
                <Cover
                  uri={uri}
                  title={title}
                  size={labelSize}
                  borderRadius={labelSize / 2}
                />
              </View>
              <View
                style={{
                  position: 'absolute',
                  left: (size - holeSize) / 2,
                  top: (size - holeSize) / 2,
                  width: holeSize,
                  height: holeSize,
                  borderRadius: holeSize / 2,
                  backgroundColor: colors.background,
                }}
              />
            </Animated.View>
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: size * 0.14,
                top: size * 0.02,
                width: size * 0.22,
                height: size * 0.96,
                borderRadius: size * 0.11,
                backgroundColor: 'rgba(255, 255, 255, 0.07)',
                transform: [{ rotate: '22deg' }],
              }}
            />
          </>
        ) : (
          <>
            <Cover
              uri={uri}
              title={title}
              size={size}
              borderRadius={borderRadius}
            />
            {interactive ? (
              <View
                style={[
                  styles.badge,
                  {
                    backgroundColor:
                      mode === 'dark'
                        ? 'rgba(18, 16, 14, 0.6)'
                        : 'rgba(255, 255, 255, 0.78)',
                    borderColor: colors.border,
                  },
                ]}
              >
                <Icon
                  name="disc"
                  size={Math.max(13, size * 0.085)}
                  color={colors.text}
                />
              </View>
            ) : null}
          </>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  press: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    transform: [{ scale: 0.97 }],
  },
  badge: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
