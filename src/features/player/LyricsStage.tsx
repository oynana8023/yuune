import React, { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDurationLabel, formatTime } from '../../core/lyrics';
import type { LyricLine, Track } from '../../core/types';
import { AmbientBackdrop } from '../../design/components/AmbientBackdrop';
import { Cover } from '../../design/components/Cover';
import { Icon } from '../../design/components/Icon';
import { TransportIcon } from '../../design/components/TransportIcon';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { LyricsView } from './LyricsView';
import { Slider } from './Slider';

interface LyricsStageProps {
  track: Track;
  lines: LyricLine[];
  activeIndex: number;
  loading: boolean;
  playing: boolean;
  position: number;
  duration: number;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onClose: () => void;
  onSeek: (ms: number) => void;
}

/** 全屏歌词页：干净封面底、清晰排版、随播放实时滚动与进度控制。 */
export function LyricsStage({
  track,
  lines,
  activeIndex,
  loading,
  playing,
  position,
  duration,
  onTogglePlay,
  onNext,
  onPrevious,
  onClose,
  onSeek,
}: LyricsStageProps) {
  const { colors, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const entrance = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(entrance, {
      toValue: 1,
      duration: 260,
      useNativeDriver: true,
    }).start();
  }, [entrance]);

  const softShadow = {
    shadowColor: colors.shadow,
    shadowOpacity: mode === 'dark' ? 0.36 : 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  };

  return (
    <Animated.View
      style={[
        styles.root,
        {
          backgroundColor: colors.background,
          opacity: entrance,
          paddingTop: insets.top + space[10],
          paddingBottom: insets.bottom + space[16],
          transform: [
            {
              translateY: entrance.interpolate({
                inputRange: [0, 1],
                outputRange: [18, 0],
              }),
            },
          ],
        },
      ]}
    >
      <AmbientBackdrop intensity={0.5} />

      <View style={styles.header}>
        <View style={styles.trackRow}>
          <View style={[styles.coverWrap, softShadow]}>
            <Cover
              uri={track.artworkUri}
              title={track.title}
              size={46}
              borderRadius={radius[14]}
            />
          </View>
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
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="收起歌词"
          hitSlop={8}
          onPress={onClose}
          style={({ pressed }) => [
            styles.closeButton,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              opacity: pressed ? 0.75 : 1,
              transform: [{ scale: pressed ? 0.94 : 1 }],
            },
            softShadow,
          ]}
        >
          <Icon name="chevronDown" size={20} color={colors.text} />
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
            {loading ? (
              <ActivityIndicator color={colors.accent} />
            ) : (
              <View
                style={[
                  styles.emptyIcon,
                  { backgroundColor: colors.accentSoft },
                ]}
              >
                <Icon name="lyrics" size={24} color={colors.accent} />
              </View>
            )}
            <Text style={[styles.emptyText, { color: colors.textMuted }]}>
              {loading ? '正在加载歌词' : '暂无歌词'}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.footer}>
        <Slider
          value={position}
          max={duration > 0 ? duration : 1}
          color={colors.accent}
          trackColor={colors.border}
          onSlideEnd={onSeek}
        />
        <View style={styles.timeRow}>
          <Text style={[styles.timeText, { color: colors.textMuted }]}>
            {formatTime(position)}
          </Text>
          <Text style={[styles.timeText, { color: colors.textMuted }]}>
            {formatDurationLabel(duration)}
          </Text>
        </View>
        <View style={styles.controls}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="上一首"
            hitSlop={10}
            onPress={onPrevious}
            style={({ pressed }) => [
              styles.sideButton,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <TransportIcon name="prev" size={26} color={colors.text} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={playing ? '暂停' : '播放'}
            onPress={onTogglePlay}
            style={({ pressed }) => [
              styles.playButton,
              {
                backgroundColor: colors.accent,
                shadowColor: colors.accent,
                transform: [{ scale: pressed ? 0.94 : 1 }],
              },
            ]}
          >
            <TransportIcon
              name={playing ? 'pause' : 'play'}
              size={24}
              color={colors.onAccent}
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="下一首"
            hitSlop={10}
            onPress={onNext}
            style={({ pressed }) => [
              styles.sideButton,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <TransportIcon name="next" size={26} color={colors.text} />
          </Pressable>
        </View>
      </View>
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
    paddingHorizontal: space[24],
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 1,
  },
  trackRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: space[12],
  },
  coverWrap: {
    borderRadius: radius[14],
    backgroundColor: '#000000',
  },
  headerInfo: {
    flex: 1,
    marginLeft: space[12],
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
  },
  artist: {
    marginTop: 2,
    fontSize: 12,
  },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    justifyContent: 'center',
    zIndex: 1,
  },
  emptyBox: {
    alignItems: 'center',
    gap: space[16],
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    fontSize: 14,
  },
  footer: {
    zIndex: 1,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: -space[2],
    paddingHorizontal: space[2],
  },
  timeText: {
    fontSize: 11,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[32],
    marginTop: space[18],
  },
  sideButton: {
    width: 48,
    height: 48,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playButton: {
    width: 62,
    height: 62,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.34,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
});
