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
import { Cover } from '../../design/components/Cover';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { LyricsView } from './LyricsView';
import type { PlayerLayoutProps } from './playerTypes';
import { Slider } from './Slider';
import { TransportControls } from './TransportControls';

/** 横屏播放页：左右分栏独立布局，与竖屏互不复用布局逻辑。 */
export function PlayerLandscape(props: PlayerLayoutProps) {
  const { colors } = useTheme();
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
    100,
    Math.min(height - 170, (width - 72) / 2, 260),
  );
  const activeText =
    activeLineIndex >= 0 && lines[activeLineIndex]
      ? lines[activeLineIndex].text
      : '';
  const sleepLabel = props.sleepTimer
    ? `定时 ${formatTime(props.sleepRemainingMs)}`
    : '定时';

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
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="收起播放页"
          hitSlop={8}
          onPress={props.onClose}
          style={styles.headerButton}
        >
          <Text style={[styles.chevron, { color: colors.text }]}>⌄</Text>
        </Pressable>
        <Text
          numberOfLines={1}
          style={[styles.headerLabel, { color: colors.textMuted }]}
        >
          {track.album || '正在播放'}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`切换播放页布局，当前为${LAYOUT_LABELS[layout]}`}
          hitSlop={8}
          onPress={props.onCycleLayout}
          style={[
            styles.layoutPill,
            { backgroundColor: colors.surface, borderColor: colors.border },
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
                <Text
                  style={[styles.emptyLyrics, { color: colors.textMuted }]}
                >
                  {lyricsLoading ? '正在寻找歌词…' : '暂无歌词'}
                </Text>
              )}
            </View>
          ) : layout === 'minimal' ? (
            <View style={styles.leftMinimal}>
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
            <Cover
              uri={track.artworkUri}
              title={track.title}
              size={coverSize}
              borderRadius={radius[16]}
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
                style={styles.favoriteButton}
              >
                <Text
                  style={[
                    styles.favoriteText,
                    {
                      color: props.isFavorite
                        ? colors.accent
                        : colors.textMuted,
                    },
                  ]}
                >
                  {props.isFavorite ? '♥' : '♡'}
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        <View style={styles.rightCol}>
          {layout !== 'theater' ? (
            <View style={styles.lyricLineBox}>
              <Text
                numberOfLines={2}
                style={[styles.lyricLine, { color: colors.textMuted }]}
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
          <View style={styles.actionsRow}>
            {[
              { label: '歌词舞台', onPress: props.onOpenLyrics },
              { label: '队列', onPress: props.onOpenQueue },
              { label: sleepLabel, onPress: props.onOpenSleep },
              { label: '换源', onPress: props.onOpenSource },
            ].map(action => (
              <Pressable
                key={action.label}
                accessibilityRole="button"
                accessibilityLabel={action.label}
                onPress={action.onPress}
                style={({ pressed }) => [
                  styles.actionPill,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    opacity: pressed ? 0.6 : 1,
                  },
                ]}
              >
                <Text style={[styles.actionText, { color: colors.textMuted }]}>
                  {action.label}
                </Text>
              </Pressable>
            ))}
          </View>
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
    marginBottom: space[8],
  },
  headerButton: {
    width: 44,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chevron: {
    fontSize: 26,
    lineHeight: 28,
    fontWeight: '300',
  },
  headerLabel: {
    flex: 1,
    fontSize: 12,
    textAlign: 'center',
    letterSpacing: 0.5,
    marginHorizontal: space[8],
  },
  layoutPill: {
    paddingHorizontal: space[12],
    paddingVertical: space[8],
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 36,
    justifyContent: 'center',
  },
  layoutText: {
    fontSize: 12,
    fontWeight: '500',
  },
  columns: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[24],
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
  leftMinimal: {
    alignItems: 'center',
    paddingHorizontal: space[12],
  },
  minimalTitle: {
    fontSize: 26,
    fontWeight: '700',
    textAlign: 'center',
  },
  minimalArtist: {
    marginTop: space[8],
    fontSize: 14,
  },
  minimalRule: {
    width: 20,
    height: 3,
    borderRadius: radius.full,
    marginVertical: space[16],
  },
  minimalLyric: {
    fontSize: 13,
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
    marginTop: space[12],
  },
  trackInfoCol: {
    flex: 1,
    marginRight: space[8],
  },
  title: {
    fontSize: 17,
    fontWeight: '600',
  },
  artist: {
    marginTop: 2,
    fontSize: 12,
  },
  favoriteButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  favoriteText: {
    fontSize: 22,
  },
  rightCol: {
    flex: 1.15,
  },
  lyricLineBox: {
    minHeight: 44,
    justifyContent: 'center',
    marginBottom: space[4],
  },
  lyricLine: {
    fontSize: 14,
    lineHeight: 21,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: -space[4],
    marginBottom: space[8],
  },
  timeText: {
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: space[8],
    marginTop: space[12],
  },
  actionPill: {
    paddingHorizontal: space[12],
    paddingVertical: space[8],
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 36,
    justifyContent: 'center',
  },
  actionText: {
    fontSize: 12,
  },
});
