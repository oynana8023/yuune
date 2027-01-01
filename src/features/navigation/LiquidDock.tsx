import React, { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
  type DimensionValue,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePlayer, usePlayerProgress } from '../../core/player/PlayerProvider';
import { withAlpha } from '../../design/color';
import { Cover } from '../../design/components/Cover';
import { EqualizerBars } from '../../design/components/EqualizerBars';
import { haptic } from '../../design/haptics';
import { Icon } from '../../design/components/Icon';
import { TransportIcon } from '../../design/components/TransportIcon';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { useNavigation } from './NavigationProvider';

/**
 * 悬浮底栏（透明无底色）
 * - 未播放：发现 / 我的 各占一半，中间留缝
 * - 播放后：当前页位置变成迷你播放条(约 71%)，另一页缩成小标签(约 25%)作为切换入口
 * - 小标签显示的是「另一页」：在发现页显示「我的」，在我的页显示「发现」
 * - 点小标签：直接切到它显示的那一页（流沙换位）
 * 整条底栏与内部按钮均不铺底色，直接透出背景画面，仅靠文字投影保证可读性。
 */
const DOCK_HEIGHT = 76;

type Pct = Animated.Value;

function usePct(initial: number): Pct {
  return useRef(new Animated.Value(initial)).current;
}

function pctStyle(value: Pct, kind: 'left' | 'width' | 'opacity') {
  if (kind === 'opacity') {
    return { opacity: value };
  }
  return {
    [kind]: value.interpolate({
      inputRange: [0, 100],
      outputRange: ['0%', '100%'],
    }),
  } as Record<string, Animated.AnimatedInterpolation<string>>;
}

