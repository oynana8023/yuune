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
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { usePlayer, usePlayerProgress } from '../../core/player/PlayerProvider';
import { useSettings } from '../../core/settings/SettingsProvider';
import { withAlpha } from '../../design/color';
import { cardTint } from '../../design/backdrop/cardTint';
import { dockTint } from '../../design/backdrop/dockTint';
import { ThemeParticles } from '../../design/backdrop/ThemeParticles';
import { Cover } from '../../design/components/Cover';
import { EqualizerBars } from '../../design/components/EqualizerBars';
import { haptic } from '../../design/haptics';
import { Icon } from '../../design/components/Icon';
import { TransportIcon } from '../../design/components/TransportIcon';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { useNavigation } from './NavigationProvider';

/**
 * 液态玻璃底栏（v0.32.1）
 * - 未播放：发现 / 我的 各占一半，中间留缝
 * - 播放后：当前页位置变成迷你播放条(约 70%)，另一页缩成小标签(约 24%)作为切换入口
 * - 小标签显示的是「另一页」：在发现页显示「我的」，在我的页显示「发现」
 * - 点小标签：直接切到它显示的那一页（流沙换位）
 * 两块各自独立圆角玻璃块，中间留 6% 缝隙；玻璃质感：SVG 渐变 + 主色 + 彩球 + 高光边。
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
    const ease = reducedMotion
      ? Easing.linear
      : Easing.out(Easing.back(1.15));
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

  // 底栏主色跟随背景场景主题，替换掉原来写死的青蓝，让底栏融入背景
  const { settings } = useSettings();
  const backdropTheme = settings.appearance.backdropTheme;
  const tint = useMemo(() => dockTint(backdropTheme, mode), [backdropTheme, mode]);
  const cardColors = useMemo(
    () => cardTint(backdropTheme, mode),
    [backdropTheme, mode],
  );

  // 流沙彩球：播放时上下浮动
  const orbA = useRef(new Animated.Value(0)).current;
  const orbB = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!playing || reducedMotion) {
      orbA.setValue(0);
      orbB.setValue(0);
      return;
    }
    const loop = (v: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(v, {
            toValue: 1,
            duration: 900,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(v, {
            toValue: 0,
            duration: 900,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
      );
    const l1 = loop(orbA, 0);
    const l2 = loop(orbB, 320);
    l1.start();
    l2.start();
    return () => {
      l1.stop();
      l2.stop();
    };
  }, [playing, reducedMotion, orbA, orbB]);

  const orbATranslate = orbA.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -10],
  });
  const orbBTranslate = orbB.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 9],
  });

  // 小标签显示的是「另一页」，点它就切到那一页（未播放时两标签都在，逻辑一致）
  const onDiscoverPress = () => {
    haptic('tick');
    navigation.setTab('music');
  };
  const onMinePress = () => {
    haptic('tick');
    navigation.setTab('me');
  };

  // 播放态下显示的小标签是「切换入口」，用主题强调色高亮；未播放时当前页高亮
  const discoverTint =
    hasTrack || activeTab === 'music' ? cardColors.ink : colors.textMuted;
  const mineTint =
    hasTrack || activeTab === 'me' ? cardColors.ink : colors.textMuted;

  const glassId = 'liquid-dock-gradient';

  return (
    <View
      style={[
        styles.wrap,
        { paddingBottom: insets.bottom > 0 ? insets.bottom : space[12] },
      ]}
    >
      <View
        style={[
          styles.dock,
          {
            shadowColor: colors.shadow,
            backgroundColor: cardColors.wash,
          },
        ]}
      >
        {/* 玻璃底纹：纯 HEX stopColor + stopOpacity（安卓 SVG 不解析 rgba() 渐变） */}
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Svg width="100%" height="100%" viewBox="0 0 400 76" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id={glassId} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0%" stopColor={tint.primary} stopOpacity={mode === 'dark' ? 0.24 : 0.2} />
                <Stop offset="55%" stopColor={tint.veil} stopOpacity={mode === 'dark' ? 0.46 : 0.34} />
                <Stop offset="100%" stopColor={tint.secondary} stopOpacity={mode === 'dark' ? 0.2 : 0.16} />
              </LinearGradient>
              <RadialGradient id="glowA" cx="30%" cy="20%" r="70%">
                <Stop offset="0%" stopColor={tint.primary} stopOpacity="0.26" />
                <Stop offset="100%" stopColor={tint.primary} stopOpacity="0" />
              </RadialGradient>
              <RadialGradient id="glowB" cx="80%" cy="90%" r="65%">
                <Stop offset="0%" stopColor={tint.secondary} stopOpacity="0.18" />
                <Stop offset="100%" stopColor={tint.secondary} stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Rect x="0" y="0" width="400" height="76" fill={`url(#${glassId})`} />
            <Rect x="0" y="0" width="400" height="76" fill="url(#glowA)" />
            <Rect x="0" y="0" width="400" height="76" fill="url(#glowB)" />
          </Svg>
          <Animated.View
            style={[
              styles.orb,
              styles.orbA,
              { backgroundColor: withAlpha(tint.primary, 0.24), transform: [{ translateY: orbATranslate }] },
            ]}
          />
          <Animated.View
            style={[
              styles.orb,
              styles.orbB,
              { backgroundColor: withAlpha(tint.secondary, 0.2), transform: [{ translateY: orbBTranslate }] },
            ]}
          />
          {/* 底栏内主题粒子：流星雨划小流星 / 枫叶飘落 / 樱花飘落 */}
          {backdropTheme !== 'none' ? (
            <ThemeParticles
              theme={backdropTheme}
              dark={mode === 'dark'}
              motion={!reducedMotion}
            />
          ) : null}
          {/* 顶部高光 */}
          <View style={[styles.topGloss, { backgroundColor: withAlpha('#FFFFFF', mode === 'dark' ? 0.12 : 0.5) }]} />
        </View>

        {/* 发现标签 */}
        <Animated.View
          style={[
            styles.block,
            pctStyle(discoverLeft, 'left'),
            pctStyle(discoverWidth, 'width'),
            pctStyle(discoverOpacity, 'opacity'),
            {
              backgroundColor: withAlpha(
                mode === 'dark' ? '#2A2622' : '#FFFFFF',
                mode === 'dark' ? 0.68 : 0.72,
              ),
              borderColor: withAlpha('#FFFFFF', mode === 'dark' ? 0.12 : 0.72),
            },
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
              style={[styles.tabLabel, { color: discoverTint }]}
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
            {
              backgroundColor: withAlpha(
                mode === 'dark' ? '#2A2622' : '#FFFFFF',
                mode === 'dark' ? 0.68 : 0.72,
              ),
              borderColor: withAlpha('#FFFFFF', mode === 'dark' ? 0.12 : 0.72),
            },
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
              style={[styles.tabLabel, { color: mineTint }]}
            >
              我的
            </Text>
          </Pressable>
        </Animated.View>

        {/* 迷你播放条（流沙质感，随音调律动） */}
        <Animated.View
          style={[
            styles.block,
            styles.mini,
            pctStyle(miniLeft, 'left'),
            pctStyle(miniWidth, 'width'),
            pctStyle(miniOpacity, 'opacity'),
            {
              backgroundColor: withAlpha(
                mode === 'dark' ? '#2A2622' : '#FFFFFF',
                mode === 'dark' ? 0.74 : 0.78,
              ),
              borderColor: withAlpha('#FFFFFF', mode === 'dark' ? 0.14 : 0.78),
            },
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
                <Text numberOfLines={1} style={[styles.miniTitle, { color: colors.text }]}>
                  {currentTrack?.title ?? ''}
                </Text>
                {playing ? <EqualizerBars playing size={12} barCount={4} color={tint.primary} /> : null}
              </View>
              <Text numberOfLines={1} style={[styles.miniArtist, { color: colors.textMuted }]}>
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
            <TransportIcon name={playing ? 'pause' : 'play'} size={18} color={colors.text} />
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
              { backgroundColor: withAlpha(colors.text, 0.12) },
            ]}
          >
            <View
              style={[
                styles.miniProgressFill,
                { backgroundColor: tint.primary, width: `${progress * 100}%` as DimensionValue },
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
    borderRadius: radius[28],
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 12 },
    elevation: 14,
  },
  block: {
    position: 'absolute',
    top: 5,
    height: DOCK_HEIGHT - 10,
    borderRadius: radius[22],
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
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
  },
  miniProgressFill: {
    height: 2,
    borderRadius: radius.full,
  },
  orb: {
    position: 'absolute',
    borderRadius: radius.full,
  },
  orbA: {
    width: 90,
    height: 90,
    left: -20,
    top: -30,
  },
  orbB: {
    width: 110,
    height: 110,
    right: -30,
    bottom: -50,
  },
  topGloss: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
  },
});
