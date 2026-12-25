import React from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSettings } from '../../core/settings/SettingsProvider';
import { motionEnabled } from '../motion';
import { useTheme } from '../theme';
import { BackdropParticles } from '../backdrop/BackdropParticles';
import { SceneLayer } from '../backdrop/SceneLayer';

interface AmbientBackdropProps {
  /** 场景不透明度权重，0~1，默认 1 */
  intensity?: number;
}

/**
 * 全局主题背景：远景/中景/近景分层的矢量场景 + 动态粒子。
 * 主题在「设置 → 外观 → 背景主题」里切换，深浅色各有一套完整配色。
 */
export function AmbientBackdrop({ intensity = 1 }: AmbientBackdropProps) {
  const { mode, reducedMotion } = useTheme();
  const { settings } = useSettings();
  const { width, height } = useWindowDimensions();
  const theme = settings.appearance.backdropTheme;

  if (theme === 'none') {
    return null;
  }

  const dark = mode === 'dark';
  const motion = motionEnabled(reducedMotion);
  const weight = Math.min(1, Math.max(0, intensity));
  const opacity = 0.62 + 0.38 * weight;

  return (
    <View pointerEvents="none" style={[styles.root, { opacity }]}>
      <SceneLayer
        theme={theme}
        mode={dark ? 'dark' : 'light'}
        landscape={width > height}
        aspect={height > 0 ? width / height : 0.46}
      />
      <BackdropParticles
        theme={theme}
        width={width}
        height={height}
        dark={dark}
        motion={motion}
        intensity={weight}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
  },
});
