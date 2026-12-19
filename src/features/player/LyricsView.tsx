import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { LyricLine } from '../../core/types';
import { withAlpha } from '../../design/color';
import { motionEnabled } from '../../design/motion';
import {
  radius,
  space,
  type ThemeColors,
  type ThemeMode,
} from '../../design/tokens';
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
  mode: ThemeMode;
  animate: boolean;
  onPressLine?: (line: LyricLine) => void;
}

function LyricRow({
  line,
  isActive,
  distance,
  fontSize,
  lineHeight,
  variant,
  colors,
  mode,
  animate,
  onPressLine,
}: LyricRowProps) {
  const focus = useRef(
    new Animated.Value(isActive && animate ? 0 : isActive ? 1 : 0),
  ).current;

  useEffect(() => {
    if (!animate) {
      focus.setValue(isActive ? 1 : 0);
      return;
    }
    Animated.timing(focus, {
      toValue: isActive ? 1 : 0,
      duration: isActive ? 380 : 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [animate, focus, isActive]);

  const translateY = focus.interpolate({
    inputRange: [0, 1],
    outputRange: [isActive ? 12 : 6, 0],
  });
  const scale = focus.interpolate({
    inputRange: [0, 1],
    outputRange: isActive ? [0.94, 1] : [1, 1],
  });
  const contentStyle =
    variant === 'stage'
      ? styles.stageContent
      : variant === 'inline'
      ? styles.inlineContent
      : styles.landscapeContent;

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
          contentStyle,
          {
            opacity: isActive ? 1 : distance === 1 ? 0.62 : 0.32,
            transform: [{ translateY }, { scale }],
          },
        ]}
      >
        {isActive ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.activeHalo,
              {
                backgroundColor: withAlpha(
                  colors.accent,
                  mode === 'dark' ? 0.16 : 0.11,
                ),
                opacity: focus,
                transform: [
                  {
                    scale: focus.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.82, 1],
                    }),
                  },
                ],
              },
            ]}
          />
        ) : null}
        <Text
          numberOfLines={2}
          style={[
            styles.line,
            {
              fontSize,
              lineHeight,
              fontWeight: isActive ? '800' : '500',
              color: isActive ? colors.text : colors.textMuted,
              letterSpacing: isActive && variant === 'stage' ? 0.8 : 0.3,
            },
          ]}
        >
          {line.text}
        </Text>
      </Animated.View>
      {isActive ? (
        <Animated.View
          style={[
            styles.activeBar,
            {
              backgroundColor: colors.accent,
              opacity: focus,
              transform: [{ scaleX: focus }],
            },
          ]}
        />
      ) : null}
    </Pressable>
  );
}

/** 以当前位置为中心展示歌词窗口，当前行放大加粗、上浮淡入并带主色光晕。 */
export function LyricsView({
  lines,
  activeIndex,
  variant,
  onPressLine,
}: LyricsViewProps) {
  const { colors, mode, reducedMotion } = useTheme();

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
    variant === 'stage' ? 31 : variant === 'landscape' ? 21 : 20;
  const idleFontSize =
    variant === 'stage' ? 17 : variant === 'landscape' ? 14 : 14;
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
        const fontSize = isActive ? activeFontSize : idleFontSize;
        return (
          <LyricRow
            key={`${index}-${line.time}`}
            line={line}
            isActive={isActive}
            distance={distance}
            fontSize={fontSize}
            lineHeight={isActive ? fontSize * 1.36 : fontSize * 1.55}
            variant={variant}
            colors={colors}
            mode={mode}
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
    paddingVertical: space[12],
  },
  lineWrap: {
    paddingVertical: space[8],
    alignItems: 'center',
    alignSelf: 'stretch',
  },
  stageLineWrap: {
    paddingVertical: space[10],
  },
  activeWrap: {
    paddingVertical: space[10],
  },
  inlineContent: {
    alignItems: 'center',
    paddingHorizontal: space[12],
    paddingVertical: space[2],
  },
  stageContent: {
    alignItems: 'center',
    paddingHorizontal: space[20],
    paddingVertical: space[4],
  },
  landscapeContent: {
    alignItems: 'center',
    paddingHorizontal: space[8],
    paddingVertical: space[2],
  },
  activeHalo: {
    position: 'absolute',
    left: -space[16],
    right: -space[16],
    top: -space[8],
    bottom: -space[8],
    borderRadius: radius[32],
  },
  line: {
    textAlign: 'center',
  },
  activeBar: {
    width: 22,
    height: 3,
    borderRadius: radius.full,
    marginTop: space[8],
  },
});
