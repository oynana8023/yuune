import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { formatDurationLabel, formatTime } from '../../core/lyrics';
import { LAYOUT_LABELS } from '../../core/player/queue';
import type { LyricLine, RepeatMode } from '../../core/types';
import { withAlpha } from '../../design/color';
import { Cover } from '../../design/components/Cover';
import { EqualizerBars } from '../../design/components/EqualizerBars';
import { Icon, type IconName } from '../../design/components/Icon';
import { TransportIcon } from '../../design/components/TransportIcon';
import { motionEnabled } from '../../design/motion';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import type { PlayerLayoutProps } from './playerTypes';
import { Slider } from './Slider';

const GLASS_INK = '#FFFFFF';
const GLASS_MUTED = 'rgba(255, 255, 255, 0.66)';
const GLASS_BORDER = 'rgba(255, 255, 255, 0.22)';
const GLASS_FILL = 'rgba(255, 255, 255, 0.1)';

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
  return Math.max(
    Math.round(base * 0.7),
    Math.min(base, maxWidth / displayUnits(text)),
  );
}

/** 把封面底部柔化过渡到页面底色，避免生硬的图片切边。 */
function FadeStrips({
  color,
  height,
  from = 'bottom',
}: {
  color: string;
  height: number;
  from?: 'bottom' | 'top';
}) {
  const count = 18;
  return (
    <View
      pointerEvents="none"
      style={[
        styles.fadeWrap,
        from === 'bottom' ? { bottom: 0, height } : { top: 0, height },
        from === 'top' ? styles.fadeReverse : null,
      ]}
    >
      {Array.from({ length: count }).map((_, index) => (
        <View
          key={index}
          style={{
            flex: 1,
            backgroundColor: color,
            opacity: Math.pow((index + 1) / count, 2.1),
          }}
        />
      ))}
    </View>
  );
}

interface LyricRowProps {
  line: LyricLine;
  isActive: boolean;
  distance: number;
  fontSize: number;
  lineHeight: number;
  align: 'left' | 'center';
  activeColor: string;
  idleColor: string;
  variant: 'minimal' | 'editorial' | 'glass';
  animate: boolean;
  onPress?: () => void;
}

