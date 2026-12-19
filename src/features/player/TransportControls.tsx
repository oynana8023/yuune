import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { RepeatMode } from '../../core/types';
import { TransportIcon } from '../../design/components/TransportIcon';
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
  const { colors } = useTheme();
  const playSize = compact ? 56 : 68;
  const sideSize = compact ? 24 : 28;

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={shuffle ? '关闭随机播放' : '开启随机播放'}
        hitSlop={8}
        onPress={onToggleShuffle}
        style={styles.sideButton}
      >
        <Text
          style={[
            styles.modeText,
            { color: shuffle ? colors.accent : colors.textMuted },
          ]}
        >
          ⇄
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="上一首"
        hitSlop={8}
        onPress={onPrevious}
        style={styles.sideButton}
      >
        <TransportIcon name="prev" size={sideSize} color={colors.text} />
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={playing ? '暂停' : '播放'}
        onPress={onTogglePlay}
        style={[
          styles.playButton,
          {
            width: playSize,
            height: playSize,
            borderRadius: radius.full,
            backgroundColor: colors.accent,
          },
        ]}
      >
        <TransportIcon
          name={playing ? 'pause' : 'play'}
          size={playSize * 0.42}
          color={colors.onAccent}
        />
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="下一首"
        hitSlop={8}
        onPress={onNext}
        style={styles.sideButton}
      >
        <TransportIcon name="next" size={sideSize} color={colors.text} />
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
        style={styles.sideButton}
      >
        <Text
          style={[
            styles.modeText,
            { color: repeat === 'off' ? colors.textMuted : colors.accent },
          ]}
        >
          {repeat === 'one' ? '↻¹' : '↻'}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space[8],
  },
  sideButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playButton: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeText: {
    fontSize: 20,
    fontWeight: '600',
  },
});
