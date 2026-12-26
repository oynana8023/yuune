import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  BackHandler,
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
import { usePlugins } from '../../core/plugins/PluginProvider';
import { useSettings } from '../../core/settings/SettingsProvider';
import type { PlayerLayout } from '../../core/types';
import { BottomSheet } from '../../design/components/BottomSheet';
import { Cover } from '../../design/components/Cover';
import { EmptyState } from '../../design/components/EmptyState';
import { Icon } from '../../design/components/Icon';
import { PageHeader } from '../../design/components/PageHeader';
import { PromptModal } from '../../design/components/PromptModal';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { useNavigation } from '../navigation/NavigationProvider';
import { startSearch } from '../search/searchSession';
import { useTrackMenu } from '../track/TrackMenuProvider';
import { PlayerLandscape } from './PlayerLandscape';
import { PlayerPortrait } from './PlayerPortrait';
import type { PlayerLayoutProps } from './playerTypes';
import { useCurrentLyrics } from './useCurrentLyrics';

const SLEEP_OPTIONS = [10, 15, 30, 60];

export function PlayerScreen() {
  const { colors, reducedMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;
  const navigation = useNavigation();
  const { settings, updateSettings } = useSettings();
  const { plugins } = usePlugins();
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
    showNotice,
  } = usePlayer();
  const { position, duration } = usePlayerProgress();
  const {
    lines,
    loading: lyricsLoading,
    searching: lyricsSearching,
    binding: lyricBinding,
    searchLyrics,
  } = useCurrentLyrics();

  const handleOpenLyricPicker = useCallback(() => {
    setMoreVisible(false);
    navigation.push({ name: 'lyricPicker' });
  }, [navigation]);

  const [layout, setLayout] = useState<PlayerLayout>(
    settings.appearance.defaultLayout,
  );
  const [stageVisible, setStageVisible] = useState(false);
  const [queueVisible, setQueueVisible] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sleepVisible, setSleepVisible] = useState(false);
  const [customSleepVisible, setCustomSleepVisible] = useState(false);
  const [customSleepError, setCustomSleepError] = useState<string | null>(null);
  const [moreVisible, setMoreVisible] = useState(false);
  // 显示调节统一收进 SettingsProvider 持久化：退出播放页不再丢失，
  // 也与「恢复默认」共用一份数据源，散落的 useState 全部收敛。
  const {
    lyricColor,
    lyricScale,
    titleScale,
    ambientBlur,
    lyricDelayMs,
  } = settings.playerDisplay;
  const patchDisplay = (
    patch: Partial<typeof settings.playerDisplay>,
  ) => {
    updateSettings(prev => ({
      ...prev,
      playerDisplay: { ...prev.playerDisplay, ...patch },
    }));
  };
  const resetDisplay = () => {
    updateSettings(prev => ({
      ...prev,
      playerDisplay: {
        lyricColor: null,
        lyricScale: 1,
        titleScale: 1,
        ambientBlur: 14,
        lyricDelayMs: 0,
      },
    }));
    showNotice('已恢复默认显示设置');
  };

  const entrance = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;

  useEffect(() => {
    setLayout(settings.appearance.defaultLayout);
  }, [settings.appearance.defaultLayout]);

  // 退出横屏或切换布局时收起抽屉，避免抽屉状态残留到下一次进入
  useEffect(() => {
    setDrawerOpen(false);
  }, [isLandscape, settings.appearance.landscapeLayout]);

  const landscapeLayout = settings.appearance.landscapeLayout;
  const landscapeTitleOnCover = settings.appearance.landscapeTitleOnCover;

  // 横屏沉浸布局本身就是歌词聚焦态，不再叠加手势聚焦，避免关闭键语义错乱
  useEffect(() => {
    if (isLandscape && landscapeLayout === 'immersive') {
      setStageVisible(false);
    }
  }, [isLandscape, landscapeLayout]);

  // 抽屉展开时，系统返回键先收起抽屉，而不是直接退出播放页
  useEffect(() => {
    if (!drawerOpen) {
      return;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setDrawerOpen(false);
      return true;
    });
    return () => sub.remove();
  }, [drawerOpen]);

  // 当前曲目来源：本地 / 对应插件名 + 版本
  const sourceLabel = useMemo(() => {
    if (!currentTrack || currentTrack.source === 'local') {
      return '本地音乐';
    }
    const plugin = plugins.find(
      item => item.manifest.id === currentTrack.pluginId,
    );
    if (plugin) {
      return `${plugin.manifest.name} ${plugin.manifest.version}`;
    }
    return '在线音源';
  }, [currentTrack, plugins]);

  const handleSearchArtist = useCallback(
    (artist: string) => {
      const trimmed = artist.trim();
      if (!trimmed) {
        return;
      }
      startSearch(trimmed);
      setDrawerOpen(false);
      navigation.push({ name: 'search' });
    },
    [navigation],
  );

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
          if (queueVisible || sleepVisible || moreVisible || drawerOpen) {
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
              if (stageVisible) {
                setStageVisible(false);
              } else {
                close();
              }
            } else if (
              !stageVisible &&
              !(isLandscape && landscapeLayout === 'immersive')
            ) {
              setStageVisible(true);
            }
          }
        },
      }),
    [
      queueVisible,
      sleepVisible,
      moreVisible,
      drawerOpen,
      stageVisible,
      isLandscape,
      landscapeLayout,
      handleNext,
      handlePrevious,
      close,
    ],
  );

  const activeLineIndex = useMemo(
    () => findActiveLineIndex(lines, Math.max(0, position - lyricDelayMs)),
    [lines, lyricDelayMs, position],
  );

  const handleSearchLyrics = useCallback(() => {
    void (async () => {
      const found = await searchLyrics();
      showNotice(found ? '已匹配歌词' : '未找到歌词');
      if (found) {
        setMoreVisible(false);
      }
    })();
  }, [searchLyrics, showNotice]);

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
            actionLabel="返回"
            onAction={close}
          />
        </View>
      </View>
    );
  }

  const layoutProps: PlayerLayoutProps = {
    track: currentTrack,
    status,
    position,
    duration,
    repeat,
    shuffle,
    isFavorite: isFavorite(currentTrack.id),
    layout,
    lyricsFocus: stageVisible,
    landscapeLayout,
    landscapeTitleOnCover,
    queue,
    currentIndex,
    sourceLabel,
    drawerOpen,
    lines,
    activeLineIndex,
    lyricsLoading,
    lyricsSearching,
    lyricColor,
    lyricScale,
    titleScale,
    ambientBlur,
    lyricDelayMs,
    sleepTimer,
    sleepRemainingMs,
    insetTop: insets.top,
    insetBottom: insets.bottom,
    insetLeft: insets.left,
    insetRight: insets.right,
    onClose: close,
    onExitLyricsFocus: () => setStageVisible(false),
    onTogglePlay: handleTogglePlay,
    onNext: handleNext,
    onPrevious: handlePrevious,
    onSeek: handleSeek,
    onToggleFavorite: () => toggleFavorite(currentTrack),
    onCycleLayout: () => setLayout(prev => nextLayout(prev)),
    onOpenMore: () => setMoreVisible(true),
    onSearchLyrics: handleSearchLyrics,
    onJumpTo: index => {
      setDrawerOpen(false);
      void jumpTo(index);
    },
    onOpenQueue: () => {
      setDrawerOpen(false);
      setQueueVisible(true);
    },
    onToggleDrawer: () => setDrawerOpen(prev => !prev),
    onCloseDrawer: () => setDrawerOpen(false),
    onSearchArtist: handleSearchArtist,
  };

  const lyricPalette: { label: string; value: string | null }[] = [
    { label: '自动', value: null },
    { label: '白色', value: '#FFFFFF' },
    { label: '樱粉', value: '#FF9BB8' },
    { label: '青蓝', value: '#5CE1E6' },
    { label: '暖金', value: '#F7C873' },
    { label: '雾蓝', value: '#8AB4FF' },
  ];

  const adjustLyricScale = (delta: number) => {
    patchDisplay({
      lyricScale: Math.min(
        1.5,
        Math.max(0.8, Math.round((lyricScale + delta) * 10) / 10),
      ),
    });
  };

  const adjustTitleScale = (delta: number) => {
    patchDisplay({
      titleScale: Math.min(
        1.4,
        Math.max(0.8, Math.round((titleScale + delta) * 10) / 10),
      ),
    });
  };

  // 背景模糊半径调节（0~48，步长 4）
  const adjustAmbientBlur = (delta: number) => {
    patchDisplay({
      ambientBlur: Math.min(48, Math.max(0, ambientBlur + delta)),
    });
  };

  const delayLabel =
    lyricDelayMs === 0
      ? '0.0s'
      : `${lyricDelayMs > 0 ? '+' : '-'}${(
          Math.abs(lyricDelayMs) / 1000
        ).toFixed(1)}s`;

  const repeatLabel =
    repeat === 'off' ? '顺序播放' : repeat === 'all' ? '列表循环' : '单曲循环';

  const songActions: {
    key: string;
    label: string;
    icon: Parameters<typeof Icon>[0]['name'];
    active?: boolean;
    onPress: () => void;
  }[] = [
    {
      key: 'playlist',
      label: '加入歌单',
      icon: 'plus',
      onPress: () => {
        setMoreVisible(false);
        openTrackMenu(currentTrack, { submenu: 'playlist' });
      },
    },
    {
      key: 'queue',
      label: '播放队列',
      icon: 'queue',
      onPress: () => {
        setMoreVisible(false);
        setQueueVisible(true);
      },
    },
    {
      key: 'shuffle',
      label: shuffle ? '随机播放中' : '随机播放',
      icon: 'shuffle',
      active: shuffle,
      onPress: () => {
        toggleShuffle();
      },
    },
    {
      key: 'repeat',
      label: repeatLabel,
      icon: repeat === 'one' ? 'repeatOne' : 'repeat',
      active: repeat !== 'off',
      onPress: () => {
        cycleRepeat();
      },
    },
    {
      key: 'sleep',
      label: '定时关闭',
      icon: 'timer',
      active: Boolean(sleepTimer),
      onPress: () => {
        setMoreVisible(false);
        setSleepVisible(true);
      },
    },
    {
      key: 'source',
      label: '换源',
      icon: 'swap',
      onPress: () => {
        setMoreVisible(false);
        openTrackMenu(currentTrack, { submenu: 'source' });
      },
    },
  ];

  const jumpLyric = (delta: number) => {
    if (lines.length === 0) {
      return;
    }
    const baseIndex = Math.max(0, activeLineIndex);
    const targetIndex = Math.min(
      lines.length - 1,
      Math.max(0, baseIndex + delta),
    );
    setMoreVisible(false);
    handleSeek(lines[targetIndex].time);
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
            距离关闭还有 {formatTime(sleepRemainingMs)}
          </Text>
        ) : null}
        {SLEEP_OPTIONS.map(minutes => {
          const active = Boolean(
            sleepTimer && sleepTimer.minutes === minutes,
          );
          return (
            <Pressable
              key={minutes}
              accessibilityRole="button"
              accessibilityLabel={`${minutes} 分钟睡眠定时`}
              accessibilityState={{ selected: active }}
              onPress={() => {
                startSleepTimer(minutes);
                setSleepVisible(false);
              }}
              style={({ pressed }) => [
                styles.sleepRow,
                {
                  borderTopColor: colors.border,
                  backgroundColor: active ? colors.accentSoft : 'transparent',
                  opacity: pressed ? 0.6 : 1,
                },
              ]}
            >
              <Icon name="timer" size={18} color={colors.accent} />
              <Text
                style={[
                  styles.sleepLabel,
                  { color: active ? colors.accent : colors.text },
                ]}
              >
                {minutes} 分钟后停止播放
              </Text>
              {active ? (
                <Icon name="check" size={18} color={colors.accent} />
              ) : null}
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="自定义睡眠定时分钟数"
          onPress={() => {
            setSleepVisible(false);
            setCustomSleepError(null);
            // 等底部弹层收起再打开输入框，避免两个 Modal 叠在同一帧
            setTimeout(() => setCustomSleepVisible(true), 260);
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
            自定义分钟数…
          </Text>
        </Pressable>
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
      </BottomSheet>

      <PromptModal
        visible={customSleepVisible}
        title="自定义睡眠定时"
        placeholder="输入分钟数，例如 25"
        hint={customSleepError ?? '可输入 1–600 分钟'}
        confirmLabel="开始"
        keyboardType="number-pad"
        onCancel={() => setCustomSleepVisible(false)}
        onConfirm={value => {
          const minutes = parseInt(value.replace(/[^0-9]/g, ''), 10);
          if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 600) {
            setCustomSleepError('请输入 1–600 之间的整数');
            return false;
          }
          setCustomSleepError(null);
          startSleepTimer(minutes);
          return true;
        }}
      />

      <BottomSheet
        visible={moreVisible}
        title="功能"
        onClose={() => setMoreVisible(false)}
      >
        <View style={styles.moreSection}>
          <Text style={[styles.moreSectionTitle, { color: colors.textMuted }]}>
            歌曲
          </Text>
          <View style={styles.songGrid}>
            {songActions.map(action => (
              <Pressable
                key={action.key}
                accessibilityRole="button"
                accessibilityLabel={action.label}
                onPress={action.onPress}
                style={({ pressed }) => [
                  styles.songAction,
                  {
                    backgroundColor: colors.surfaceAlt,
                    borderColor: action.active ? colors.accent : colors.border,
                    opacity: pressed ? 0.65 : 1,
                  },
                ]}
              >
                <Icon
                  name={action.icon}
                  size={18}
                  color={action.active ? colors.accent : colors.text}
                  filled={action.icon === 'heart' && action.active}
                />
                <Text
                  style={[
                    styles.songActionLabel,
                    {
                      color: action.active ? colors.accent : colors.text,
                    },
                  ]}
                >
                  {action.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
        <View style={styles.moreSection}>
          <Text style={[styles.moreSectionTitle, { color: colors.textMuted }]}>
            歌词
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="搜索歌词"
            disabled={lyricsSearching}
            onPress={handleSearchLyrics}
            style={({ pressed }) => [
              styles.moreSearchRow,
              {
                backgroundColor: colors.surfaceAlt,
                borderColor: colors.border,
                opacity: pressed || lyricsSearching ? 0.65 : 1,
              },
            ]}
          >
            <Icon name="search" size={17} color={colors.accent} />
            <Text style={[styles.moreSearchText, { color: colors.text }]}>
              {lyricsSearching ? '正在按音源顺序搜索歌词…' : '搜索歌词'}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="更换歌词版本"
            onPress={handleOpenLyricPicker}
            style={({ pressed }) => [
              styles.moreSearchRow,
              {
                backgroundColor: colors.surfaceAlt,
                borderColor: colors.border,
                opacity: pressed ? 0.65 : 1,
              },
            ]}
          >
            <Icon name="lyrics" size={17} color={colors.accent} />
            <Text style={[styles.moreSearchText, { color: colors.text }]}>
              {lyricBinding
                ? `歌词版本：${lyricBinding.title} · ${lyricBinding.artist}（点此更换）`
                : '更换歌词版本（关联指定版本）'}
            </Text>
          </Pressable>

          <View style={styles.moreRow}>
            <Text style={[styles.moreLabel, { color: colors.textMuted }]}>
              颜色
            </Text>
            <View style={styles.swatchRow}>
              {lyricPalette.map(item => {
                const selected = lyricColor === item.value;
                return (
                  <Pressable
                    key={item.label}
                    accessibilityRole="button"
                    accessibilityLabel={`歌词颜色 ${item.label}`}
                    onPress={() => patchDisplay({ lyricColor: item.value })}
                    style={[
                      styles.swatchOuter,
                      {
                        borderColor: selected ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.swatchInner,
                        {
                          backgroundColor: item.value ?? colors.textMuted,
                        },
                      ]}
                    />
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.moreRow}>
            <Text style={[styles.moreLabel, { color: colors.textMuted }]}>
              大小
            </Text>
            <View style={styles.stepper}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="减小歌词字号"
                onPress={() => adjustLyricScale(-0.1)}
                style={[
                  styles.stepButton,
                  { backgroundColor: colors.surfaceAlt },
                ]}
              >
                <Text style={[styles.stepButtonText, { color: colors.text }]}>
                  A-
                </Text>
              </Pressable>
              <Text style={[styles.stepValue, { color: colors.text }]}>
                {Math.round(lyricScale * 100)}%
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="增大歌词字号"
                onPress={() => adjustLyricScale(0.1)}
                style={[
                  styles.stepButton,
                  { backgroundColor: colors.surfaceAlt },
                ]}
              >
                <Text style={[styles.stepButtonText, { color: colors.text }]}>
                  A+
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.moreRow}>
            <Text style={[styles.moreLabel, { color: colors.textMuted }]}>
              延迟
            </Text>
            <View style={styles.stepper}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="歌词提前半秒"
                onPress={() =>
                  patchDisplay({ lyricDelayMs: Math.max(-5000, lyricDelayMs - 500) })
                }
                style={[
                  styles.stepButton,
                  { backgroundColor: colors.surfaceAlt },
                ]}
              >
                <Text style={[styles.stepButtonText, { color: colors.text }]}>
                  提前
                </Text>
              </Pressable>
              <Text style={[styles.stepValue, { color: colors.text }]}>
                {delayLabel}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="歌词延后半秒"
                onPress={() =>
                  patchDisplay({ lyricDelayMs: Math.min(5000, lyricDelayMs + 500) })
                }
                style={[
                  styles.stepButton,
                  { backgroundColor: colors.surfaceAlt },
                ]}
              >
                <Text style={[styles.stepButtonText, { color: colors.text }]}>
                  延后
                </Text>
              </Pressable>
            </View>
            {lyricDelayMs !== 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="重置歌词延迟"
                onPress={() => patchDisplay({ lyricDelayMs: 0 })}
                style={styles.delayReset}
              >
                <Text style={[styles.delayResetText, { color: colors.accent }]}>
                  归零
                </Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.moreRow}>
            <Text style={[styles.moreLabel, { color: colors.textMuted }]}>
              跳转
            </Text>
            <View style={styles.stepper}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="上一句歌词"
                disabled={lines.length === 0}
                onPress={() => jumpLyric(-1)}
                style={[
                  styles.stepButton,
                  {
                    backgroundColor: colors.surfaceAlt,
                    opacity: lines.length === 0 ? 0.4 : 1,
                  },
                ]}
              >
                <Text style={[styles.stepButtonText, { color: colors.text }]}>
                  上一句
                </Text>
              </Pressable>
              <Text style={[styles.stepValue, { color: colors.text }]}>
                {lines.length > 0
                  ? `${Math.max(1, activeLineIndex + 1)}/${lines.length}`
                  : '--'}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="下一句歌词"
                disabled={lines.length === 0}
                onPress={() => jumpLyric(1)}
                style={[
                  styles.stepButton,
                  {
                    backgroundColor: colors.surfaceAlt,
                    opacity: lines.length === 0 ? 0.4 : 1,
                  },
                ]}
              >
                <Text style={[styles.stepButtonText, { color: colors.text }]}>
                  下一句
                </Text>
              </Pressable>
            </View>
          </View>
        </View>

        <View style={[styles.moreSection, { borderTopColor: colors.border }]}>
          <Text style={[styles.moreSectionTitle, { color: colors.textMuted }]}>
            显示
          </Text>
          {/* 歌名大小可调 */}
          <View style={styles.moreRow}>
            <Text style={[styles.moreLabel, { color: colors.textMuted }]}>
              歌名
            </Text>
            <View style={styles.stepper}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="减小歌名字号"
                onPress={() => adjustTitleScale(-0.1)}
                style={[
                  styles.stepButton,
                  { backgroundColor: colors.surfaceAlt },
                ]}
              >
                <Text style={[styles.stepButtonText, { color: colors.text }]}>
                  A-
                </Text>
              </Pressable>
              <Text style={[styles.stepValue, { color: colors.text }]}>
                {Math.round(titleScale * 100)}%
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="增大歌名字号"
                onPress={() => adjustTitleScale(0.1)}
                style={[
                  styles.stepButton,
                  { backgroundColor: colors.surfaceAlt },
                ]}
              >
                <Text style={[styles.stepButtonText, { color: colors.text }]}>
                  A+
                </Text>
              </Pressable>
            </View>
          </View>

          {/* 封面背景模糊半径可调 */}
          <View style={styles.moreRow}>
            <Text style={[styles.moreLabel, { color: colors.textMuted }]}>
              背景朦胧
            </Text>
            <View style={styles.stepper}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="减弱背景朦胧"
                onPress={() => adjustAmbientBlur(-4)}
                style={[
                  styles.stepButton,
                  { backgroundColor: colors.surfaceAlt },
                ]}
              >
                <Text style={[styles.stepButtonText, { color: colors.text }]}>
                  −
                </Text>
              </Pressable>
              <Text style={[styles.stepValue, { color: colors.text }]}>
                {ambientBlur === 0 ? '清晰' : `${ambientBlur}`}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="增强背景朦胧"
                onPress={() => adjustAmbientBlur(4)}
                style={[
                  styles.stepButton,
                  { backgroundColor: colors.surfaceAlt },
                ]}
              >
                <Text style={[styles.stepButtonText, { color: colors.text }]}>
                  ＋
                </Text>
              </Pressable>
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="恢复默认显示设置"
            onPress={resetDisplay}
            style={({ pressed }) => [
              styles.resetDisplayRow,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Icon name="refresh" size={15} color={colors.accent} />
            <Text style={[styles.resetDisplayText, { color: colors.accent }]}>
              恢复默认显示设置
            </Text>
          </Pressable>
        </View>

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
  resetDisplayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[6],
    paddingVertical: space[10],
    marginTop: space[4],
  },
  resetDisplayText: {
    fontSize: 12,
    fontWeight: '600',
  },
  moreSection: {
    paddingVertical: space[4],
  },
  moreSectionTitle: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.6,
    marginBottom: space[10],
  },
  moreSearchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[10],
    paddingHorizontal: space[14],
    height: 44,
    borderRadius: radius[16],
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: space[12],
  },
  moreSearchText: {
    fontSize: 14,
    fontWeight: '600',
  },
  moreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 46,
  },
  moreLabel: {
    width: 46,
    fontSize: 13,
  },
  swatchRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[8],
  },
  swatchOuter: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchInner: {
    width: 20,
    height: 20,
    borderRadius: 10,
  },
  stepper: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[10],
  },
  stepButton: {
    minWidth: 46,
    height: 32,
    paddingHorizontal: space[8],
    borderRadius: radius[16],
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepButtonText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  stepValue: {
    minWidth: 52,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  delayReset: {
    paddingHorizontal: space[8],
    paddingVertical: space[6],
  },
  delayResetText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  songGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space[10],
  },
  songAction: {
    flexGrow: 1,
    flexBasis: '30%',
    height: 48,
    borderRadius: radius[16],
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[8],
    paddingHorizontal: space[8],
  },
  songActionLabel: {
    fontSize: 13.5,
    fontWeight: '600',
  },
});
