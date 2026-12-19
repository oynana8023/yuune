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
import { Cover } from '../../design/components/Cover';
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

/** 竖屏播放页：三套布局（留白 / 封面 / 歌词剧场）共用底部控制区。 */
export function PlayerPortrait(props: PlayerLayoutProps) {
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
  const coverSize = Math.max(120, Math.min(width - 104, height * 0.28, 280));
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

  const header = (
    <View style={[styles.header, { paddingTop: insetTop + space[8] }]}>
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
        <Icon name="chevronDown" size={20} color={colors.text} />
      </Pressable>
      <View style={styles.headerCenter}>
        <Text style={[styles.headerKicker, { color: colors.textMuted }]}>
          正在播放
        </Text>
        <Text
          numberOfLines={1}
          style={[styles.headerLabel, { color: colors.text }]}
        >
          {track.album || '予音'}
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
  );

  const actions: PlayerActionItem[] = [
    {
      key: 'lyrics',
      icon: 'lyrics',
      label: '歌词',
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
      <PlayerActions items={actions} />
    </View>
  );

  const renderContent = () => {
    if (layout === 'minimal') {
      return (
        <View style={styles.minimalBox}>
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
          <View
            style={[
              styles.minimalLyricBox,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
              glassShadow,
            ]}
          >
            <Text
              numberOfLines={3}
              style={[
                styles.minimalLyric,
                { color: activeText ? colors.text : colors.textMuted },
              ]}
            >
              {activeText ||
                (lyricsLoading
                  ? '正在寻找歌词…'
                  : lines.length === 0
                  ? track.album || '予音 · 你喜欢音乐，我喜欢你~'
                  : '')}
            </Text>
          </View>
        </View>
      );
    }

    if (layout === 'theater') {
      return (
        <View style={styles.theaterBox}>
          <View
            style={[
              styles.theaterPill,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
              glassShadow,
            ]}
          >
            <Cover
              uri={track.artworkUri}
              title={track.title}
              size={36}
              borderRadius={radius[12]}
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
                <View
                  style={[
                    styles.lyricsOrb,
                    { backgroundColor: colors.accentSoft },
                  ]}
                >
                  <Icon name="lyrics" size={22} color={colors.accent} />
                </View>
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
        <VinylCover
          uri={track.artworkUri}
          title={track.title}
          size={coverSize}
          playing={playing}
          borderRadius={radius[28]}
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
              size={20}
              color={props.isFavorite ? colors.accent : colors.textMuted}
            />
          </Pressable>
        </View>
        <View style={styles.coverLyricRow}>
          {activeText ? (
            <View
              style={[styles.lyricDot, { backgroundColor: colors.accent }]}
            />
          ) : null}
          <Text
            numberOfLines={1}
            style={[
              styles.coverLyric,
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
      <AmbientBackdrop />
      <StageFx particles={0} intensity={0.7} />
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
    width: 42,
    height: 42,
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
  headerKicker: {
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 1.4,
    opacity: 0.8,
  },
  headerLabel: {
    marginTop: 1,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.4,
  },
  layoutPill: {
    paddingHorizontal: space[14],
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  layoutText: {
    fontSize: 12,
    fontWeight: '600',
  },
  body: {
    flex: 1,
    justifyContent: 'center',
  },
  minimalBox: {
    alignItems: 'center',
    paddingHorizontal: space[24],
  },
  minimalKicker: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 2,
    marginBottom: space[16],
  },
  minimalTitle: {
    fontSize: 34,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 45,
    letterSpacing: 0.5,
  },
  minimalArtist: {
    marginTop: space[12],
    fontSize: 14,
    fontWeight: '500',
    letterSpacing: 1.5,
  },
  minimalRule: {
    width: 28,
    height: 3,
    borderRadius: radius.full,
    marginVertical: space[22],
  },
  minimalLyricBox: {
    alignSelf: 'stretch',
    borderRadius: radius[24],
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space[20],
    paddingVertical: space[14],
    marginTop: space[4],
  },
  minimalLyric: {
    fontSize: 14,
    lineHeight: 24,
    textAlign: 'center',
    letterSpacing: 0.3,
  },
  coverBox: {
    alignItems: 'center',
    paddingHorizontal: space[16],
  },
  coverInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    marginTop: space[4],
    paddingHorizontal: space[4],
  },
  coverInfoCol: {
    flex: 1,
    marginRight: space[12],
  },
  coverTitle: {
    fontSize: 23,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  coverArtist: {
    marginTop: space[4],
    fontSize: 13,
  },
  favoriteButton: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverLyricRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    marginTop: space[10],
    paddingHorizontal: space[4],
    minHeight: 22,
    gap: space[8],
  },
  lyricDot: {
    width: 5,
    height: 5,
    borderRadius: radius.full,
  },
  coverLyric: {
    flex: 1,
    fontSize: 13,
    letterSpacing: 0.2,
  },
  theaterBox: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: space[16],
  },
  theaterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    maxWidth: '100%',
    paddingLeft: space[8],
    paddingRight: space[20],
    paddingVertical: space[6],
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: space[16],
  },
  theaterTrackInfo: {
    marginLeft: space[10],
    maxWidth: 230,
  },
  theaterTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  theaterArtist: {
    marginTop: 1,
    fontSize: 11,
  },
  theaterLyrics: {
    justifyContent: 'center',
    minHeight: 200,
  },
  lyricsEmpty: {
    alignItems: 'center',
    paddingVertical: space[24],
  },
  lyricsOrb: {
    width: 60,
    height: 60,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space[16],
  },
  lyricsEmptyTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  lyricsEmptyDesc: {
    marginTop: space[8],
    fontSize: 13,
    lineHeight: 21,
    textAlign: 'center',
    maxWidth: 280,
  },
  footer: {
    paddingHorizontal: space[20],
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
});
