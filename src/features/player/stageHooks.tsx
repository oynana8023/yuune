import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, type LayoutChangeEvent } from 'react-native';
import { getDominantColor } from '../../native/bridge';
import type { LyricTone } from './lyricTone';
import { resolveLyricTone, stageLyricBackground } from './lyricTone';
import { IMMERSIVE_CHROME_HIDE_MS } from './lyricLayout';

/** 封面主色共享取色：背景渲染与歌词对比度校正使用同一结果，避免不同步。 */
export function useCoverDominantColor(artworkUri?: string): string | null {
  const [coverColor, setCoverColor] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setCoverColor(null);
    if (!artworkUri) {
      return () => {
        active = false;
      };
    }
    getDominantColor(artworkUri)
      .then(color => {
        if (active && color && /^#[0-9a-fA-F]{6}$/.test(color)) {
          setCoverColor(color);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [artworkUri]);
  return coverColor;
}

/** 舞台歌词配色：按实际背景色做对比度校正，自动与手动选色均保证可读。 */
export function useStageLyricTone(input: {
  artworkUri?: string;
  fallbackBackground: string;
  tone: 'light' | 'dark';
  activeBase: string;
  idleBase: string;
  userColor?: string | null;
}): LyricTone {
  const coverColor = useCoverDominantColor(input.artworkUri);
  return useMemo(
    () =>
      resolveLyricTone({
        background: stageLyricBackground(
          coverColor,
          input.fallbackBackground,
          input.tone,
        ),
        activeBase: input.activeBase,
        idleBase: input.idleBase,
        userColor: input.userColor,
      }),
    [
      coverColor,
      input.fallbackBackground,
      input.tone,
      input.activeBase,
      input.idleBase,
      input.userColor,
    ],
  );
}

/* ------------------------------------------------------------------ */
/* 共用视觉基础：渐变、柔光、频谱、霓虹波、旋转唱片、歌词行           */
/* ------------------------------------------------------------------ */

/**
 * 竖屏沉浸模式顶栏与播控自动隐藏：进入沉浸且播放中 3.5 秒后隐去，
 * 点击歌词区空白处再次唤出；暂停时保持可见，退出沉浸自动恢复。
 * 与横屏沉浸共用同一交互节奏（IMMERSIVE_CHROME_HIDE_MS）。
 */
export function useImmersiveChrome(enabled: boolean, playing: boolean) {
  const [visible, setVisible] = useState(true);
  const visibleRef = useRef(true);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);
  const apply = useCallback(
    (next: boolean, autoHide: boolean) => {
      visibleRef.current = next;
      setVisible(next);
      clearTimer();
      if (next && autoHide) {
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          visibleRef.current = false;
          setVisible(false);
        }, IMMERSIVE_CHROME_HIDE_MS);
      }
    },
    [clearTimer],
  );
  useEffect(() => {
    if (!enabled) {
      apply(true, false);
      return;
    }
    apply(true, playing);
    return clearTimer;
  }, [enabled, playing, apply, clearTimer]);
  const toggle = useCallback(() => {
    apply(!visibleRef.current, playing);
  }, [apply, playing]);
  return { visible, toggle };
}

/**
 * 歌词容器实测高度：布局随沉浸控件显隐、舞台头部有无自动重排，
 * 可见行数随之自适应；未测量前用保守估算兜底，避免首帧为 0。
 */
export function useMeasuredLyricHeight(fallback: number) {
  const [height, setHeight] = useState<number | null>(null);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    setHeight(event.nativeEvent.layout.height);
  }, []);
  return { height: height ?? fallback, onLayout };
}

/** 沉浸模式歌词区空白处点击层：唤出 / 隐藏顶栏与播控，歌词行点击不受影响。 */
export function ImmersiveTapLayer({
  visible,
  onPress,
}: {
  visible: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={visible ? '隐藏控制栏' : '显示控制栏'}
      style={StyleSheet.absoluteFill}
      onPress={onPress}
    />
  );
}
