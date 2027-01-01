import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import {
  useSettings,
  type BackdropTheme,
} from '../../core/settings/SettingsProvider';
import { motionEnabled } from '../motion';
import { useTheme } from '../theme';
import {
  BACKDROP_ART,
  BACKDROP_ART_RATIO,
  BACKDROP_EDGE,
  BACKDROP_LANDSCAPE_ART,
  landscapeArtLayout,
  type ArtTheme,
} from '../backdrop/BackdropArt';
import { BackdropParticles } from '../backdrop/BackdropParticles';
import { dockTint } from '../backdrop/dockTint';
import { SceneLayer } from '../backdrop/SceneLayer';

interface AmbientBackdropProps {
  /** 场景不透明度权重，0~1，默认 1 */
  intensity?: number;
}

interface SceneBlockProps {
  theme: BackdropTheme;
  dark: boolean;
  landscape: boolean;
  aspect: number;
  width: number;
  height: number;
  motion: boolean;
  weight: number;
}

const MIST_TINTS: Record<
  Exclude<BackdropTheme, 'none'>,
  { light: string; dark: string }
> = {
  snow: { light: '#FFFFFF', dark: '#A9C0E0' },
  sakura: { light: '#FFE6EE', dark: '#E08FB0' },
  maple: { light: '#FFEEDC', dark: '#D08A5C' },
  rain: { light: '#E8F2FD', dark: '#7FA6D8' },
  firefly: { light: '#E4F5E8', dark: '#3E6A54' },
  meteor: { light: '#E8ECF9', dark: '#3A4E80' },
};

/**
 * 近地薄雾：贴着屏幕底部的一层渐变雾带。
 * 粒子落到这个区域会淡出，像被地面接住，而不是在屏幕底边凭空消失；
 * 雾层同时以极慢的呼吸上下轻移，抵消静态矢量场景的「贴纸感」。
 */
