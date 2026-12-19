import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  FlatList,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { findActiveLineIndex, formatTime } from '../../core/lyrics';
import { useLibrary } from '../../core/library/LibraryProvider';
import { nextLayout } from '../../core/player/queue';
import { usePlayer, usePlayerProgress } from '../../core/player/PlayerProvider';
import { useSettings } from '../../core/settings/SettingsProvider';
import type { PlayerLayout } from '../../core/types';
import { BottomSheet } from '../../design/components/BottomSheet';
import { Cover } from '../../design/components/Cover';
import { EmptyState } from '../../design/components/EmptyState';
import { Icon } from '../../design/components/Icon';
import { PageHeader } from '../../design/components/PageHeader';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { useNavigation } from '../navigation/NavigationProvider';
import { useTrackMenu } from '../track/TrackMenuProvider';
import { LyricsStage } from './LyricsStage';
import { PlayerLandscape } from './PlayerLandscape';
import { PlayerPortrait } from './PlayerPortrait';
import type { PlayerLayoutProps } from './playerTypes';
import { useCurrentLyrics } from './useCurrentLyrics';

const SLEEP_OPTIONS = [15, 30, 60];

export function PlayerScreen() {
  const { colors, reducedMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const navigation = useNavigation();
  const { settings } = useSettings();
  const { isFavorite, toggleFavorite } = useLibrary();
  const { openTrackMenu } = useTrackMenu();
  const {
    currentTrack,
    queue,
    currentIndex,
    status,
    repeat,
    shuffle,
    sleepTimer,
    sleepRemainingMs,
    togglePlay,
    next,
    previous,
    seek,
    cycleRepeat,
    toggleShuffle,
    jumpTo,
    removeFromQueue,
    startSleepTimer,
    cancelSleepTimer,
  } = usePlayer();
  const { position, duration } = usePlayerProgress();
  const { lines, loading: lyricsLoading } = useCurrentLyrics();

  const [layout, setLayout] = useState<PlayerLayout>(
    settings.appearance.defaultLayout,
  );
  const [stageVisible, setStageVisible] = useState(false);
  const [queueVisible, setQueueVisible] = useState(false);
  const [sleepVisible, setSleepVisible] = useState(false);

  const entrance = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;

  useEffect(() => {
    setLayout(settings.appearance.defaultLayout);
  }, [settings.appearance.defaultLayout]);

  useEffect(() => {
    if (reducedMotion) {
      entrance.setValue(1);
      return;
    }
    Animated.timing(entrance, {
      toValue: 1,
      duration: 320,
      useNativeDriver: true,
    }).start();
  }, [entrance, reducedMotion]);

  const close = useCallback(() => {
    navigation.pop();
  }, [navigation]);

  const handleTogglePlay = useCallback(() => {
    void togglePlay();
  }, [togglePlay]);

  const handleNext = useCallback(() => {
    void next();
  }, [next]);

  const handlePrevious = useCallback(() => {
    void previous();
  }, [previous]);

  const handleSeek = useCallback(
    (positionMs: number) => {
      void seek(positionMs);
    },
    [seek],
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, gesture) => {
          if (queueVisible || sleepVisible || stageVisible) {
            return false;
          }
          const absX = Math.abs(gesture.dx);
          const absY = Math.abs(gesture.dy);
          return absX > 18 || absY > 22;
        },
        onPanResponderRelease: (_event, gesture) => {
          const absX = Math.abs(gesture.dx);
          const absY = Math.abs(gesture.dy);
          if (absX > 64 && absX > absY) {
            if (gesture.dx < 0) {
              handleNext();
            } else {
              handlePrevious();
            }
            return;
          }
          if (absY > 80 && absY > absX) {
            if (gesture.dy > 0) {
              close();
            } else {
              setStageVisible(true);
            }
          }
        },
      }),
    [
      queueVisible,
      sleepVisible,
      stageVisible,
      handleNext,
      handlePrevious,
      close,
    ],
  );

  const activeLineIndex = useMemo(
    () => findActiveLineIndex(lines, position),
    [lines, position],
  );

  if (!currentTrack) {
    return (
      <View
        style={[
          styles.root,
          { backgroundColor: colors.background, paddingTop: insets.top },
        ]}
      >
        <PageHeader title="正在播放" onBack={close} />
        <View style={styles.emptyWrap}>
          <EmptyState
            title="还没有正在播放的歌曲"
            description="从曲库或搜索里挑一首歌开始播放"
            actionLabel="返回"
            onAction={close}
          />
        </View>
      </View>
    );
  }

  const isLandscape = width > height;

  const layoutProps: PlayerLayoutProps = {
    track: currentTrack,
    status,
    position,
    duration,
    repeat,
    shuffle,
    isFavorite: isFavorite(currentTrack.id),
    layout,
    lines,
    activeLineIndex,
    lyricsLoading,
    sleepTimer,
    sleepRemainingMs,
    insetTop: insets.top,
    insetBottom: insets.bottom,
    onClose: close,
    onTogglePlay: handleTogglePlay,
    onNext: handleNext,
    onPrevious: handlePrevious,
    onSeek: handleSeek,
    onCycleRepeat: cycleRepeat,
    onToggleShuffle: toggleShuffle,
    onToggleFavorite: () => toggleFavorite(currentTrack),
    onCycleLayout: () => setLayout(prev => nextLayout(prev)),
    onOpenLyrics: () => setStageVisible(true),
    onOpenQueue: () => setQueueVisible(true),
    onOpenSleep: () => setSleepVisible(true),
    onOpenSource: () => openTrackMenu(currentTrack),
  };

  return (
    <View
      style={[styles.root, { backgroundColor: colors.background }]}
      {...panResponder.panHandlers}
    >
      <Animated.View
        style={[
          styles.root,
          {
            opacity: entrance,
            transform: [
              {
                translateY: entrance.interpolate({
                  inputRange: [0, 1],
                  outputRange: [32, 0],
                }),
              },
            ],
          },
        ]}
      >
        {isLandscape ? (
          <PlayerLandscape {...layoutProps} />
        ) : (
          <PlayerPortrait {...layoutProps} />
        )}
      </Animated.View>

      {stageVisible ? (
        <LyricsStage
          track={currentTrack}
          lines={lines}
          activeIndex={activeLineIndex}
          loading={lyricsLoading}
          playing={status === 'playing' || status === 'buffering'}
          position={position}
          duration={duration}
          onTogglePlay={handleTogglePlay}
          onClose={() => setStageVisible(false)}
          onSeek={handleSeek}
        />
      ) : null}

      <BottomSheet
        visible={queueVisible}
        title={`播放队列 · ${queue.length}`}
        onClose={() => setQueueVisible(false)}
        scrollable={false}
      >
        <FlatList
          data={queue}
          keyExtractor={(item, index) => `${item.id}-${index}`}
          showsVerticalScrollIndicator={false}
          extraData={currentIndex}
          initialNumToRender={12}
          renderItem={({ item: track, index }) => (
            <View
              style={[
                styles.queueRow,
                index === currentIndex
                  ? { backgroundColor: colors.accentSoft }
                  : null,
              ]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`播放 ${track.title}`}
                onPress={() => {
                  setQueueVisible(false);
                  void jumpTo(index);
                }}
                style={({ pressed }) => [
                  styles.queueMain,
                  { opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <Cover
                  uri={track.artworkUri}
                  title={track.title}
                  size={44}
                  borderRadius={radius[12]}
                />
                <View style={styles.queueInfo}>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.queueTitle,
                      {
                        color:
                          index === currentIndex ? colors.accent : colors.text,
                        fontWeight: index === currentIndex ? '700' : '600',
                      },
                    ]}
                  >
                    {track.title}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.queueArtist, { color: colors.textMuted }]}
                  >
                    {track.artist}
                  </Text>
                </View>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`从队列移除 ${track.title}`}
                hitSlop={8}
                onPress={() => {
                  void removeFromQueue(index);
                }}
                style={styles.queueRemove}
              >
                <Icon name="close" size={16} color={colors.textMuted} />
              </Pressable>
            </View>
          )}
        />
      </BottomSheet>

      <BottomSheet
        visible={sleepVisible}
        title="睡眠定时"
        onClose={() => setSleepVisible(false)}
      >
        {sleepTimer ? (
          <Text style={[styles.sleepStatus, { color: colors.textMuted }]}>
            距离暂停还有 {formatTime(sleepRemainingMs)}
          </Text>
        ) : null}
        {SLEEP_OPTIONS.map(minutes => (
          <Pressable
            key={minutes}
            accessibilityRole="button"
            accessibilityLabel={`${minutes} 分钟睡眠定时`}
            onPress={() => {
              startSleepTimer(minutes);
              setSleepVisible(false);
            }}
            style={({ pressed }) => [
              styles.sleepRow,
              {
                borderTopColor: colors.border,
                opacity: pressed ? 0.6 : 1,
              },
            ]}
          >
            <Icon name="timer" size={18} color={colors.accent} />
            <Text style={[styles.sleepLabel, { color: colors.text }]}>
              {minutes} 分钟后暂停
            </Text>
          </Pressable>
        ))}
        {sleepTimer ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="关闭睡眠定时"
            onPress={() => {
              cancelSleepTimer();
              setSleepVisible(false);
            }}
            style={({ pressed }) => [
              styles.sleepRow,
              {
                borderTopColor: colors.border,
                opacity: pressed ? 0.6 : 1,
              },
            ]}
          >
            <Icon name="close" size={16} color={colors.danger} />
            <Text style={[styles.sleepLabel, { color: colors.danger }]}>
              关闭定时
            </Text>
          </Pressable>
        ) : null}
        <Text style={[styles.sleepNote, { color: colors.textMuted }]}>
          最后 30 秒会渐弱音量后暂停播放；定时仅在本机生效，不常驻后台。
        </Text>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: space[8],
    paddingHorizontal: space[8],
    marginHorizontal: -space[8],
    borderRadius: radius[18],
    minHeight: 60,
  },
  queueMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  queueInfo: {
    flex: 1,
    marginLeft: space[12],
  },
  queueTitle: {
    fontSize: 14,
    fontWeight: '500',
  },
  queueArtist: {
    marginTop: 2,
    fontSize: 12,
  },
  queueRemove: {
    width: 40,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  queueRemoveText: {
    fontSize: 20,
    lineHeight: 22,
  },
  sleepStatus: {
    fontSize: 12,
    marginBottom: space[8],
  },
  sleepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[12],
    paddingVertical: space[16],
    borderTopWidth: StyleSheet.hairlineWidth,
    minHeight: 52,
  },
  sleepLabel: {
    fontSize: 15,
    fontWeight: '500',
  },
  sleepNote: {
    marginTop: space[12],
    fontSize: 12,
    lineHeight: 18,
  },
});
