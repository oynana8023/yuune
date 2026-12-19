import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { LyricLine, Track } from '../../core/types';
import { AmbientBackdrop } from '../../design/components/AmbientBackdrop';
import { Icon } from '../../design/components/Icon';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { LyricsView } from './LyricsView';

interface LyricsStageProps {
  track: Track;
  lines: LyricLine[];
  activeIndex: number;
  loading: boolean;
  onClose: () => void;
  onSeek: (ms: number) => void;
}

/** 全屏歌词舞台：氛围背景 + 居中放大的逐行歌词。 */
export function LyricsStage({
  track,
  lines,
  activeIndex,
  loading,
  onClose,
  onSeek,
}: LyricsStageProps) {
  const { colors, mode, reducedMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const opacity = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;

  useEffect(() => {
    if (reducedMotion) {
      opacity.setValue(1);
      return;
    }
    Animated.timing(opacity, {
      toValue: 1,
      duration: 260,
      useNativeDriver: true,
    }).start();
  }, [opacity, reducedMotion]);

  return (
    <Animated.View
      style={[
        styles.root,
        {
          backgroundColor: colors.background,
          opacity,
          paddingTop: insets.top + space[8],
          paddingBottom: insets.bottom + space[16],
        },
      ]}
    >
      <AmbientBackdrop intensity={0.95} />

      <View style={styles.header}>
        <View style={styles.headerInfo}>
          <Text
            numberOfLines={1}
            style={[styles.title, { color: colors.text }]}
          >
            {track.title}
          </Text>
          <Text
            numberOfLines={1}
            style={[styles.artist, { color: colors.textMuted }]}
          >
            {track.artist}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="收起歌词舞台"
          hitSlop={8}
          onPress={onClose}
          style={({ pressed }) => [
            styles.closeButton,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              shadowColor: colors.shadow,
              shadowOpacity: mode === 'dark' ? 0.4 : 0.1,
              transform: [{ scale: pressed ? 0.94 : 1 }],
            },
          ]}
        >
          <Icon name="close" size={14} color={colors.text} />
          <Text style={[styles.closeText, { color: colors.text }]}>收起</Text>
        </Pressable>
      </View>

      <View style={styles.body}>
        {lines.length > 0 ? (
          <LyricsView
            lines={lines}
            activeIndex={activeIndex}
            variant="stage"
            onPressLine={line => onSeek(line.time)}
          />
        ) : (
          <View style={styles.emptyBox}>
            <View
              style={[
                styles.emptyOrbMid,
                { backgroundColor: colors.accentSoft },
              ]}
            >
              <View
                style={[
                  styles.emptyOrb,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Icon name="lyrics" size={22} color={colors.accent} />
              </View>
            </View>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              {loading ? '正在寻找歌词…' : '暂无歌词'}
            </Text>
            <Text style={[styles.emptyDesc, { color: colors.textMuted }]}>
              {loading
                ? '歌词会从具备歌词能力的插件获取'
                : '当前音源没有提供歌词，安装支持歌词能力的插件后可以在这里看到逐行歌词'}
            </Text>
          </View>
        )}
      </View>

      {lines.length > 0 ? (
        <View
          style={[
            styles.hintPill,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          <Text style={[styles.hint, { color: colors.textMuted }]}>
            轻点任意歌词可跳转播放位置
          </Text>
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space[20],
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerInfo: {
    flex: 1,
    marginRight: space[12],
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
  },
  artist: {
    marginTop: 2,
    fontSize: 12,
  },
  closeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[6],
    paddingHorizontal: space[14],
    paddingVertical: space[8],
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 4,
  },
  closeText: {
    fontSize: 13,
    fontWeight: '600',
  },
  body: {
    flex: 1,
    justifyContent: 'center',
  },
  emptyBox: {
    alignItems: 'center',
    paddingHorizontal: space[16],
  },
  emptyOrbMid: {
    width: 92,
    height: 92,
    borderRadius: 46,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space[20],
  },
  emptyOrb: {
    width: 56,
    height: 56,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 19,
    fontWeight: '700',
  },
  emptyDesc: {
    marginTop: space[8],
    fontSize: 13,
    lineHeight: 21,
    textAlign: 'center',
    maxWidth: 300,
  },
  hintPill: {
    alignSelf: 'center',
    paddingHorizontal: space[14],
    paddingVertical: space[6],
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  hint: {
    fontSize: 11,
  },
});
