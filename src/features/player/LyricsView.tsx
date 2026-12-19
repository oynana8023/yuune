import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { LyricLine } from '../../core/types';
import { space } from '../../design/tokens';
import { useTheme } from '../../design/theme';

interface LyricsViewProps {
  lines: LyricLine[];
  activeIndex: number;
  variant: 'inline' | 'stage' | 'landscape';
  onPressLine?: (line: LyricLine) => void;
}

/** 以当前位置为中心展示歌词窗口，当前行高亮放大，其余行渐隐。 */
export function LyricsView({
  lines,
  activeIndex,
  variant,
  onPressLine,
}: LyricsViewProps) {
  const { colors } = useTheme();

  if (lines.length === 0) {
    return null;
  }

  const safeIndex = activeIndex < 0 ? 0 : activeIndex;
  const radiusCount = variant === 'stage' ? 3 : 2;
  const start = Math.max(0, safeIndex - radiusCount);
  const end = Math.min(lines.length - 1, safeIndex + radiusCount);
  const visible: { line: LyricLine; index: number }[] = [];
  for (let i = start; i <= end; i += 1) {
    visible.push({ line: lines[i], index: i });
  }

  const activeFontSize =
    variant === 'stage' ? 26 : variant === 'landscape' ? 20 : 19;
  const idleFontSize =
    variant === 'stage' ? 16 : variant === 'landscape' ? 14 : 14;

  return (
    <View
      style={[
        styles.root,
        variant === 'inline' ? styles.inlineRoot : null,
        variant === 'stage' ? styles.stageRoot : null,
      ]}
    >
      {visible.map(({ line, index }) => {
        const isActive = index === safeIndex;
        const distance = Math.abs(index - safeIndex);
        const content = (
          <Text
            numberOfLines={2}
            style={[
              styles.line,
              {
                fontSize: isActive ? activeFontSize : idleFontSize,
                fontWeight: isActive ? '700' : '400',
                color: isActive ? colors.text : colors.textMuted,
                opacity: isActive ? 1 : distance === 1 ? 0.7 : 0.38,
              },
            ]}
          >
            {line.text}
          </Text>
        );
        if (onPressLine) {
          return (
            <Pressable
              key={`${index}-${line.time}`}
              accessibilityRole="button"
              accessibilityLabel={line.text}
              onPress={() => onPressLine(line)}
              style={styles.lineWrap}
            >
              {content}
            </Pressable>
          );
        }
        return (
          <View key={`${index}-${line.time}`} style={styles.lineWrap}>
            {content}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space[16],
  },
  inlineRoot: {
    paddingVertical: space[8],
  },
  stageRoot: {
    paddingVertical: space[24],
  },
  lineWrap: {
    paddingVertical: space[8],
    alignItems: 'center',
  },
  line: {
    textAlign: 'center',
    lineHeight: 30,
  },
});
