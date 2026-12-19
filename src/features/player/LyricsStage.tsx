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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDurationLabel, formatTime } from '../../core/lyrics';
import type { LyricLine, Track } from '../../core/types';
import { withAlpha } from '../../design/color';
import { AmbientBackdrop } from '../../design/components/AmbientBackdrop';
import { Cover } from '../../design/components/Cover';
import { EqualizerBars } from '../../design/components/EqualizerBars';
import { Icon } from '../../design/components/Icon';
import { StageFx } from '../../design/components/StageFx';
import { TransportIcon } from '../../design/components/TransportIcon';
import { motionEnabled } from '../../design/motion';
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
  onClose: () => void;
  onSeek: (ms: number) => void;
}

/** Folia 风格全屏歌词舞台：封面氛围底、光束粒子、逐行聚焦与底部声波控制。 */
export function LyricsStage({
  track,
  lines,
  activeIndex,
  loading,
  playing,
  position,
  duration,
  onTogglePlay,
  onClose,
  onSeek,
}: LyricsStageProps) {
  const { colors, mode, reducedMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const entrance = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
  const drift = useRef(new Animated.Value(0.5)).current;

  useEffect(() => {
    if (reducedMotion) {
      entrance.setValue(1);
      return;
    }
    Animated.timing(entrance, {
      toValue: 1,
      duration: 340,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [entrance, reducedMotion]);

  useEffect(() => {
    if (!motionEnabled(reducedMotion)) {
      drift.setValue(0.5);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(drift, {
          toValue: 1,
          duration: 16000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(drift, {
          toValue: 0,
          duration: 16000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [drift, reducedMotion]);

  const backdropSize = Math.max(width, height) * 1.04;
  const backdropScale = drift.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.07],
  });
  const backdropY = drift.interpolate({
    inputRange: [0, 1],
    outputRange: [-10, 10],
  });
  const glassShadow = {
    shadowColor: colors.shadow,
    shadowOpacity: mode === 'dark' ? 0.4 : 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 4,
  };

  return (
    <Animated.View
      style={[
        styles.root,
        {
          backgroundColor: colors.background,
          opacity: entrance,
          paddingTop: insets.top + space[8],
          paddingBottom: insets.bottom + space[12],
          transform: [
            {
              translateY: entrance.interpolate({
                inputRange: [0, 1],
                outputRange: [22, 0],
              }),
            },
          ],
        },
      ]}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          styles.backdropWrap,
          {
            width: backdropSize,
            height: backdropSize,
            top: height * 0.1,
            left: width * 0.5 - backdropSize * 0.5,
            opacity: mode === 'dark' ? 0.28 : 0.22,
            transform: [{ translateY: backdropY }, { scale: backdropScale }],
          },
        ]}
      >
        <View style={styles.backdropRotate}>
          <Cover
            uri={track.artworkUri}
            title={track.title}
            size={backdropSize}
            borderRadius={64}
          />
        </View>
      </Animated.View>
      <View
        pointerEvents="none"
        style={[
          styles.scrim,
          { backgroundColor: withAlpha(colors.background, 0.36) },
        ]}
      />
      <AmbientBackdrop intensity={1.05} />
      <StageFx particles={10} intensity={1} />

      <View style={styles.header}>
        <View style={styles.headerInfo}>
          <Text style={[styles.kicker, { color: colors.accent }]}>
            歌词舞台 · 沉浸模式
          </Text>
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
              transform: [{ scale: pressed ? 0.94 : 1 }],
            },
            glassShadow,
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

      <View style={styles.footer}>
        <View style={styles.waveRow}>
          <View
            style={[
              styles.wavePill,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
              glassShadow,
            ]}
          >
            <EqualizerBars playing={playing} size={16} barCount={5} />
          </View>
          <Text style={[styles.waveCaption, { color: colors.textMuted }]}>
            {playing ? '声波可视化 · 正在播放' : '已暂停 · 点击播放继续'}
          </Text>
        </View>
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
        <View style={styles.controlRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={playing ? '暂停' : '播放'}
            onPress={onTogglePlay}
            style={({ pressed }) => [
              styles.playButton,
              {
                backgroundColor: colors.accent,
                shadowColor: colors.accent,
                transform: [{ scale: pressed ? 0.92 : 1 }],
              },
            ]}
          >
            <TransportIcon
              name={playing ? 'pause' : 'play'}
              size={22}
              color={colors.onAccent}
            />
          </Pressable>
          <Text style={[styles.hintText, { color: colors.textMuted }]}>
            {lines.length > 0
              ? '轻点任意歌词可跳转播放位置'
              : '当前没有歌词时间轴'}
          </Text>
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
    paddingHorizontal: space[20],
    overflow: 'hidden',
  },
  backdropWrap: {
    position: 'absolute',
  },
  backdropRotate: {
    flex: 1,
    transform: [{ rotate: '-8deg' }],
  },
  scrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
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
  kicker: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.6,
    marginBottom: space[4],
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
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
  footer: {
    paddingTop: space[4],
  },
  waveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[10],
    marginBottom: space[2],
  },
  wavePill: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 34,
    paddingHorizontal: space[14],
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  waveCaption: {
    fontSize: 11,
    letterSpacing: 0.4,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: -space[4],
    marginBottom: space[6],
    paddingHorizontal: space[2],
  },
  timeText: {
    fontSize: 11,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  controlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[12],
    paddingTop: space[2],
  },
  playButton: {
    width: 46,
    height: 46,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.4,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  hintText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 16,
  },
});
