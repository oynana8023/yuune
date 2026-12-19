import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import type { RepeatMode } from '../../core/types';
import { Icon } from '../../design/components/Icon';
import { TransportIcon } from '../../design/components/TransportIcon';
import { motionEnabled } from '../../design/motion';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';

interface TransportControlsProps {
  playing: boolean;
  repeat: RepeatMode;
  shuffle: boolean;
  compact?: boolean;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onCycleRepeat: () => void;
  onToggleShuffle: () => void;
}

export function TransportControls({
  playing,
  repeat,
  shuffle,
  compact = false,
  onTogglePlay,
  onNext,
  onPrevious,
  onCycleRepeat,
  onToggleShuffle,
}: TransportControlsProps) {
  const { colors, mode, reducedMotion } = useTheme();
  const playSize = compact ? 56 : 72;
  const sideSize = compact ? 22 : 26;
  const sideButtonSize = compact ? 42 : 48;
  const pulseA = useRef(new Animated.Value(0)).current;
  const pulseB = useRef(new Animated.Value(0)).current;
  const pulsing = playing && motionEnabled(reducedMotion);

  useEffect(() => {
    if (!pulsing) {
      pulseA.stopAnimation();
      pulseB.stopAnimation();
      pulseA.setValue(0);
      pulseB.setValue(0);
      return;
    }
    const makePulse = (value: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(value, {
            toValue: 1,
            duration: 1900,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(value, {
            toValue: 0,
            duration: 0,
            useNativeDriver: true,
          }),
        ]),
      );
    const loopA = makePulse(pulseA, 0);
    const loopB = makePulse(pulseB, 950);
    loopA.start();
    loopB.start();
    return () => {
      loopA.stop();
      loopB.stop();
    };
  }, [pulseA, pulseB, pulsing]);

  const ringSize = playSize + 18;
  const pulseStyle = (value: Animated.Value) => ({
    position: 'absolute' as const,
    width: ringSize,
    height: ringSize,
    borderRadius: ringSize / 2,
    borderWidth: 2,
    borderColor: colors.accent,
    opacity: value.interpolate({
      inputRange: [0, 0.2, 1],
      outputRange: [0, 0.38, 0],
    }),
    transform: [
      {
        scale: value.interpolate({
          inputRange: [0, 1],
          outputRange: [1, 1.55],
        }),
      },
    ],
  });

  return (
    <View style={[styles.row, compact ? styles.rowCompact : null]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={shuffle ? '关闭随机播放' : '开启随机播放'}
        hitSlop={8}
        onPress={onToggleShuffle}
        style={({ pressed }) => [
          styles.modeButton,
          {
            width: sideButtonSize,
            height: sideButtonSize,
            backgroundColor: shuffle ? colors.accentSoft : 'transparent',
            transform: [{ scale: pressed ? 0.9 : 1 }],
            opacity: pressed ? 0.8 : 1,
          },
        ]}
      >
        <Icon
          name="shuffle"
          size={sideSize}
          color={shuffle ? colors.accent : colors.textMuted}
        />
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="上一首"
        hitSlop={8}
        onPress={onPrevious}
        style={({ pressed }) => [
          styles.sideButton,
          {
            width: sideButtonSize + 4,
            height: sideButtonSize + 4,
            transform: [{ scale: pressed ? 0.88 : 1 }],
            opacity: pressed ? 0.8 : 1,
          },
        ]}
      >
        <TransportIcon name="prev" size={sideSize + 4} color={colors.text} />
      </Pressable>

      <View
        style={{
          width: playSize + 18,
          height: playSize + 18,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            width: playSize + 16,
            height: playSize + 16,
            borderRadius: (playSize + 16) / 2,
            backgroundColor: colors.accentGlow,
            opacity: mode === 'dark' ? 0.5 : 0.55,
          }}
        />
        {pulsing ? (
          <>
            <Animated.View pointerEvents="none" style={pulseStyle(pulseA)} />
            <Animated.View pointerEvents="none" style={pulseStyle(pulseB)} />
          </>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={playing ? '暂停' : '播放'}
          onPress={onTogglePlay}
          style={({ pressed }) => [
            styles.playButton,
            {
              width: playSize,
              height: playSize,
              borderRadius: radius.full,
              backgroundColor: colors.accent,
              shadowColor: colors.accent,
              shadowOpacity: mode === 'dark' ? 0.55 : 0.42,
              shadowRadius: 16,
              shadowOffset: { width: 0, height: 8 },
              elevation: 12,
              transform: [{ scale: pressed ? 0.93 : 1 }],
            },
          ]}
        >
          <TransportIcon
            name={playing ? 'pause' : 'play'}
            size={playSize * 0.4}
            color={colors.onAccent}
          />
        </Pressable>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="下一首"
        hitSlop={8}
        onPress={onNext}
        style={({ pressed }) => [
          styles.sideButton,
          {
            width: sideButtonSize + 4,
            height: sideButtonSize + 4,
            transform: [{ scale: pressed ? 0.88 : 1 }],
            opacity: pressed ? 0.8 : 1,
          },
        ]}
      >
        <TransportIcon name="next" size={sideSize + 4} color={colors.text} />
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          repeat === 'off'
            ? '顺序播放'
            : repeat === 'all'
            ? '列表循环'
            : '单曲循环'
        }
        hitSlop={8}
        onPress={onCycleRepeat}
        style={({ pressed }) => [
          styles.modeButton,
          {
            width: sideButtonSize,
            height: sideButtonSize,
            backgroundColor:
              repeat === 'off' ? 'transparent' : colors.accentSoft,
            transform: [{ scale: pressed ? 0.9 : 1 }],
            opacity: pressed ? 0.8 : 1,
          },
        ]}
      >
        <Icon
          name={repeat === 'one' ? 'repeatOne' : 'repeat'}
          size={sideSize}
          color={repeat === 'off' ? colors.textMuted : colors.accent}
        />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space[4],
  },
  rowCompact: {
    paddingHorizontal: space[8],
  },
  sideButton: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeButton: {
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playButton: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