function LyricWindowRow({
  line,
  isActive,
  distance,
  fontSize,
  lineHeight,
  align,
  activeColor,
  idleColor,
  variant,
  animate,
  onPress,
}: LyricRowProps) {
  const focus = useRef(new Animated.Value(isActive ? 1 : 0)).current;

  useEffect(() => {
    if (!animate) {
      focus.setValue(isActive ? 1 : 0);
      return;
    }
    Animated.timing(focus, {
      toValue: isActive ? 1 : 0,
      duration: isActive ? 320 : 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [animate, focus, isActive]);

  const idleOpacity =
    distance <= 1
      ? variant === 'minimal'
        ? 0.42
        : 0.46
      : variant === 'minimal'
      ? 0.16
      : 0.2;
  const opacity = isActive ? focus : idleOpacity;
  const translateY = focus.interpolate({
    inputRange: [0, 1],
    outputRange: [10, 0],
  });

  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={line.text}
      disabled={!onPress}
      onPress={onPress}
      style={[
        styles.lyricRow,
        align === 'center' ? styles.lyricRowCenter : null,
        isActive ? styles.lyricRowActive : null,
      ]}
    >
      <Animated.View
        style={{
          opacity,
          transform: [{ translateY }],
          maxWidth: '100%',
        }}
      >
        <Text
          numberOfLines={3}
          style={[
            styles.lyricText,
            {
              fontSize,
              lineHeight,
              textAlign: align,
              color: isActive ? activeColor : idleColor,
              fontWeight: isActive ? '800' : '500',
              letterSpacing: isActive ? 0.1 : 0,
            },
          ]}
        >
          {line.text}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

interface LyricWindowProps {
  lines: LyricLine[];
  activeIndex: number;
  variant: 'minimal' | 'editorial' | 'glass';
  maxWidth: number;
  activeColor: string;
  idleColor: string;
  compact?: boolean;
  onPressLine?: (line: LyricLine) => void;
}

function LyricWindow({
  lines,
  activeIndex,
  variant,
  maxWidth,
  activeColor,
  idleColor,
  compact = false,
  onPressLine,
}: LyricWindowProps) {
  const { reducedMotion } = useTheme();
  const animate = motionEnabled(reducedMotion);
  const safeIndex =
    activeIndex < 0 ? 0 : Math.min(activeIndex, lines.length - 1);
  let start = 0;
  let end = 0;
  if (variant === 'editorial') {
    start = Math.min(safeIndex, Math.max(0, lines.length - 3));
    end = Math.min(lines.length - 1, start + 2);
  } else {
    const radiusCount = compact ? 1 : 2;
    start = Math.max(0, safeIndex - radiusCount);
    end = Math.min(lines.length - 1, safeIndex + radiusCount);
  }
  const visible: { line: LyricLine; index: number }[] = [];
  for (let index = start; index <= end; index += 1) {
    visible.push({ line: lines[index], index });
  }
  const align: 'left' | 'center' = variant === 'glass' ? 'center' : 'left';
  const scale = compact ? 0.78 : 1;
  const activeBase =
    (variant === 'minimal' ? 31 : variant === 'editorial' ? 27 : 26) * scale;
  const idleBase = (variant === 'minimal' ? 21 : 18) * (compact ? 0.84 : 1);

  return (
    <View
      style={[
        styles.lyricWindow,
        align === 'center' ? styles.lyricWindowCenter : null,
      ]}
    >
      {visible.map(({ line, index }) => {
        const isActive = index === safeIndex;
        const base = isActive ? activeBase : idleBase;
        const fontSize = fitFontSize(line.text, base, maxWidth);
        return (
          <LyricWindowRow
            key={`${index}-${line.time}`}
            line={line}
            isActive={isActive}
            distance={Math.abs(index - safeIndex)}
            fontSize={fontSize}
            lineHeight={Math.round(fontSize * (isActive ? 1.28 : 1.5))}
            align={align}
            activeColor={activeColor}
            idleColor={idleColor}
            variant={variant}
            animate={animate}
            onPress={onPressLine ? () => onPressLine(line) : undefined}
          />
        );
      })}
    </View>
  );
}

interface CleanControlsProps {
  playing: boolean;
  repeat: RepeatMode;
  shuffle: boolean;
  tint: string;
  muted: string;
  playBg: string;
  playInk: string;
  glass?: boolean;
  compact?: boolean;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onCycleRepeat: () => void;
  onToggleShuffle: () => void;
}

function CleanControls({
  playing,
  repeat,
  shuffle,
  tint,
  muted,
  playBg,
  playInk,
  glass = false,
  compact = false,
  onTogglePlay,
  onNext,
  onPrevious,
  onCycleRepeat,
  onToggleShuffle,
}: CleanControlsProps) {
  return (
    <View
      style={[styles.controlsRow, compact ? styles.controlsRowCompact : null]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={shuffle ? '关闭随机播放' : '开启随机播放'}
        hitSlop={8}
        onPress={onToggleShuffle}
        style={({ pressed }) => [
          styles.controlSide,
          compact ? styles.controlSideCompact : null,
          { opacity: pressed ? 0.55 : shuffle ? 1 : 0.72 },
        ]}
      >
        <Icon
          name="shuffle"
          size={compact ? 17 : 20}
          color={shuffle ? tint : muted}
        />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="上一首"
        hitSlop={10}
        onPress={onPrevious}
        style={({ pressed }) => [
          styles.controlTransport,
          compact ? styles.controlTransportCompact : null,
          { transform: [{ scale: pressed ? 0.9 : 1 }] },
        ]}
      >
        <TransportIcon name="prev" size={compact ? 23 : 28} color={tint} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={playing ? '暂停' : '播放'}
        onPress={onTogglePlay}
        style={({ pressed }) => [
          styles.playButton,
          compact ? styles.playButtonCompact : null,
          {
            backgroundColor: playBg,
            borderColor: glass ? GLASS_BORDER : 'transparent',
            borderWidth: glass ? StyleSheet.hairlineWidth : 0,
            shadowColor: glass ? '#000000' : playBg,
            transform: [{ scale: pressed ? 0.94 : 1 }],
          },
        ]}
      >
        <TransportIcon
          name={playing ? 'pause' : 'play'}
          size={compact ? 22 : 26}
          color={playInk}
        />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="下一首"
        hitSlop={10}
        onPress={onNext}
        style={({ pressed }) => [
          styles.controlTransport,
          compact ? styles.controlTransportCompact : null,
          { transform: [{ scale: pressed ? 0.9 : 1 }] },
        ]}
      >
        <TransportIcon name="next" size={compact ? 23 : 28} color={tint} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          repeat === 'off'
            ? '顺序播放'
            : repeat === 'all'
            ? '列表循环'
            : '单曲循环'
        }
        hitSlop={8}
        onPress={onCycleRepeat}
        style={({ pressed }) => [
          styles.controlSide,
          compact ? styles.controlSideCompact : null,
          { opacity: pressed ? 0.55 : repeat === 'off' ? 0.72 : 1 },
        ]}
      >
        <Icon
          name={repeat === 'one' ? 'repeatOne' : 'repeat'}
          size={compact ? 17 : 20}
          color={repeat === 'off' ? muted : tint}
        />
      </Pressable>
    </View>
  );
}

interface DockAction {
  key: string;
  icon: IconName;
  label: string;
  active?: boolean;
  onPress: () => void;
}

function buildActions(props: PlayerLayoutProps): DockAction[] {
  return [
    {
      key: 'lyrics',
      icon: 'lyrics',
      label: '歌词',
      active: props.lyricsFocus,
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
      label: props.sleepTimer
        ? `定时 ${formatTime(props.sleepRemainingMs)}`
        : '定时',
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
}

function DockRow({
  items,
  tint: _tint,
  muted,
  activeTint,
  glass = false,
}: {
  items: DockAction[];
  tint: string;
  muted: string;
  activeTint: string;
  glass?: boolean;
}) {
  return (
    <View style={styles.dockRow}>
      {items.map(item => {
        const color = item.active ? activeTint : muted;
        return (
          <Pressable
            key={item.key}
            accessibilityRole="button"
            accessibilityLabel={item.label}
            onPress={item.onPress}
            style={({ pressed }) => [
              styles.dockItem,
              {
                backgroundColor: pressed
                  ? glass
                    ? 'rgba(255,255,255,0.12)'
                    : withAlpha(activeTint, 0.1)
                  : 'transparent',
              },
            ]}
          >
            <Icon name={item.icon} size={18} color={color} />
            <Text numberOfLines={1} style={[styles.dockLabel, { color }]}>
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function EmptyLyrics({
  loading,
  color,
  muted,
  orbBg,
}: {
  loading: boolean;
  color: string;
  muted: string;
  orbBg: string;
}) {
  return (
    <View style={styles.emptyLyrics}>
      <View style={[styles.emptyOrb, { backgroundColor: orbBg }]}>
        <Icon name="lyrics" size={22} color={color} />
      </View>
      <Text style={[styles.emptyText, { color: muted }]}>
        {loading ? '正在加载歌词' : '暂无歌词'}
      </Text>
    </View>
  );
}

function TopBar({
  props,
  dark = false,
}: {
  props: PlayerLayoutProps;
  dark?: boolean;
}) {
  const { colors } = useTheme();
  const glassStyle = dark
    ? {
        backgroundColor: 'rgba(12, 14, 28, 0.34)',
        borderColor: GLASS_BORDER,
      }
    : {
        backgroundColor: colors.surface,
        borderColor: colors.border,
      };
  const ink = dark ? GLASS_INK : colors.text;
  return (
    <View style={[styles.topBar, { paddingTop: props.insetTop + space[8] }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={props.lyricsFocus ? '收起歌词' : '收起播放页'}
        hitSlop={8}
        onPress={props.lyricsFocus ? props.onExitLyricsFocus : props.onClose}
        style={({ pressed }) => [
          styles.circleButton,
          glassStyle,
          { transform: [{ scale: pressed ? 0.92 : 1 }] },
        ]}
      >
        <Icon name="chevronDown" size={20} color={ink} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`切换播放页风格，当前为${
          LAYOUT_LABELS[props.layout]
        }`}
        hitSlop={8}
        onPress={props.onCycleLayout}
        style={({ pressed }) => [
          styles.layoutPill,
          glassStyle,
          { opacity: pressed ? 0.75 : 1 },
        ]}
      >
        <Text
          style={[
            styles.layoutPillText,
            { color: dark ? GLASS_INK : colors.text },
          ]}
        >
          {LAYOUT_LABELS[props.layout]}
        </Text>
      </Pressable>
    </View>
  );
}

function HeartButton({
  active,
  onPress,
  glass = false,
}: {
  active: boolean;
  onPress: () => void;
  glass?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={active ? '取消收藏' : '收藏'}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [
        styles.heartButton,
        glass
          ? {
              backgroundColor: 'rgba(255,255,255,0.12)',
              borderColor: GLASS_BORDER,
              borderWidth: StyleSheet.hairlineWidth,
            }
          : {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderWidth: StyleSheet.hairlineWidth,
            },
        { transform: [{ scale: pressed ? 0.88 : 1 }] },
      ]}
    >
      <Icon
        name="heart"
        size={19}
        color={
          active
            ? glass
              ? '#FF8FA8'
              : colors.accent
            : glass
            ? GLASS_MUTED
            : colors.textMuted
        }
      />
    </Pressable>
  );
}

/** 版本一：极简歌词 / 干净留白，左对齐歌词 + 底部悬浮操作坞。 */
function MinimalPortrait(props: PlayerLayoutProps) {
  const { colors, mode } = useTheme();
  const { width } = useWindowDimensions();
  const { track, lines, activeLineIndex, lyricsLoading, lyricsFocus } = props;
  const playing = props.status === 'playing' || props.status === 'buffering';
  const actions = buildActions(props);

  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <TopBar props={props} />
      <View style={styles.minimalBody}>
        <View style={styles.minimalTrackRow}>
          <Cover
            uri={track.artworkUri}
            title={track.title}
            size={60}
            borderRadius={radius[16]}
          />
          <View style={styles.trackInfo}>
            <Text
              numberOfLines={1}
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
          </View>
          <HeartButton
            active={props.isFavorite}
            onPress={props.onToggleFavorite}
          />
        </View>
        <View style={styles.lyricsFlex}>
          {lines.length > 0 ? (
            <LyricWindow
              lines={lines}
              activeIndex={activeLineIndex}
              variant="minimal"
              maxWidth={width - 48}
              activeColor={colors.accent}
              idleColor={colors.textMuted}
              onPressLine={line => props.onSeek(line.time)}
            />
          ) : (
            <EmptyLyrics
              loading={lyricsLoading}
              color={colors.accent}
              muted={colors.textMuted}
              orbBg={colors.accentSoft}
            />
          )}
        </View>
      </View>
      <View
        style={[
          styles.footer,
          { paddingBottom: props.insetBottom + space[12] },
        ]}
      >
        <Slider
          value={props.position}
          max={props.duration > 0 ? props.duration : 1}
          color={colors.accent}
          trackColor={colors.border}
          onSlideEnd={props.onSeek}
        />
        <View style={styles.timeRow}>
          <Text style={[styles.timeText, { color: colors.textMuted }]}>
            {formatTime(props.position)}
          </Text>
          <Text style={[styles.timeText, { color: colors.textMuted }]}>
            {formatDurationLabel(props.duration)}
          </Text>
        </View>
        <CleanControls
          playing={playing}
          repeat={props.repeat}
          shuffle={props.shuffle}
          tint={colors.accent}
          muted={colors.textMuted}
          playBg={colors.accent}
          playInk={colors.onAccent}
          onTogglePlay={props.onTogglePlay}
          onNext={props.onNext}
          onPrevious={props.onPrevious}
          onCycleRepeat={props.onCycleRepeat}
          onToggleShuffle={props.onToggleShuffle}
        />
        {!lyricsFocus ? (
          <View
            style={[
              styles.minimalDock,
              {
                backgroundColor:
                  mode === 'dark'
                    ? colors.surface
                    : 'rgba(255, 255, 255, 0.86)',
                borderColor: colors.border,
                shadowColor: colors.shadow,
              },
            ]}
          >
            <DockRow
              items={actions}
              tint={colors.accent}
              muted={colors.textMuted}
              activeTint={colors.accent}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** 版本二：封面沉浸 / 杂志留白，满幅封面渐隐到底色，搭配大号歌词。 */
function EditorialPortrait(props: PlayerLayoutProps) {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const { track, lines, activeLineIndex, lyricsLoading, lyricsFocus } = props;
  const playing = props.status === 'playing' || props.status === 'buffering';
  const actions = buildActions(props);
  const tightHeight = height < 740;
  const heroHeight = Math.min(
    width * (tightHeight ? 0.78 : 0.92),
    height * (tightHeight ? 0.36 : 0.44),
  );

  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <View style={{ width, height: heroHeight, overflow: 'hidden' }}>
        {track.artworkUri ? (
          <Image
            source={{ uri: track.artworkUri }}
            resizeMode="cover"
            style={StyleSheet.absoluteFill}
          />
        ) : (
          <Cover
            uri={undefined}
            title={track.title}
            size={width}
            borderRadius={0}
          />
        )}
        <FadeStrips color={colors.background} height={heroHeight * 0.46} />
        <View style={styles.heroHeader}>
          <TopBar props={props} dark />
        </View>
      </View>
      <View style={styles.editorialBody}>
        <View style={styles.editorialMetaRow}>
          <View style={styles.trackInfo}>
            <Text
              numberOfLines={1}
              style={[styles.editorialTitle, { color: colors.text }]}
            >
              {track.title}
            </Text>
            <Text
              numberOfLines={1}
              style={[styles.editorialArtist, { color: colors.textMuted }]}
            >
              {track.artist}
            </Text>
          </View>
          <HeartButton
            active={props.isFavorite}
            onPress={props.onToggleFavorite}
          />
        </View>
        <View style={styles.lyricsFlex}>
          {lines.length > 0 ? (
            <LyricWindow
              lines={lines}
              activeIndex={activeLineIndex}
              variant="editorial"
              maxWidth={width - 48}
              activeColor={colors.text}
              idleColor={colors.textMuted}
              onPressLine={line => props.onSeek(line.time)}
            />
          ) : (
            <EmptyLyrics
              loading={lyricsLoading}
              color={colors.accent}
              muted={colors.textMuted}
              orbBg={colors.accentSoft}
            />
          )}
        </View>
        <View>
          <Slider
            value={props.position}
            max={props.duration > 0 ? props.duration : 1}
            color={colors.accent}
            trackColor={colors.border}
            onSlideEnd={props.onSeek}
          />
          <View style={styles.timeRow}>
            <Text style={[styles.timeText, { color: colors.textMuted }]}>
              {formatTime(props.position)}
            </Text>
            <Text style={[styles.timeText, { color: colors.textMuted }]}>
              {formatDurationLabel(props.duration)}
            </Text>
          </View>
          <CleanControls
            playing={playing}
            repeat={props.repeat}
            shuffle={props.shuffle}
            tint={colors.accent}
            muted={colors.textMuted}
            playBg={colors.accent}
            playInk={colors.onAccent}
            onTogglePlay={props.onTogglePlay}
            onNext={props.onNext}
            onPrevious={props.onPrevious}
            onCycleRepeat={props.onCycleRepeat}
            onToggleShuffle={props.onToggleShuffle}
          />
          {!lyricsFocus ? (
            <View style={styles.editorialDock}>
              <DockRow
                items={actions}
                tint={colors.accent}
                muted={colors.textMuted}
                activeTint={colors.accent}
              />
            </View>
          ) : null}
        </View>
      </View>
      <View
        pointerEvents="none"
        style={{ height: props.insetBottom + space[4] }}
      />
    </View>
  );
}

/** 版本三：液态玻璃 / 全屏氛围封面，玻璃歌词面板与律动波形。 */
function GlassPortrait(props: PlayerLayoutProps) {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const { track, lines, activeLineIndex, lyricsLoading, lyricsFocus } = props;
  const playing = props.status === 'playing' || props.status === 'buffering';
  const actions = buildActions(props);

  return (
    <View style={[styles.flex, styles.glassRoot]}>
      {track.artworkUri ? (
        <Image
          source={{ uri: track.artworkUri }}
          resizeMode="cover"
          blurRadius={36}
          style={[StyleSheet.absoluteFill, { opacity: 0.72 }]}
        />
      ) : (
        <View style={styles.glassFallbackArt}>
          <Cover
            uri={undefined}
            title={track.title}
            size={width * 1.2}
            borderRadius={0}
          />
        </View>
      )}
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: 'rgba(9, 11, 24, 0.5)' },
        ]}
      />
      <View
        style={[
          styles.flex,
          {
            paddingTop: props.insetTop + space[8],
            paddingBottom: props.insetBottom + space[12],
          },
        ]}
      >
        <TopBar props={props} dark />
        <View style={styles.glassTrackRow}>
          <View style={styles.glassCoverFrame}>
            <Cover
              uri={track.artworkUri}
              title={track.title}
              size={54}
              borderRadius={radius[14]}
            />
          </View>
          <View style={styles.trackInfo}>
            <Text numberOfLines={1} style={styles.glassTitle}>
              {track.title}
            </Text>
            <Text numberOfLines={1} style={styles.glassArtist}>
              {track.artist}
            </Text>
          </View>
          <HeartButton
            active={props.isFavorite}
            onPress={props.onToggleFavorite}
            glass
          />
        </View>

        <View style={styles.glassPanel}>
          <View style={styles.glassWaveTop}>
            <EqualizerBars
              playing={playing}
              color="#C4F0FF"
              barCount={15}
              size={18}
            />
          </View>
          <View style={styles.lyricsFlex}>
            {lines.length > 0 ? (
              <LyricWindow
                lines={lines}
                activeIndex={activeLineIndex}
                variant="glass"
                maxWidth={width - 88}
                activeColor={GLASS_INK}
                idleColor={GLASS_MUTED}
                compact={height < 720}
                onPressLine={line => props.onSeek(line.time)}
              />
            ) : (
              <EmptyLyrics
                loading={lyricsLoading}
                color={GLASS_INK}
                muted={GLASS_MUTED}
                orbBg="rgba(255,255,255,0.14)"
              />
            )}
          </View>
          <View style={styles.glassWaveBottom}>
            <EqualizerBars
              playing={playing}
              color={withAlpha(colors.accent, 0.9)}
              barCount={24}
              size={10}
            />
          </View>
        </View>

        <View style={styles.glassFooter}>
          <Slider
            value={props.position}
            max={props.duration > 0 ? props.duration : 1}
            color={GLASS_INK}
            trackColor="rgba(255, 255, 255, 0.24)"
            onSlideEnd={props.onSeek}
          />
          <View style={styles.timeRow}>
            <Text style={[styles.timeText, styles.glassTime]}>
              {formatTime(props.position)}
            </Text>
            <Text style={[styles.timeText, styles.glassTime]}>
              {formatDurationLabel(props.duration)}
            </Text>
          </View>
          <CleanControls
            playing={playing}
            repeat={props.repeat}
            shuffle={props.shuffle}
            tint={GLASS_INK}
            muted={GLASS_MUTED}
            playBg="rgba(255, 255, 255, 0.16)"
            playInk={GLASS_INK}
            glass
            onTogglePlay={props.onTogglePlay}
            onNext={props.onNext}
            onPrevious={props.onPrevious}
            onCycleRepeat={props.onCycleRepeat}
            onToggleShuffle={props.onToggleShuffle}
          />
          {!lyricsFocus ? (
            <View style={styles.glassDock}>
              <DockRow
                items={actions}
                tint={GLASS_INK}
                muted={GLASS_MUTED}
                activeTint="#C4F0FF"
                glass
              />
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

function FadeSide({ color, width }: { color: string; width: number }) {
  const count = 16;
  return (
    <View pointerEvents="none" style={[styles.fadeSide, { width }]}>
      {Array.from({ length: count }).map((_, index) => (
        <View
          key={index}
          style={{
            flex: 1,
            backgroundColor: color,
            opacity: Math.pow((index + 1) / count, 2),
          }}
        />
      ))}
    </View>
  );
}

function LandscapeTopBar({
  props,
  dark = false,
}: {
  props: PlayerLayoutProps;
  dark?: boolean;
}) {
  const { colors } = useTheme();
  const actions = buildActions(props);
  const glassStyle = dark
    ? {
        backgroundColor: 'rgba(12, 14, 28, 0.34)',
        borderColor: GLASS_BORDER,
      }
    : {
        backgroundColor: colors.surface,
        borderColor: colors.border,
      };
  const ink = dark ? GLASS_INK : colors.text;
  const muted = dark ? GLASS_MUTED : colors.textMuted;
  const activeColor = dark ? '#C4F0FF' : colors.accent;
  return (
    <View style={styles.lTopBar}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={props.lyricsFocus ? '收起歌词' : '收起播放页'}
        hitSlop={8}
        onPress={props.lyricsFocus ? props.onExitLyricsFocus : props.onClose}
        style={({ pressed }) => [
          styles.lCircleButton,
          glassStyle,
          { transform: [{ scale: pressed ? 0.92 : 1 }] },
        ]}
      >
        <Icon name="chevronDown" size={18} color={ink} />
      </Pressable>
      <View style={styles.lTopActions}>
        {actions.map(item => {
          const onPress =
            item.key === 'lyrics' && props.lyricsFocus
              ? props.onExitLyricsFocus
              : item.onPress;
          return (
            <Pressable
              key={item.key}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              hitSlop={4}
              onPress={onPress}
              style={({ pressed }) => [
                styles.lActionButton,
                glassStyle,
                { opacity: pressed ? 0.65 : 1 },
              ]}
            >
              <Icon
                name={item.icon}
                size={16}
                color={item.active ? activeColor : muted}
              />
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`切换播放页风格，当前为${
            LAYOUT_LABELS[props.layout]
          }`}
          hitSlop={6}
          onPress={props.onCycleLayout}
          style={({ pressed }) => [
            styles.lLayoutPill,
            glassStyle,
            { opacity: pressed ? 0.75 : 1 },
          ]}
        >
          <Text style={[styles.layoutPillText, { color: ink }]}>
            {LAYOUT_LABELS[props.layout]}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

/** 横屏 · 极简：左侧干净封面与大标题，右侧左对齐歌词 + 播控。 */
function MinimalLandscape(props: PlayerLayoutProps) {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const { track, lines, activeLineIndex, lyricsLoading, lyricsFocus } = props;
  const playing = props.status === 'playing' || props.status === 'buffering';
  const coverSize = Math.max(92, Math.min(height - 180, width * 0.23, 176));
  const lyricsWidth = lyricsFocus ? width - 160 : width * 0.54;

  return (
    <View
      style={[
        styles.flex,
        {
          backgroundColor: colors.background,
          paddingTop: props.insetTop + space[6],
          paddingBottom: props.insetBottom + space[6],
        },
      ]}
    >
      <LandscapeTopBar props={props} />
      <View
        style={[styles.lContent, lyricsFocus ? styles.lContentFocus : null]}
      >
        {!lyricsFocus ? (
          <View style={styles.lArtCol}>
            <Cover
              uri={track.artworkUri}
              title={track.title}
              size={coverSize}
              borderRadius={radius[24]}
            />
            <View style={[styles.lMetaRow, { width: coverSize }]}>
              <View style={styles.lMetaText}>
                <Text
                  numberOfLines={1}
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
              </View>
              <HeartButton
                active={props.isFavorite}
                onPress={props.onToggleFavorite}
              />
            </View>
          </View>
        ) : null}
        <View
          style={[styles.lRightCol, lyricsFocus ? styles.lRightColFocus : null]}
        >
          <View style={styles.lyricsFlex}>
            {lines.length > 0 ? (
              <LyricWindow
                lines={lines}
                activeIndex={activeLineIndex}
                variant="minimal"
                maxWidth={Math.min(lyricsWidth, 640)}
                activeColor={colors.accent}
                idleColor={colors.textMuted}
                compact={height < 430}
                onPressLine={line => props.onSeek(line.time)}
              />
            ) : (
              <EmptyLyrics
                loading={lyricsLoading}
                color={colors.accent}
                muted={colors.textMuted}
                orbBg={colors.accentSoft}
              />
            )}
          </View>
          <Slider
            value={props.position}
            max={props.duration > 0 ? props.duration : 1}
            color={colors.accent}
            trackColor={colors.border}
            onSlideEnd={props.onSeek}
          />
          <View style={styles.timeRow}>
            <Text style={[styles.timeText, { color: colors.textMuted }]}>
              {formatTime(props.position)}
            </Text>
            <Text style={[styles.timeText, { color: colors.textMuted }]}>
              {formatDurationLabel(props.duration)}
            </Text>
          </View>
          <CleanControls
            compact
            playing={playing}
            repeat={props.repeat}
            shuffle={props.shuffle}
            tint={colors.accent}
            muted={colors.textMuted}
            playBg={colors.accent}
            playInk={colors.onAccent}
            onTogglePlay={props.onTogglePlay}
            onNext={props.onNext}
            onPrevious={props.onPrevious}
            onCycleRepeat={props.onCycleRepeat}
            onToggleShuffle={props.onToggleShuffle}
          />
        </View>
      </View>
    </View>
  );
}

/** 横屏 · 封面：左侧满幅封面渐隐，右侧杂志式歌词。 */
function EditorialLandscape(props: PlayerLayoutProps) {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const { track, lines, activeLineIndex, lyricsLoading, lyricsFocus } = props;
  const playing = props.status === 'playing' || props.status === 'buffering';
  const artWidth = Math.max(180, Math.min(height * 0.82, width * 0.4));
  const lyricsWidth = lyricsFocus ? width - 160 : width - artWidth - 120;

  return (
    <View
      style={[
        styles.flex,
        {
          backgroundColor: colors.background,
          paddingTop: props.insetTop + space[6],
          paddingBottom: props.insetBottom + space[6],
        },
      ]}
    >
      <LandscapeTopBar props={props} />
      <View
        style={[styles.lContent, lyricsFocus ? styles.lContentFocus : null]}
      >
        {!lyricsFocus ? (
          <View style={[styles.lEditorialArt, { width: artWidth }]}>
            {track.artworkUri ? (
              <Image
                source={{ uri: track.artworkUri }}
                resizeMode="cover"
                style={StyleSheet.absoluteFill}
              />
            ) : (
              <View style={styles.lFallbackArt}>
                <Cover
                  uri={undefined}
                  title={track.title}
                  size={artWidth}
                  borderRadius={0}
                />
              </View>
            )}
            <FadeStrips color={colors.background} height={128} />
            <FadeSide color={colors.background} width={64} />
            <View style={styles.lEditorialMeta}>
              <View style={styles.lMetaText}>
                <Text
                  numberOfLines={1}
                  style={[styles.editorialTitle, { color: colors.text }]}
                >
                  {track.title}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[styles.editorialArtist, { color: colors.textMuted }]}
                >
                  {track.artist}
                </Text>
              </View>
              <HeartButton
                active={props.isFavorite}
                onPress={props.onToggleFavorite}
              />
            </View>
          </View>
        ) : null}
        <View
          style={[styles.lRightCol, lyricsFocus ? styles.lRightColFocus : null]}
        >
          <View style={styles.lyricsFlex}>
            {lines.length > 0 ? (
              <LyricWindow
                lines={lines}
                activeIndex={activeLineIndex}
                variant="editorial"
                maxWidth={Math.min(lyricsWidth, 660)}
                activeColor={colors.text}
                idleColor={colors.textMuted}
                compact={height < 440}
                onPressLine={line => props.onSeek(line.time)}
              />
            ) : (
              <EmptyLyrics
                loading={lyricsLoading}
                color={colors.accent}
                muted={colors.textMuted}
                orbBg={colors.accentSoft}
              />
            )}
          </View>
          <Slider
            value={props.position}
            max={props.duration > 0 ? props.duration : 1}
            color={colors.accent}
            trackColor={colors.border}
            onSlideEnd={props.onSeek}
          />
          <View style={styles.timeRow}>
            <Text style={[styles.timeText, { color: colors.textMuted }]}>
              {formatTime(props.position)}
            </Text>
            <Text style={[styles.timeText, { color: colors.textMuted }]}>
              {formatDurationLabel(props.duration)}
            </Text>
          </View>
          <CleanControls
            compact
            playing={playing}
            repeat={props.repeat}
            shuffle={props.shuffle}
            tint={colors.accent}
            muted={colors.textMuted}
            playBg={colors.accent}
            playInk={colors.onAccent}
            onTogglePlay={props.onTogglePlay}
            onNext={props.onNext}
            onPrevious={props.onPrevious}
            onCycleRepeat={props.onCycleRepeat}
            onToggleShuffle={props.onToggleShuffle}
          />
        </View>
      </View>
    </View>
  );
}

/** 横屏 · 液态玻璃：全屏模糊封面 + 左右玻璃面板。 */
function GlassLandscape(props: PlayerLayoutProps) {
  const { width, height } = useWindowDimensions();
  const { track, lines, activeLineIndex, lyricsLoading, lyricsFocus } = props;
  const playing = props.status === 'playing' || props.status === 'buffering';
  const coverSize = Math.max(88, Math.min(height - 190, width * 0.21, 164));
  const showWaves = height >= 430;
  const lyricsWidth = lyricsFocus ? width - 160 : width * 0.54;

  return (
    <View style={[styles.flex, styles.glassRoot]}>
      {track.artworkUri ? (
        <Image
          source={{ uri: track.artworkUri }}
          resizeMode="cover"
          blurRadius={36}
          style={[StyleSheet.absoluteFill, { opacity: 0.72 }]}
        />
      ) : (
        <View style={styles.glassFallbackArt}>
          <Cover
            uri={undefined}
            title={track.title}
            size={width * 0.7}
            borderRadius={0}
          />
        </View>
      )}
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: 'rgba(9, 11, 24, 0.5)' },
        ]}
      />
      <View
        style={[
          styles.flex,
          {
            paddingTop: props.insetTop + space[6],
            paddingBottom: props.insetBottom + space[6],
          },
        ]}
      >
        <LandscapeTopBar props={props} dark />
        <View
          style={[styles.lContent, lyricsFocus ? styles.lContentFocus : null]}
        >
          {!lyricsFocus ? (
            <View style={styles.lArtCol}>
              <View style={styles.glassCoverFrame}>
                <Cover
                  uri={track.artworkUri}
                  title={track.title}
                  size={coverSize}
                  borderRadius={radius[20]}
                />
              </View>
              <View style={[styles.lMetaRow, { width: coverSize + 4 }]}>
                <View style={styles.lMetaText}>
                  <Text numberOfLines={1} style={styles.glassTitle}>
                    {track.title}
                  </Text>
                  <Text numberOfLines={1} style={styles.glassArtist}>
                    {track.artist}
                  </Text>
                </View>
                <HeartButton
                  active={props.isFavorite}
                  onPress={props.onToggleFavorite}
                  glass
                />
              </View>
            </View>
          ) : null}
          <View
            style={[
              styles.lGlassPanel,
              lyricsFocus ? styles.lRightColFocus : null,
            ]}
          >
            {showWaves ? (
              <View style={styles.lWaveTop}>
                <EqualizerBars
                  playing={playing}
                  color="#C4F0FF"
                  barCount={13}
                  size={11}
                />
              </View>
            ) : null}
            <View style={styles.lyricsFlex}>
              {lines.length > 0 ? (
                <LyricWindow
                  lines={lines}
                  activeIndex={activeLineIndex}
                  variant="glass"
                  maxWidth={Math.min(lyricsWidth, 640)}
                  activeColor={GLASS_INK}
                  idleColor={GLASS_MUTED}
                  compact={height < 520}
                  onPressLine={line => props.onSeek(line.time)}
                />
              ) : (
                <EmptyLyrics
                  loading={lyricsLoading}
                  color={GLASS_INK}
                  muted={GLASS_MUTED}
                  orbBg="rgba(255,255,255,0.14)"
                />
              )}
            </View>
            <Slider
              value={props.position}
              max={props.duration > 0 ? props.duration : 1}
              color={GLASS_INK}
              trackColor="rgba(255, 255, 255, 0.24)"
              onSlideEnd={props.onSeek}
            />
            <View style={styles.timeRow}>
              <Text style={[styles.timeText, styles.glassTime]}>
                {formatTime(props.position)}
              </Text>
              <Text style={[styles.timeText, styles.glassTime]}>
                {formatDurationLabel(props.duration)}
              </Text>
            </View>
            <CleanControls
              compact
              glass
              playing={playing}
              repeat={props.repeat}
              shuffle={props.shuffle}
              tint={GLASS_INK}
              muted={GLASS_MUTED}
              playBg="rgba(255, 255, 255, 0.16)"
              playInk={GLASS_INK}
              onTogglePlay={props.onTogglePlay}
              onNext={props.onNext}
              onPrevious={props.onPrevious}
              onCycleRepeat={props.onCycleRepeat}
              onToggleShuffle={props.onToggleShuffle}
            />
          </View>
        </View>
      </View>
    </View>
  );
}

export function PlayerThemeView(props: PlayerLayoutProps) {
  if (props.layout === 'minimal') {
    return <MinimalPortrait {...props} />;
  }
  if (props.layout === 'theater') {
    return <GlassPortrait {...props} />;
  }
  return <EditorialPortrait {...props} />;
}

export function PlayerLandscapeThemeView(props: PlayerLayoutProps) {
  if (props.layout === 'minimal') {
    return <MinimalLandscape {...props} />;
  }
  if (props.layout === 'theater') {
    return <GlassLandscape {...props} />;
  }
  return <EditorialLandscape {...props} />;
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  fadeWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  fadeReverse: {
    flexDirection: 'column-reverse',
  },
  fadeSide: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    flexDirection: 'row',
  },
  lTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space[20],
  },
  lTopActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[8],
  },
  lCircleButton: {
    width: 38,
    height: 38,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lActionButton: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lLayoutPill: {
    minHeight: 34,
    paddingHorizontal: space[12],
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'stretch',
    justifyContent: 'center',
    paddingHorizontal: space[20],
    marginTop: space[8],
  },
  lContentFocus: {
    justifyContent: 'center',
  },
  lArtCol: {
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: space[20],
  },
  lMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: space[12],
  },
  lMetaText: {
    flex: 1,
    marginRight: space[10],
  },
  lRightCol: {
    flex: 1,
    justifyContent: 'center',
  },
  lRightColFocus: {
    width: '100%',
    maxWidth: 680,
  },
  lEditorialArt: {
    alignSelf: 'stretch',
    borderRadius: radius[24],
    overflow: 'hidden',
    backgroundColor: '#000000',
    marginRight: space[20],
  },
  lFallbackArt: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lEditorialMeta: {
    position: 'absolute',
    left: space[16],
    right: space[16],
    bottom: space[12],
    flexDirection: 'row',
    alignItems: 'center',
  },
  lGlassPanel: {
    flex: 1,
    borderRadius: radius[28],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: GLASS_BORDER,
    backgroundColor: GLASS_FILL,
    overflow: 'hidden',
    paddingHorizontal: space[18],
    paddingVertical: space[6],
    justifyContent: 'center',
  },
  lWaveTop: {
    alignItems: 'center',
    paddingTop: space[4],
    paddingBottom: space[2],
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space[20],
  },
  heroHeader: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  circleButton: {
    width: 42,
    height: 42,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  layoutPill: {
    minHeight: 36,
    paddingHorizontal: space[14],
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  layoutPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  trackInfo: {
    flex: 1,
    marginLeft: space[14],
    marginRight: space[10],
  },
  heartButton: {
    width: 42,
    height: 42,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lyricsFlex: {
    flex: 1,
    justifyContent: 'center',
  },
  lyricWindow: {
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  lyricWindowCenter: {
    alignItems: 'center',
  },
  lyricRow: {
    alignSelf: 'stretch',
    paddingVertical: space[7],
  },
  lyricRowCenter: {
    alignItems: 'center',
  },
  lyricRowActive: {
    paddingVertical: space[10],
  },
  lyricText: {
    includeFontPadding: false,
  },
  emptyLyrics: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: space[24],
  },
  emptyOrb: {
    width: 60,
    height: 60,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space[14],
  },
  emptyText: {
    fontSize: 14,
  },
  footer: {
    paddingHorizontal: space[24],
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
  glassTime: {
    color: GLASS_MUTED,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space[4],
    marginTop: space[10],
  },
  controlsRowCompact: {
    marginTop: space[4],
  },
  controlSide: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlSideCompact: {
    width: 38,
    height: 38,
  },
  controlTransport: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlTransportCompact: {
    width: 42,
    height: 42,
  },
  playButton: {
    width: 64,
    height: 64,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.3,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  playButtonCompact: {
    width: 52,
    height: 52,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
  },
  dockRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dockItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: space[8],
    borderRadius: radius[18],
    gap: space[4],
    minHeight: 48,
  },
  dockLabel: {
    fontSize: 10,
    fontWeight: '600',
  },
  minimalBody: {
    flex: 1,
    paddingHorizontal: space[24],
  },
  minimalTrackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: space[18],
    marginBottom: space[10],
  },
  minimalTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  minimalArtist: {
    marginTop: space[4],
    fontSize: 13,
    fontWeight: '500',
  },
  minimalDock: {
    marginTop: space[12],
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space[8],
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  editorialBody: {
    flex: 1,
    paddingHorizontal: space[24],
    marginTop: -space[10],
  },
  editorialMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: space[6],
  },
  editorialTitle: {
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: 0.1,
  },
  editorialArtist: {
    marginTop: space[4],
    fontSize: 13,
    fontWeight: '500',
  },
  editorialDock: {
    marginTop: space[6],
  },
  glassRoot: {
    backgroundColor: '#121224',
    overflow: 'hidden',
  },
  glassFallbackArt: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glassGlowTop: {
    position: 'absolute',
    width: 300,
    height: 300,
    borderRadius: 150,
    top: -150,
    right: -90,
    opacity: 0.45,
  },
  glassGlowBottom: {
    position: 'absolute',
    width: 320,
    height: 320,
    borderRadius: 160,
    bottom: -190,
    left: -120,
    opacity: 0.4,
  },
  glassTrackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space[20],
    marginTop: space[12],
  },
  glassCoverFrame: {
    borderRadius: radius[16],
    padding: 2,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: GLASS_BORDER,
  },
  glassTitle: {
    color: GLASS_INK,
    fontSize: 17,
    fontWeight: '700',
  },
  glassArtist: {
    color: GLASS_MUTED,
    marginTop: space[3],
    fontSize: 12,
  },
  glassPanel: {
    flex: 1,
    marginHorizontal: space[18],
    marginTop: space[14],
    marginBottom: space[10],
    borderRadius: radius[32],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: GLASS_BORDER,
    backgroundColor: GLASS_FILL,
    overflow: 'hidden',
    paddingHorizontal: space[18],
  },
  glassWaveTop: {
    alignItems: 'center',
    paddingTop: space[16],
    paddingBottom: space[4],
  },
  glassWaveBottom: {
    alignItems: 'center',
    paddingBottom: space[16],
    paddingTop: space[4],
  },
  glassFooter: {
    paddingHorizontal: space[24],
  },
  glassDock: {
    marginTop: space[8],
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: GLASS_BORDER,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: space[8],
  },
});
