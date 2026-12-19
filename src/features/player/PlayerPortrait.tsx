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

/** 竖屏播放页：三套布局（留白 / 封面 / 歌词剧场）共用底部控制区。 */
export function PlayerPortrait(props: PlayerLayoutProps) {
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
  const coverSize = Math.max(120, Math.min(width - 72, height * 0.34, 320));
  const activeText =
    activeLineIndex >= 0 && lines[activeLineIndex]
      ? lines[activeLineIndex].text
      : '';
  const sleepLabel = props.sleepTimer
    ? `定时 ${formatTime(props.sleepRemainingMs)}`
    : '定时';

  const header = (
    <View style={[styles.header, { paddingTop: insetTop + space[8] }]}>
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
  );

  const footer = (
    <View style={styles.footer}>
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
          { label: '歌词', onPress: props.onOpenLyrics },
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
  );

  const renderContent = () => {
    if (layout === 'minimal') {
      return (
        <View style={styles.minimalBox}>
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
            {activeText ||
              (lyricsLoading
                ? '正在寻找歌词…'
                : lines.length === 0
                ? track.album || '予音 · 你喜欢音乐，我喜欢你~'
                : '')}
          </Text>
        </View>
      );
    }

    if (layout === 'theater') {
      return (
        <View style={styles.theaterBox}>
          <View style={styles.theaterTrackRow}>
            <Cover
              uri={track.artworkUri}
              title={track.title}
              size={40}
              borderRadius={radius[8]}
            />
            <View style={styles.theaterTrackInfo}>
              <Text
                numberOfLines={1}
                style={[styles.theaterTitle, { color: colors.text }]}
              >
                {track.title}
              </Text>
              <Text
                numberOfLines={1}
                style={[styles.theaterArtist, { color: colors.textMuted }]}
              >
                {track.artist}
              </Text>
            </View>
          </View>
          <View style={styles.theaterLyrics}>
            {lines.length > 0 ? (
              <LyricsView
                lines={lines}
                activeIndex={activeLineIndex}
                variant="inline"
                onPressLine={line => props.onSeek(line.time)}
              />
            ) : (
              <View style={styles.lyricsEmpty}>
                <Text style={[styles.lyricsEmptyTitle, { color: colors.text }]}>
                  {lyricsLoading ? '正在寻找歌词…' : '暂无歌词'}
                </Text>
                <Text
                  style={[styles.lyricsEmptyDesc, { color: colors.textMuted }]}
                >
                  {lyricsLoading
                    ? '歌词会从具备歌词能力的插件获取'
                    : '安装支持歌词能力的插件后，这里会随播放逐行高亮'}
                </Text>
              </View>
            )}
          </View>
        </View>
      );
    }

    return (
      <View style={styles.coverBox}>
        <Cover
          uri={track.artworkUri}
          title={track.title}
          size={coverSize}
          borderRadius={radius[24]}
        />
        <View style={styles.coverInfoRow}>
          <View style={styles.coverInfoCol}>
            <Text
              numberOfLines={1}
              style={[styles.coverTitle, { color: colors.text }]}
            >
              {track.title}
            </Text>
            <Text
              numberOfLines={1}
              style={[styles.coverArtist, { color: colors.textMuted }]}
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
                { color: props.isFavorite ? colors.accent : colors.textMuted },
              ]}
            >
              {props.isFavorite ? '♥' : '♡'}
            </Text>
          </Pressable>
        </View>
        <Text
          numberOfLines={1}
          style={[styles.coverLyric, { color: colors.textMuted }]}
        >
          {activeText ||
            (lyricsLoading
              ? '正在寻找歌词…'
              : lines.length > 0
              ? '· · ·'
              : '暂无歌词')}
        </Text>
      </View>
    );
  };

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: colors.background,
          paddingBottom: insetBottom + space[8],
        },
      ]}
    >
      {header}
      <View style={styles.body}>{renderContent()}</View>
      {footer}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space[16],
    paddingBottom: space[8],
  },
  headerButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chevron: {
    fontSize: 28,
    lineHeight: 30,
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
  body: {
    flex: 1,
    justifyContent: 'center',
  },
  minimalBox: {
    alignItems: 'center',
    paddingHorizontal: space[24],
  },
  minimalTitle: {
    fontSize: 30,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 40,
  },
  minimalArtist: {
    marginTop: space[12],
    fontSize: 15,
    letterSpacing: 1,
  },
  minimalRule: {
    width: 24,
    height: 3,
    borderRadius: radius.full,
    marginVertical: space[24],
  },
  minimalLyric: {
    fontSize: 14,
    lineHeight: 22,
    textAlign: 'center',
    minHeight: 24,
  },
  coverBox: {
    alignItems: 'center',
    paddingHorizontal: space[24],
  },
  coverInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    marginTop: space[20],
  },
  coverInfoCol: {
    flex: 1,
    marginRight: space[12],
  },
  coverTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  coverArtist: {
    marginTop: space[4],
    fontSize: 13,
  },
  favoriteButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  favoriteText: {
    fontSize: 24,
  },
  coverLyric: {
    alignSelf: 'stretch',
    marginTop: space[8],
    fontSize: 13,
    minHeight: 20,
  },
  theaterBox: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: space[20],
  },
  theaterTrackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space[12],
  },
  theaterTrackInfo: {
    marginLeft: space[12],
    maxWidth: '70%',
  },
  theaterTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  theaterArtist: {
    marginTop: 2,
    fontSize: 12,
  },
  theaterLyrics: {
    justifyContent: 'center',
    minHeight: 180,
  },
  lyricsEmpty: {
    alignItems: 'center',
    paddingVertical: space[24],
  },
  lyricsEmptyTitle: {
    fontSize: 17,
    fontWeight: '600',
  },
  lyricsEmptyDesc: {
    marginTop: space[8],
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
  },
  footer: {
    paddingHorizontal: space[20],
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