function SceneMist({
  theme,
  dark,
  height,
  motion,
}: {
  theme: BackdropTheme;
  dark: boolean;
  height: number;
  motion: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const ride = useRef(new Animated.Value(0)).current;
  const active = theme !== 'none';

  useEffect(() => {
    if (!motion || !active) {
      ride.setValue(0.5);
      return;
    }
    ride.setValue(0);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(ride, {
          toValue: 1,
          duration: 9000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(ride, {
          toValue: 0,
          duration: 9000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [ride, motion, active]);

  if (theme === 'none') {
    return null;
  }
  const tint = MIST_TINTS[theme][dark ? 'dark' : 'light'];
  const shift = ride.interpolate({ inputRange: [0, 1], outputRange: [0, -10] });
  const opacity = ride.interpolate({
    inputRange: [0, 1],
    outputRange: [dark ? 0.5 : 0.68, dark ? 0.78 : 0.96],
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.mist,
        {
          height: Math.max(120, height * 0.24),
          opacity,
          transform: [{ translateY: shift }],
        },
      ]}
    >
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={`${uid}mist`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={tint} stopOpacity="0" />
            <Stop offset="0.55" stopColor={tint} stopOpacity="0.08" />
            <Stop offset="1" stopColor={tint} stopOpacity="0.18" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${uid}mist)`} />
      </Svg>
    </Animated.View>
  );
}

/** 一层完整的背景：AI 定制插画（远中近景）+ 近地薄雾 + 代码粒子。 */
function SceneBlock({
  theme,
  dark,
  landscape,
  aspect,
  width,
  height,
  motion,
  weight,
}: SceneBlockProps) {
  const [artFailed, setArtFailed] = useState(false);
  useEffect(() => setArtFailed(false), [theme, dark, landscape]);
  if (theme === 'none') {
    return null;
  }
  const artKey = dark ? 'dark' : 'light';
  // 横版与竖版是两套独立 UI：横屏使用专门重绘的 16:9 横版插画，
  // 按设备档位自适应裁切铺满；竖屏仍按原比例完整展示并贴底。
  const art = landscape
    ? BACKDROP_LANDSCAPE_ART[theme as ArtTheme]?.[artKey]
    : BACKDROP_ART[theme as ArtTheme]?.[artKey];
  const edge = BACKDROP_EDGE[theme as ArtTheme]?.[artKey] ?? '#000000';
  const layout = landscape ? landscapeArtLayout(width, height) : null;
  const artWidth = layout
    ? layout.artWidth
    : Math.min(width, height * BACKDROP_ART_RATIO);
  const artHeight = layout ? layout.artHeight : artWidth / BACKDROP_ART_RATIO;
  return (
    <>
      {art && !artFailed ? (
        <View
          style={[
            StyleSheet.absoluteFill,
            layout ? styles.artFrameLandscape : styles.artFrame,
            { backgroundColor: edge },
          ]}
        >
          <Image
            source={art}
            style={[
              { width: artWidth, height: artHeight },
              layout
                ? {
                    transform: [
                      { translateX: layout.offsetX },
                      { translateY: layout.offsetY },
                    ],
                  }
                : null,
            ]}
            resizeMode="contain"
            onError={() => setArtFailed(true)}
          />
        </View>
      ) : (
        // 图片解码失败时的矢量兜底，保证背景不出现空白
        <SceneLayer
          theme={theme}
          mode={dark ? 'dark' : 'light'}
          landscape={landscape}
          aspect={aspect}
        />
      )}
      <SceneMist theme={theme} dark={dark} height={height} motion={motion} />
      <BackdropParticles
        theme={theme}
        width={width}
        height={height}
        dark={dark}
        motion={motion}
        intensity={weight}
      />
    </>
  );
}

/**
 * 氛围光晕：两个超大径向渐变光斑缓慢呼吸、轻微漂移。
 *
 * 静态矢量场景本身不会动，只有粒子在动时整体仍像一张贴纸；
 * 叠一层极慢的光晕后，画面有了「空气感」，同时把主题色带到画面上，
 * 让背景与卡片、底栏的取色自然连成一体。成本只是两个 SVG 圆。
 */
function AmbientGlow({
  theme,
  dark,
  width,
  height,
  motion,
}: {
  theme: BackdropTheme;
  dark: boolean;
  width: number;
  height: number;
  motion: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const tint = dockTint(theme, dark ? 'dark' : 'light');
  const a = useRef(new Animated.Value(0)).current;
  const b = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!motion) {
      a.setValue(0.5);
      b.setValue(0.5);
      return;
    }
    a.setValue(0);
    b.setValue(0);
    const loopA = Animated.loop(
      Animated.sequence([
        Animated.timing(a, {
          toValue: 1,
          duration: 9000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(a, {
          toValue: 0,
          duration: 9000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    const loopB = Animated.loop(
      Animated.sequence([
        Animated.timing(b, {
          toValue: 1,
          duration: 13000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(b, {
          toValue: 0,
          duration: 13000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loopA.start();
    const timer = setTimeout(() => loopB.start(), 2200);
    return () => {
      clearTimeout(timer);
      loopA.stop();
      loopB.stop();
    };
  }, [a, b, motion]);

  const size = Math.max(width, height) * 1.15;
  // 插画本身已有空气透视，光晕只做极轻的动态补充，不喧宾夺主
  const glowOpacity = dark ? 0.14 : 0.08;
  const topShift = a.interpolate({ inputRange: [0, 1], outputRange: [0, -26] });
  const sideShift = b.interpolate({ inputRange: [0, 1], outputRange: [0, 22] });
  const topOpacity = a.interpolate({
    inputRange: [0, 1],
    outputRange: [glowOpacity * 0.75, glowOpacity],
  });
  const sideOpacity = b.interpolate({
    inputRange: [0, 1],
    outputRange: [glowOpacity * 0.6, glowOpacity * 0.9],
  });

  return (
    <>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.glow,
          {
            width: size,
            height: size,
            top: -size * 0.55,
            left: -size * 0.25,
            opacity: topOpacity,
            transform: [{ translateY: topShift }],
          },
        ]}
      >
        <Svg width={size} height={size}>
          <Defs>
            <RadialGradient id={`${uid}ga`} cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={tint.primary} stopOpacity="0.55" />
              <Stop offset="0.55" stopColor={tint.primary} stopOpacity="0.16" />
              <Stop offset="1" stopColor={tint.primary} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={size / 2}
            fill={`url(#${uid}ga)`}
          />
        </Svg>
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.glow,
          {
            width: size,
            height: size,
            bottom: -size * 0.62,
            right: -size * 0.35,
            opacity: sideOpacity,
            transform: [{ translateX: sideShift }],
          },
        ]}
      >
        <Svg width={size} height={size}>
          <Defs>
            <RadialGradient id={`${uid}gb`} cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={tint.secondary} stopOpacity="0.5" />
              <Stop offset="0.6" stopColor={tint.secondary} stopOpacity="0.14" />
              <Stop offset="1" stopColor={tint.secondary} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={size / 2}
            fill={`url(#${uid}gb)`}
          />
        </Svg>
      </Animated.View>
    </>
  );
}

/**
 * 全局主题背景：远景/中景/近景分层的矢量场景 + 动态粒子 + 氛围光晕。
 * 主题在「设置 → 外观 → 背景主题」里切换，深浅色各有一套完整配色；
 * 切换时新旧两层交叉淡入淡出，避免背景硬切造成的突兀感。
 */
function AmbientBackdropImpl({ intensity = 1 }: AmbientBackdropProps) {
  const { mode, reducedMotion } = useTheme();
  const { settings } = useSettings();
  const { width, height } = useWindowDimensions();
  const theme = settings.appearance.backdropTheme;

  const [shown, setShown] = useState<BackdropTheme>(theme);
  const [previous, setPrevious] = useState<BackdropTheme | null>(null);
  const fade = useRef(new Animated.Value(1)).current;
  // shownRef 记录当前正在展示的目标主题，避免 effect 依赖 shown 触发二次执行：
  // 二次执行会先跑 cleanup 把淡入动画 stop 在 0，导致新主题永远不出现，
  // 直到下一次切换才把上一次的主题「顶」出来。
  const shownRef = useRef<BackdropTheme>(theme);
  const animRef = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    if (theme === shownRef.current) {
      return;
    }
    const from = shownRef.current;
    shownRef.current = theme;
    animRef.current?.stop();
    setPrevious(from);
    setShown(theme);
    fade.setValue(0);
    const anim = Animated.timing(fade, {
      toValue: 1,
      duration: 420,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    });
    anim.start(({ finished }) => {
      if (finished) {
        setPrevious(null);
      }
    });
    animRef.current = anim;
  }, [theme, fade]);

  // 卸载时停止进行中的淡入，避免对已卸载组件 setState
  useEffect(() => {
    return () => {
      animRef.current?.stop();
    };
  }, []);

  const dark = mode === 'dark';
  const motion = motionEnabled(reducedMotion);
  const weight = Math.min(1, Math.max(0, intensity));
  const opacity = 0.84 + 0.16 * weight;

  const blockProps = useMemo(
    () => ({
      dark,
      landscape: width > height,
      aspect: height > 0 ? width / height : 0.46,
      width,
      height,
      motion,
      weight,
    }),
    [dark, width, height, motion, weight],
  );

  if (shown === 'none' && !previous) {
    return null;
  }

  return (
    <View pointerEvents="none" style={[styles.root, { opacity }]}>
      {previous && previous !== 'none' ? (
        <View style={StyleSheet.absoluteFill}>
          <SceneBlock theme={previous} {...blockProps} />
        </View>
      ) : null}
      <Animated.View
        style={[StyleSheet.absoluteFill, { opacity: previous ? fade : 1 }]}
      >
        {shown !== 'none' ? (
          <>
            <SceneBlock theme={shown} {...blockProps} />
            <AmbientGlow
              theme={shown}
              dark={dark}
              width={width}
              height={height}
              motion={motion}
            />
          </>
        ) : null}
      </Animated.View>
    </View>
  );
}

/**
 * 全局背景含 300+ 矢量场景节点与多层粒子，导航切换 / Toast 出现时父级会频繁重渲染；
 * memo 化后只在主题或自身订阅变化时重算，避免无谓的 JS 节点重建阻塞交互响应。
 */
export const AmbientBackdrop = React.memo(AmbientBackdropImpl);

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
  },
  glow: {
    position: 'absolute',
  },
  artFrame: {
    alignItems: 'center',
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  artFrameLandscape: {
    alignItems: 'center',
    justifyContent: 'flex-start',
    overflow: 'hidden',
  },
  mist: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: -1,
  },
});
