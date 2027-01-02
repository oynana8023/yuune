import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { formatDurationLabel, formatTime } from '../../core/lyrics';
import { Cover } from '../../design/components/Cover';
import { Icon } from '../../design/components/Icon';
import { TransportIcon } from '../../design/components/TransportIcon';
import { haptic } from '../../design/haptics';
import { Slider } from './Slider';
import type { PlayerLayoutProps } from './playerTypes';

/* ------------------------------------------------------------------ */
/* 通用顶栏 / 播控 / 空歌词占位                                        */
/* ------------------------------------------------------------------ */

/** 舞台头部封面缩略图：四套舞台共用同一尺寸与描边结构，仅随主题换色。 */
export function CoverThumb({
  artworkUri,
  title,
  frameBg,
  frameBorder,
}: {
  artworkUri?: string;
  title: string;
  frameBg: string;
  frameBorder: string;
}) {
  return (
    <View
      style={[
        styles.stageCoverFrame,
        { backgroundColor: frameBg, borderColor: frameBorder },
      ]}
    >
      <Cover uri={artworkUri} title={title} size={56} borderRadius={14} />
    </View>
  );
}

export function StageTopBar({
  props,
  tint,
  circle = false,
  circleBg = 'rgba(255,255,255,0.12)',
  circleBorder = 'rgba(255,255,255,0.3)',
  overlay = false,
}: {
  props: PlayerLayoutProps;
  tint: string;
  circle?: boolean;
  circleBg?: string;
  circleBorder?: string;
  overlay?: boolean;
}) {
  return (
    <View
      style={[
        styles.stageTopBar,
        overlay ? styles.stageTopBarOverlay : null,
        { paddingTop: props.insetTop + 6 },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={props.lyricsFocus ? '收起歌词' : '收起播放页'}
        hitSlop={10}
        onPress={() => {
          haptic('light');
          if (props.lyricsFocus) {
            props.onExitLyricsFocus();
          } else {
            props.onClose();
          }
        }}
        style={({ pressed }) => [
          styles.stageTopButton,
          circle
            ? [
                styles.stageCircleButton,
                { backgroundColor: circleBg, borderColor: circleBorder },
              ]
            : null,
          { opacity: pressed ? 0.55 : 1 },
        ]}
      >
        <Icon name="chevronDown" size={21} color={tint} />
      </Pressable>
      <View style={styles.stageTopActions}>
        {props.onDownload ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="下载当前歌曲"
            hitSlop={10}
            onPress={() => {
              haptic('light');
              props.onDownload?.();
            }}
            style={({ pressed }) => [
              styles.stageTopButton,
              circle
                ? [
                    styles.stageCircleButton,
                    { backgroundColor: circleBg, borderColor: circleBorder },
                  ]
                : null,
              { opacity: pressed ? 0.55 : 1 },
            ]}
          >
            <Icon name="download" size={19} color={tint} />
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="切换舞台"
          hitSlop={10}
          onPress={() => {
            haptic('light');
            props.onCycleLayout();
          }}
          style={({ pressed }) => [
            styles.stageTopButton,
            circle
              ? [
                  styles.stageCircleButton,
                  { backgroundColor: circleBg, borderColor: circleBorder },
                ]
              : null,
            { opacity: pressed ? 0.55 : 1 },
          ]}
        >
          <Icon name="stage" size={19} color={tint} />
        </Pressable>
      </View>
    </View>
  );
}

export function StageFooter({
  props,
  compact = false,
  dense = false,
  narrow = false,
  tint,
  muted,
  activeTint,
  playBg,
  playInk,
  playBorder,
  playShadow,
  sliderColor,
  trackColor,
  thumbBorderColor,
  timeColor,
  sideCircle,
}: {
  props: PlayerLayoutProps;
  compact?: boolean;
  dense?: boolean;
  narrow?: boolean;
  tint: string;
  muted: string;
  activeTint: string;
  playBg: string;
  playInk: string;
  playBorder?: string;
  playShadow?: string;
  sliderColor: string;
  trackColor: string;
  thumbBorderColor: string;
  timeColor: string;
  sideCircle?: { backgroundColor: string; borderColor: string };
}) {
  const playing = props.status === 'playing' || props.status === 'buffering';
  // 解析音源（尤其是导入歌单首次匹配）需要一点时间，播放键转圈给出明确反馈
  const loading = props.status === 'loading';
  const playSize = narrow ? 42 : compact ? 48 : 58;
  const sideSize = narrow ? 34 : 44;
  const stepSize = narrow ? 36 : 46;
  const narrowSide = narrow
    ? { width: sideSize, height: sideSize, borderRadius: sideSize / 2 }
    : null;
  const narrowStep = narrow ? { width: stepSize, height: stepSize } : null;
  const sideStyle = sideCircle
    ? [
        styles.stageSideCircle,
        {
          backgroundColor: sideCircle.backgroundColor,
          borderColor: sideCircle.borderColor,
        },
      ]
    : null;
  const slider = (
    <Slider
      value={props.position}
      max={props.duration > 0 ? props.duration : 1}
      color={sliderColor}
      trackColor={trackColor}
      thumbBorderColor={thumbBorderColor}
      onSlideEnd={props.onSeek}
    />
  );
  return (
    <View style={styles.stageFooter}>
      {dense ? (
        <View style={styles.stageDenseProgress}>
          <Text style={[styles.timeText, { color: timeColor }]}>
            {formatTime(props.position)}
          </Text>
          <View style={styles.stageDenseSlider}>{slider}</View>
          <Text style={[styles.timeText, { color: timeColor }]}>
            {formatDurationLabel(props.duration)}
          </Text>
        </View>
      ) : (
        <>
          {slider}
          <View style={styles.timeRow}>
            <Text style={[styles.timeText, { color: timeColor }]}>
              {formatTime(props.position)}
            </Text>
            <Text style={[styles.timeText, { color: timeColor }]}>
              {formatDurationLabel(props.duration)}
            </Text>
          </View>
        </>
      )}
      <View style={styles.stageTransportRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={props.isFavorite ? '取消收藏' : '收藏'}
          hitSlop={8}
          onPress={() => {
            haptic('light');
            props.onToggleFavorite();
          }}
          style={({ pressed }) => [
            styles.stageTransportSide,
            sideStyle,
            narrowSide,
            { transform: [{ scale: pressed ? 0.86 : 1 }] },
          ]}
        >
          <Icon
            name="heart"
            size={narrow ? 18 : compact ? 20 : 22}
            color={props.isFavorite ? activeTint : tint}
            filled={props.isFavorite}
          />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="上一首"
          hitSlop={8}
          onPress={props.onPrevious}
          style={({ pressed }) => [
            styles.stageTransportStep,
            narrowStep,
            { transform: [{ scale: pressed ? 0.88 : 1 }] },
          ]}
        >
          <TransportIcon
            name="prev"
            size={narrow ? 19 : compact ? 23 : 27}
            color={tint}
          />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={loading ? '正在加载' : playing ? '暂停' : '播放'}
          onPress={props.onTogglePlay}
          style={({ pressed }) => [
            styles.stageTransportPlay,
            {
              width: playSize,
              height: playSize,
              borderRadius: playSize / 2,
              backgroundColor: playBg,
              borderColor: playBorder ?? 'transparent',
              borderWidth: playBorder ? 1 : 0,
              shadowColor: playShadow ?? playBg,
              transform: [{ scale: pressed ? 0.93 : 1 }],
            },
          ]}
        >
          {loading ? (
            <ActivityIndicator size="small" color={playInk} />
          ) : (
            <TransportIcon
              name={playing ? 'pause' : 'play'}
              size={narrow ? 18 : compact ? 20 : 24}
              color={playInk}
            />
          )}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="下一首"
          hitSlop={8}
          onPress={props.onNext}
          style={({ pressed }) => [
            styles.stageTransportStep,
            narrowStep,
            { transform: [{ scale: pressed ? 0.88 : 1 }] },
          ]}
        >
          <TransportIcon
            name="next"
            size={narrow ? 19 : compact ? 23 : 27}
            color={tint}
          />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="更多功能"
          hitSlop={8}
          onPress={() => {
            haptic('light');
            props.onOpenMore();
          }}
          style={({ pressed }) => [
            styles.stageTransportSide,
            sideStyle,
            narrowSide,
            { transform: [{ scale: pressed ? 0.86 : 1 }] },
          ]}
        >
          <Icon
            name="more"
            size={narrow ? 18 : compact ? 21 : 23}
            color={muted}
          />
        </Pressable>
      </View>
    </View>
  );
}

/** 空歌词占位：加载中显示提示，无歌词时提供一键按音源顺序搜索歌词。 */
export function LyricsPlaceholder({
  loading,
  searching = false,
  onSearchLyrics,
  color,
  muted,
  orbBg,
  buttonBg,
  buttonBorder,
  buttonColor,
}: {
  loading: boolean;
  searching?: boolean;
  onSearchLyrics: () => void;
  color: string;
  muted: string;
  orbBg: string;
  buttonBg: string;
  buttonBorder: string;
  buttonColor: string;
}) {
  return (
    <View style={styles.lyricsEmpty}>
      <View style={[styles.lyricsEmptyOrb, { backgroundColor: orbBg }]}>
        <Icon name={searching ? 'search' : 'lyrics'} size={22} color={color} />
      </View>
      <Text style={{ color: muted, fontSize: 13 }}>
        {loading
          ? '正在加载歌词'
          : searching
          ? '正在按音源顺序搜索歌词…'
          : '还没有歌词'}
      </Text>
      {!loading ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="搜索歌词"
          disabled={searching}
          onPress={onSearchLyrics}
          style={({ pressed }) => [
            styles.lyricsSearchButton,
            {
              backgroundColor: buttonBg,
              borderColor: buttonBorder,
              opacity: pressed || searching ? 0.6 : 1,
            },
          ]}
        >
          <Icon name="search" size={15} color={buttonColor} />
          <Text style={[styles.lyricsSearchText, { color: buttonColor }]}>
            {searching ? '搜索中…' : '搜索歌词'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}


const styles = StyleSheet.create({
  trackInfo: {
    flex: 1,
    marginLeft: 14,
    marginRight: 10,
  },
  /* 通用顶栏 */
  stageTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 6,
  },
  stageTopActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stageTopBarOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 6,
  },
  stageTopButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageCircleButton: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  /* 通用播控 */
  stageFooter: {
    paddingTop: 4,
  },
  stageDenseProgress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 2,
    height: 36,
  },
  stageDenseSlider: {
    flex: 1,
  },
  stageTransportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
    marginTop: 6,
  },
  stageTransportSide: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageSideCircle: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  stageTransportStep: {
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageTransportPlay: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.32,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: -2,
    paddingHorizontal: 2,
  },
  timeText: {
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  /* 空歌词 */
  lyricsEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 20,
  },
  lyricsEmptyOrb: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lyricsSearchButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    paddingHorizontal: 18,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
  },
  lyricsSearchText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  stageCoverFrame: {
    padding: 3,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
