import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { LyricLine } from '../../core/types';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';

interface LyricsViewProps {
  lines: LyricLine[];
  activeIndex: number;
  variant: 'inline' | 'stage' | 'landscape';
  onPressLine?: (line: LyricLine) => void;
}

/** 以当前位置为中心展示歌词窗口，当前行放大加粗并用主色标记，其余行渐隐。 */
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
    variant === 'stage' ? 30 : variant === 'landscape' ? 21 : 20;
  const idleFontSize =
    variant === 'stage' ? 17 : variant === 'landscape' ? 14 : 14;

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
        const fontSize = isActive ? activeFontSize : idleFontSize;
        return (
          <Pressable
            key={`${index}-${line.time}`}
            accessibilityRole={onPressLine ? 'button' : undefined}
            accessibilityLabel={line.text}
            disabled={!onPressLine}
            onPress={() => onPressLine?.(line)}
            style={[
              styles.lineWrap,
              variant === 'stage' ? styles.stageLineWrap : null,
              isActive ? styles.activeWrap : null,
            ]}
          >
            <Text
              numberOfLines={2}
              style={[
                styles.line,
                {
                  fontSize,
                  lineHeight: isActive ? fontSize * 1.36 : fontSize * 1.55,
                  fontWeight: isActive ? '800' : '500',
                  color: isActive ? colors.text : colors.textMuted,
                  opacity: isActive ? 1 : distance === 1 ? 0.62 : 0.32,
                },
              ]}
            >
              {line.text}
            </Text>
            {isActive ? (
              <View
                style={[styles.activeBar, { backgroundColor: colors.accent }]}
              />
            ) : null}
          </Pressable>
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
    alignSelf: 'stretch',
  },
  stageLineWrap: {
    paddingVertical: space[12],
  },
  activeWrap: {
    paddingVertical: space[10],
  },
  line: {
    textAlign: 'center',
    letterSpacing: 0.3,
  },
  activeBar: {
    width: 22,
    height: 3,
    borderRadius: radius.full,
    marginTop: space[10],
  },
});
