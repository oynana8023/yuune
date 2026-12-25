import React, { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, {
  Defs,
  LinearGradient,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { useSettings } from '../../core/settings/SettingsProvider';
import { useCardTint } from '../backdrop/cardTint';
import { ThemeParticles } from '../backdrop/ThemeParticles';
import { useTheme } from '../theme';
import { radius as radiusTokens } from '../tokens';

interface CardDecorProps {
  /** 容器圆角，用于裁剪洗底 */
  borderRadius?: number;
  /** 洗底强度倍率：0 表示不铺底，1 为默认强度 */
  wash?: number;
  /** 主装饰圆大小（右上角） */
  blobSize?: number;
  /** 是否显示左下角次装饰圆 */
  secondary?: boolean;
  /** 是否渲染卡片内的主题粒子（流星 / 枫叶 / 樱花 / 雪花等） */
  particles?: boolean;
}

/**
 * 主题化卡片装饰（v0.35.0）
 * - 洗底与光晕使用纯 HEX stopColor + stopOpacity（安卓 SVG 渐变不支持 rgba()）。
 * - 卡片内嵌随背景主题变化的轻量粒子，主题是流星雨就划小流星，枫叶就飘枫叶，樱花就飘花瓣。
 * - 纯 View + Svg，无图片依赖，深浅色各一套且保证正文可读。
 */
export function CardDecor({
  borderRadius = radiusTokens[28],
  wash = 1,
  blobSize = 200,
  secondary = true,
  particles = true,
}: CardDecorProps) {
  const uid = useId().replace(/:/g, '');
  const tint = useCardTint();
  const { mode, reducedMotion } = useTheme();
  const { settings } = useSettings();
  const washId = `cd-wash-${uid}`;
  const wash2Id = `cd-wash2-${uid}`;
  const blobId = `cd-blob-${uid}`;
  const blob2Id = `cd-blob2-${uid}`;
  const washOpacity = Math.min(0.3, tint.washOpacity * Math.max(0, wash));
  const dark = mode === 'dark';
  const theme = settings.appearance.backdropTheme;

  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { borderRadius, overflow: 'hidden' }]}
    >
      {washOpacity > 0 ? (
        <Svg width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <RadialGradient id={washId} cx="85%" cy="0%" r="115%">
              <Stop offset="0%" stopColor={tint.decor} stopOpacity={washOpacity} />
              <Stop offset="100%" stopColor={tint.decor} stopOpacity="0" />
            </RadialGradient>
            <LinearGradient id={wash2Id} x1="0%" y1="100%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor={tint.decorAlt} stopOpacity={washOpacity * 0.6} />
              <Stop offset="55%" stopColor={tint.decorAlt} stopOpacity="0" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${washId})`} />
          <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${wash2Id})`} />
        </Svg>
      ) : null}
      <View
        pointerEvents="none"
        style={[
          styles.blob,
          {
            width: blobSize,
            height: blobSize,
            right: -blobSize * 0.32,
            top: -blobSize * 0.58,
          },
        ]}
      >
        <Svg width={blobSize} height={blobSize}>
          <Defs>
            <RadialGradient id={blobId} cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={tint.decor} stopOpacity={dark ? 0.24 : 0.18} />
              <Stop offset="65%" stopColor={tint.decor} stopOpacity={dark ? 0.12 : 0.08} />
              <Stop offset="100%" stopColor={tint.decor} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect
            x="0"
            y="0"
            width={blobSize}
            height={blobSize}
            fill={`url(#${blobId})`}
          />
        </Svg>
      </View>
      {secondary ? (
        <View
          pointerEvents="none"
          style={[
            styles.blob,
            {
              width: blobSize * 0.72,
              height: blobSize * 0.72,
              left: -blobSize * 0.26,
              bottom: -blobSize * 0.42,
            },
          ]}
        >
          <Svg width={blobSize * 0.72} height={blobSize * 0.72}>
            <Defs>
              <RadialGradient id={blob2Id} cx="50%" cy="50%" r="50%">
                <Stop offset="0%" stopColor={tint.decorAlt} stopOpacity={dark ? 0.16 : 0.12} />
                <Stop offset="100%" stopColor={tint.decorAlt} stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Rect
              x="0"
              y="0"
              width={blobSize * 0.72}
              height={blobSize * 0.72}
              fill={`url(#${blob2Id})`}
            />
          </Svg>
        </View>
      ) : null}
      {particles && theme !== 'none' ? (
        <ThemeParticles
          theme={theme}
          dark={dark}
          motion={!reducedMotion}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  blob: {
    position: 'absolute',
  },
});
