import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import type { LyricLine } from '../../core/types';
import { motionEnabled } from '../../design/motion';
import { space, type ThemeColors } from '../../design/tokens';
import { useTheme } from '../../design/theme';

interface LyricsViewProps {
  lines: LyricLine[];
  activeIndex: number;
  variant: 'inline' | 'stage' | 'landscape';
  onPressLine?: (line: LyricLine) => void;
}

interface LyricRowProps {
  line: LyricLine;
  isActive: boolean;
  distance: number;
  fontSize: number;
  lineHeight: number;
  variant: LyricsViewProps['variant'];
  colors: ThemeColors;
  animate: boolean;
  onPressLine?: (line: LyricLine) => void;
}

function displayUnits(text: string): number {
  let units = 0;
  for (const char of text) {
    units += /[\u2e80-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]/.test(char)
      ? 1
      : 0.56;
  }
  return Math.max(units, 1);
}

function fitFontSize(text: string, base: number, maxWidth: number): number {
  const fitted = maxWidth / displayUnits(text);
  return Math.max(Math.round(base * 0.72), Math.min(base, fitted));
}

function LyricRow({
  line,
  isActive,
  distance,
  fontSize,
  lineHeight,
  variant,
  colors,
  animate,
  onPressLine,
}: LyricRowProps) {
  const focus = useRef(new Animated.Value(isActive ? 1 : 0)).current;

  useEffect(() => {
    if (!animate) {
      focus.setValue(isActive ? 1 : 0);
      return;
    }
    Animated.timing(focus, {
      toValue: isActive ? 1 : 0,
      duration: isActive ? 340 : 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [animate, focus, isActive]);

  const translateY = focus.interpolate({
    inputRange: [0, 1],
    outputRange: [8, 0],
  });
  const scale = focus.interpolate({
    inputRange: [0, 1],
    outputRange: [0.96, 1],
  });
  const opacity = isActive
    ? focus
    : distance === 1
    ? 0.5
    : variant === 'stage'
    ? 0.24
    : 0.3;

  return (
    <Pressable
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
      <Animated.View
        style={[
          variant === 'stage' ? styles.stageContent : styles.inlineContent,
          { opacity, transform: [{ translateY }, { scale }] },
        ]}
      >
        <Text
          numberOfLines={2}
          style={[
            styles.line,
            {
              fontSize,
              lineHeight,
              fontWeight: isActive ? '800' : '500',
              color: isActive ? colors.text : colors.textMuted,
              letterSpacing: isActive && variant === 'stage' ? 0.2 : 0,
            },
          ]}
        >
          {line.text}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

/** 以当前位置为中心的干净歌词窗口：当前行放大加粗，上下行按距离渐隐。 */
export function LyricsView({
  lines,
  activeIndex,
  variant,
  onPressLine,
}: LyricsViewProps) {
  const { colors, reducedMotion } = useTheme();
  const { width } = useWindowDimensions();

  if (lines.length === 0) {
    return null;
  }

  const safeIndex =
    activeIndex < 0 ? 0 : Math.min(activeIndex, lines.length - 1);
  const radiusCount = variant === 'landscape' ? 1 : 2;
  const start = Math.max(0, safeIndex - radiusCount);
  const end = Math.min(lines.length - 1, safeIndex + radiusCount);
  const visible: { line: LyricLine; index: number }[] = [];
  for (let i = start; i <= end; i += 1) {
    visible.push({ line: lines[i], index: i });
  }

  const maxWidth =
    variant === 'stage'
      ? Math.max(220, width - 64)
      : variant === 'landscape'
      ? Math.max(180, width * 0.42)
      : Math.max(200, width - 96);
  const activeBase =
    variant === 'stage' ? 30 : variant === 'landscape' ? 22 : 21;
  const idleBase = variant === 'stage' ? 19 : variant === 'landscape' ? 15 : 15;
  const animate = motionEnabled(reducedMotion);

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
        const baseSize = isActive ? activeBase : idleBase;
        const fontSize = fitFontSize(line.text, baseSize, maxWidth);
        return (
          <LyricRow
            key={`${index}-${line.time}`}
            line={line}
            isActive={isActive}
            distance={distance}
            fontSize={fontSize}
            lineHeight={Math.round(fontSize * (isActive ? 1.34 : 1.5))}
            variant={variant}
            colors={colors}
            animate={animate}
            onPressLine={onPressLine}
          />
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
    paddingVertical: space[8],
  },
  lineWrap: {
    alignItems: 'center',
    alignSelf: 'center',
    paddingVertical: space[8],
    maxWidth: '100%',
  },
  stageLineWrap: {
    paddingVertical: space[10],
  },
  activeWrap: {
    paddingVertical: space[12],
  },
  inlineContent: {
    alignItems: 'center',
    paddingHorizontal: space[8],
  },
  stageContent: {
    alignItems: 'center',
    paddingHorizontal: space[4],
  },
  line: {
    textAlign: 'center',
  },
});
