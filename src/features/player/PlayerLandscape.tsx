import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { formatDurationLabel, formatTime } from '../../core/lyrics';
import { LAYOUT_LABELS } from '../../core/player/queue';
import { AmbientBackdrop } from '../../design/components/AmbientBackdrop';
import { Icon } from '../../design/components/Icon';
import { StageFx } from '../../design/components/StageFx';
import { VinylCover } from '../../design/components/VinylCover';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { LyricsView } from './LyricsView';
import { PlayerActions, type PlayerActionItem } from './PlayerActions';
import type { PlayerLayoutProps } from './playerTypes';
import { Slider } from './Slider';
import { TransportControls } from './TransportControls';

/** 横屏播放页：左右分栏独立布局，与竖屏互不复用布局逻辑。 */
export function PlayerLandscape(props: PlayerLayoutProps) {
  const { colors, mode } = useTheme();
  const { width, height } = useWindowDimensions();
  const {
    track,
    layout,
    lines,
    activeLineIndex,
    lyricsLoading,
    position,
    duration,
    insetTop,
    insetBottom,
  } = props;

  const playing = props.status === 'playing' || props.status === 'buffering';
  const coverSize = Math.max(
    96,
    Math.min(height - 200, (width - 120) / 2, 240),
  );
  const activeText =
    activeLineIndex >= 0 && lines[activeLineIndex]
      ? lines[activeLineIndex].text
      : '';
  const sleepLabel = props.sleepTimer
    ? `定时 ${formatTime(props.sleepRemainingMs)}`
    : '定时';
  const glassShadow = {
    shadowColor: colors.shadow,
    shadowOpacity: mode === 'dark' ? 0.4 : 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 4,
  };

  const actions: PlayerActionItem[] = [
    {
      key: 'lyrics',
      icon: 'lyrics',
      label: '歌词舞台',
      onPress: props.onOpenLyrics,
    },
    {
      key: 'queue',
      icon: 'queue',
      label: '队列',
      onPress: props.onOpenQueue,
    },
    {
      key: 'sleep',
      icon: 'timer',
      label: sleepLabel,
      active: Boolean(props.sleepTimer),
      onPress: props.onOpenSleep,
    },
    {
      key: 'source',
      icon: 'swap',
      label: '换源',
      onPress: props.onOpenSource,
    },
  ];

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: colors.background,
          paddingTop: insetTop + space[8],
          paddingBottom: insetBottom + space[8],
        },
      ]}
    >
      <AmbientBackdrop />
      <StageFx particles={0} intensity={0.6} />
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="收起播放页"
          hitSlop={8}
          onPress={props.onClose}
          style={({ pressed }) => [
            styles.headerButton,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              transform: [{ scale: pressed ? 0.92 : 1 }],
            },
            glassShadow,
          ]}
        >
          <Icon name="chevronDown" size={18} color={colors.text} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={[styles.headerLabel, { color: colors.textMuted }]}>
            {track.album || '正在播放'}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`切换播放页布局，当前为${LAYOUT_LABELS[layout]}`}
          hitSlop={8}
          onPress={props.onCycleLayout}
          style={({ pressed }) => [
            styles.layoutPill,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              opacity: pressed ? 0.8 : 1,
            },
            glassShadow,
          ]}
        >
          <Text style={[styles.layoutText, { color: colors.text }]}>
            {LAYOUT_LABELS[layout]}
          </Text>
        </Pressable>
      </View>

      <View style={styles.columns}>
        <View style={styles.leftCol}>
          {layout === 'theater' ? (
            <View style={styles.leftLyrics}>
              {lines.length > 0 ? (
                <LyricsView
                  lines={lines}
                  activeIndex={activeLineIndex}
                  variant="landscape"
                  onPressLine={line => props.onSeek(line.time)}
                />
              ) : (
                <View style={styles.emptyLyricsBox}>
                  <View
                    style={[
                      styles.emptyOrb,
                      { backgroundColor: colors.accentSoft },
                    ]}
                  >
                    <Icon name="lyrics" size={20} color={colors.accent} />
                  </View>
                  <Text
                    style={[styles.emptyLyrics, { color: colors.textMuted }]}
                  >
                    {lyricsLoading ? '正在寻找歌词…' : '暂无歌词'}
                  </Text>
                </View>
              )}
            </View>
          ) : layout === 'minimal' ? (
            <View style={styles.leftMinimal}>
              <Text style={[styles.minimalKicker, { color: colors.accent }]}>
                予音 · 正在播放
              </Text>
              <Text
                numberOfLines={2}
                style={[styles.minimalTitle, { color: colors.text }]}
              >
                {track.title}
              </Text>
              <Text
                numberOfLines={1}
                style={[styles.minimalArtist, { color: colors.textMuted }]}
              >
                {track.artist}
              </Text>
              <View
                style={[styles.minimalRule, { backgroundColor: colors.accent }]}
              />
              <Text
                numberOfLines={2}
                style={[styles.minimalLyric, { color: colors.textMuted }]}
              >
                {activeText || track.album || '予音'}
              </Text>
            </View>
          ) : (
            <VinylCover
              uri={track.artworkUri}
              title={track.title}
              size={coverSize}
              playing={playing}
              borderRadius={radius[24]}
            />
          )}
          {layout !== 'minimal' ? (
            <View style={styles.trackInfoRow}>
              <View style={styles.trackInfoCol}>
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
                accessibilityLabel={props.isFavorite ? '取消收藏' : '收藏'}
                hitSlop={8}
                onPress={props.onToggleFavorite}
                style={({ pressed }) => [
                  styles.favoriteButton,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    transform: [{ scale: pressed ? 0.88 : 1 }],
                  },
                  glassShadow,
                ]}
              >
                <Icon
                  name="heart"
                  size={18}
                  color={props.isFavorite ? colors.accent : colors.textMuted}
                />
              </Pressable>
            </View>
          ) : null}
        </View>

        <View style={styles.rightCol}>
          {layout !== 'theater' ? (
            <View style={styles.lyricLineBox}>
              {activeText ? (
                <View
                  style={[styles.lyricDot, { backgroundColor: colors.accent }]}
                />
              ) : null}
              <Text
                numberOfLines={2}
                style={[
                  styles.lyricLine,
                  { color: activeText ? colors.text : colors.textMuted },
                ]}
              >
                {activeText ||
                  (lyricsLoading
                    ? '正在寻找歌词…'
                    : lines.length > 0
                    ? '· · ·'
                    : '暂无歌词')}
              </Text>
            </View>
          ) : null}
          <Slider
            value={position}
            max={duration > 0 ? duration : 1}
            color={colors.accent}
            trackColor={colors.border}
            onSlideEnd={props.onSeek}
          />
          <View style={styles.timeRow}>
            <Text style={[styles.timeText, { color: colors.textMuted }]}>
              {formatTime(position)}
            </Text>
            <Text style={[styles.timeText, { color: colors.textMuted }]}>
              {formatDurationLabel(duration)}
            </Text>
          </View>
          <TransportControls
            compact
            playing={playing}
            repeat={props.repeat}
            shuffle={props.shuffle}
            onTogglePlay={props.onTogglePlay}
            onNext={props.onNext}
            onPrevious={props.onPrevious}
            onCycleRepeat={props.onCycleRepeat}
            onToggleShuffle={props.onToggleShuffle}
          />
          <PlayerActions items={actions} compact />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingHorizontal: space[20],
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: space[6],
  },
  headerButton: {
    width: 38,
    height: 38,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    marginHorizontal: space[8],
  },
  headerLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  layoutPill: {
    paddingHorizontal: space[12],
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 34,
    justifyContent: 'center',
    alignItems: 'center',
  },
  layoutText: {
    fontSize: 12,
    fontWeight: '600',
  },
  columns: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[16],
  },
  leftCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  leftLyrics: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
  },
  emptyLyricsBox: {
    alignItems: 'center',
    gap: space[12],
  },
  emptyOrb: {
    width: 52,
    height: 52,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  leftMinimal: {
    alignItems: 'center',
    paddingHorizontal: space[12],
  },
  minimalKicker: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.6,
    marginBottom: space[10],
  },
  minimalTitle: {
    fontSize: 28,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 36,
  },
  minimalArtist: {
    marginTop: space[8],
    fontSize: 13,
    letterSpacing: 1.2,
  },
  minimalRule: {
    width: 22,
    height: 3,
    borderRadius: radius.full,
    marginVertical: space[14],
  },
  minimalLyric: {
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
  },
  emptyLyrics: {
    fontSize: 14,
    textAlign: 'center',
  },
  trackInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    marginTop: space[6],
    paddingHorizontal: space[8],
  },
  trackInfoCol: {
    flex: 1,
    marginRight: space[8],
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  artist: {
    marginTop: 2,
    fontSize: 12,
  },
  favoriteButton: {
    width: 38,
    height: 38,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rightCol: {
    flex: 1.15,
  },
  lyricLineBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[8],
    minHeight: 44,
    marginBottom: space[2],
    paddingHorizontal: space[4],
  },
  lyricDot: {
    width: 5,
    height: 5,
    borderRadius: radius.full,
  },
  lyricLine: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 21,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: -space[4],
    marginBottom: space[4],
  },
  timeText: {
    fontSize: 11,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
});