export function LiquidDock() {
  const { colors, mode, reducedMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { currentTrack, status, togglePlay, next } = usePlayer();
  const { position, duration } = usePlayerProgress();

  const hasTrack = Boolean(currentTrack);
  const playing = status === 'playing' || status === 'buffering';
  const activeTab = navigation.tab === 'me' ? 'me' : 'music';

  // 三个块的布局百分比
  const discoverLeft = usePct(0);
  const discoverWidth = usePct(50);
  const discoverOpacity = usePct(1);
  const mineLeft = usePct(50);
  const mineWidth = usePct(50);
  const mineOpacity = usePct(1);
  const miniLeft = usePct(50);
  const miniWidth = usePct(0);
  const miniOpacity = usePct(0);

  useEffect(() => {
    let target: {
      d: [number, number, number];
      m: [number, number, number];
      p: [number, number, number];
    };
    if (!hasTrack) {
      // 未播放：发现 / 我的 各占一半，中间留 4% 缝隙
      target = {
        d: [0, 48, 1],
        m: [52, 48, 1],
        p: [52, 0, 0],
      };
    } else if (activeTab === 'music') {
      // 当前在发现页：播放条占左侧当前页位置(71%)，右侧显示「我的」小标签(25%)作为切换入口，中间 4% 缝
      target = {
        d: [0, 0, 0],
        m: [75, 25, 1],
        p: [0, 71, 1],
      };
    } else {
      // 当前在我的页：左侧显示「发现」小标签(25%)作为切换入口，播放条占右侧当前页位置(71%)，中间 4% 缝
      target = {
        d: [0, 25, 1],
        m: [0, 0, 0],
        p: [29, 71, 1],
      };
    }
    const dur = reducedMotion ? 1 : 680;
    const ease = reducedMotion ? Easing.linear : Easing.out(Easing.back(1.15));
    const anim = (value: Pct, to: number) =>
      Animated.timing(value, {
        toValue: to,
        duration: dur,
        easing: ease,
        useNativeDriver: false,
      });
    Animated.parallel([
      anim(discoverLeft, target.d[0]),
      anim(discoverWidth, target.d[1]),
      anim(discoverOpacity, target.d[2]),
      anim(mineLeft, target.m[0]),
      anim(mineWidth, target.m[1]),
      anim(mineOpacity, target.m[2]),
      anim(miniLeft, target.p[0]),
      anim(miniWidth, target.p[1]),
      anim(miniOpacity, target.p[2]),
    ]).start();
  }, [
    hasTrack,
    activeTab,
    reducedMotion,
    discoverLeft,
    discoverWidth,
    discoverOpacity,
    mineLeft,
    mineWidth,
    mineOpacity,
    miniLeft,
    miniWidth,
    miniOpacity,
  ]);

  const progress = useMemo(() => {
    if (!currentTrack || duration <= 0) return 0;
    return Math.min(1, Math.max(0, position / duration));
  }, [currentTrack, duration, position]);

  // 文字投影：底栏完全透明，靠与明暗相反方向的柔光投影在复杂背景上保持清晰
  const textShadow = {
    textShadowColor: withAlpha(
      mode === 'dark' ? '#000000' : '#FFFFFF',
      mode === 'dark' ? 0.65 : 0.85,
    ),
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  };

  // 小标签显示的是「另一页」，点它就切到那一页（未播放时两标签都在，逻辑一致）
  const onDiscoverPress = () => {
    haptic('tick');
    navigation.setTab('music');
  };
  const onMinePress = () => {
    haptic('tick');
    navigation.setTab('me');
  };

  const discoverTint =
    hasTrack || activeTab === 'music' ? colors.text : colors.textMuted;
  const mineTint =
    hasTrack || activeTab === 'me' ? colors.text : colors.textMuted;

  return (
    <View
      style={[
        styles.wrap,
        { paddingBottom: insets.bottom > 0 ? insets.bottom : space[12] },
      ]}
    >
      <View style={styles.dock}>
        {/* 发现标签 */}
        <Animated.View
          style={[
            styles.block,
            pctStyle(discoverLeft, 'left'),
            pctStyle(discoverWidth, 'width'),
            pctStyle(discoverOpacity, 'opacity'),
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="发现"
            onPress={onDiscoverPress}
            style={styles.tabPress}
          >
            <Icon name="music" size={22} color={discoverTint} />
            <Text
              numberOfLines={1}
              style={[styles.tabLabel, textShadow, { color: discoverTint }]}
            >
              发现
            </Text>
          </Pressable>
        </Animated.View>

        {/* 我的标签 */}
        <Animated.View
          style={[
            styles.block,
            pctStyle(mineLeft, 'left'),
            pctStyle(mineWidth, 'width'),
            pctStyle(mineOpacity, 'opacity'),
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="我的"
            onPress={onMinePress}
            style={styles.tabPress}
          >
            <Icon name="user" size={22} color={mineTint} />
            <Text
              numberOfLines={1}
              style={[styles.tabLabel, textShadow, { color: mineTint }]}
            >
              我的
            </Text>
          </Pressable>
        </Animated.View>

        {/* 迷你播放条（完全透明悬浮，随内容流沙换位） */}
        <Animated.View
          style={[
            styles.block,
            styles.mini,
            pctStyle(miniLeft, 'left'),
            pctStyle(miniWidth, 'width'),
            pctStyle(miniOpacity, 'opacity'),
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`正在播放 ${currentTrack?.title ?? ''}`}
            onPress={() => navigation.push({ name: 'player' })}
            style={styles.miniOpen}
          >
            <Cover
              uri={currentTrack?.artworkUri}
              title={currentTrack?.title ?? '予'}
              size={48}
              borderRadius={radius[14]}
            />
            <View style={styles.miniInfo}>
              <View style={styles.miniTitleRow}>
                <Text
                  numberOfLines={1}
                  style={[styles.miniTitle, textShadow, { color: colors.text }]}
                >
                  {currentTrack?.title ?? ''}
                </Text>
                {playing ? (
                  <EqualizerBars
                    playing
                    size={12}
                    barCount={4}
                    color={colors.accent}
                  />
                ) : null}
              </View>
              <Text
                numberOfLines={1}
                style={[styles.miniArtist, textShadow, { color: colors.textMuted }]}
              >
                {currentTrack?.artist ?? ''}
              </Text>
            </View>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={playing ? '暂停' : '播放'}
            hitSlop={8}
            onPress={() => {
              haptic('medium');
              void togglePlay();
            }}
            style={styles.miniBtn}
          >
            <TransportIcon
              name={playing ? 'pause' : 'play'}
              size={18}
              color={colors.text}
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="下一首"
            hitSlop={8}
            onPress={() => {
              haptic('tick');
              void next();
            }}
            style={styles.miniBtn}
          >
            <TransportIcon name="next" size={18} color={colors.text} />
          </Pressable>
          <View
            style={[
              styles.miniProgress,
              { backgroundColor: withAlpha(colors.text, 0.2) },
            ]}
          >
            <View
              style={[
                styles.miniProgressFill,
                {
                  backgroundColor: colors.accent,
                  width: `${progress * 100}%` as DimensionValue,
                },
              ]}
            />
          </View>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    paddingHorizontal: space[16],
  },
  dock: {
    height: DOCK_HEIGHT,
  },
  block: {
    position: 'absolute',
    top: 5,
    height: DOCK_HEIGHT - 10,
    borderRadius: radius[22],
  },
  tabPress: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  tabLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
  },
  mini: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space[10],
  },
  miniOpen: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
  },
  miniInfo: {
    flex: 1,
    marginLeft: space[10],
    minWidth: 0,
  },
  miniTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[6],
  },
  miniTitle: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '700',
  },
  miniArtist: {
    marginTop: 2,
    fontSize: 11.5,
  },
  miniBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
  },
  miniProgress: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 2,
    borderRadius: radius.full,
  },
  miniProgressFill: {
    height: 2,
    borderRadius: radius.full,
  },
});
