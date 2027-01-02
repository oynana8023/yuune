import React from 'react';
import { Image, StyleSheet, type ImageSourcePropType } from 'react-native';
import logoAmber from '../../assets/branding/logo-amber.webp';
import logoDark from '../../assets/branding/logo-dark.webp';
import logoLight from '../../assets/branding/logo-light.webp';
import logoMidnight from '../../assets/branding/logo-midnight.webp';
import logoMint from '../../assets/branding/logo-mint.webp';
import logoSakura from '../../assets/branding/logo-sakura.webp';
import { useSettings, type BrandLogoKind } from '../../core/settings/SettingsProvider';

interface BrandLogoProps {
  size?: number;
}

/** 把设置里记录的本机图片路径转成 Image 可用的 file:// 地址。 */
export function brandLogoFileUri(path: string): string {
  return path.startsWith('file://') ? path : `file://${path}`;
}

const BUILTIN_LOGO: Record<
  Exclude<BrandLogoKind, 'custom'>,
  { source: ImageSourcePropType; background: string }
> = {
  light: { source: logoLight, background: '#FFFFFF' },
  dark: { source: logoDark, background: '#0B0B0D' },
  sakura: { source: logoSakura, background: '#FFD6E2' },
  mint: { source: logoMint, background: '#CDF3E4' },
  amber: { source: logoAmber, background: '#FFE7C1' },
  midnight: { source: logoMidnight, background: '#121A33' },
};

/**
 * 予音 Yuune 应用 Logo「黑猫扑蝶」。
 *
 * 图片来源统一由「设置 → 应用 Logo」决定，启动页、侧栏、首页、设置页脚共用本组件：
 * 六套内置配色图标（白底黑猫 / 暗夜白猫 / 樱粉 / 薄荷 / 暖金 / 暮蓝，默认暮蓝），
 * 或用户上传的自定义图片。
 * 通知栏的小图标（剪影）、大图标、封面占位与角标由原生 Branding 读取同一份设置生成。
 */
export function BrandLogo({ size = 48 }: BrandLogoProps) {
  const { settings } = useSettings();
  const { logo, customLogoPath } = settings.branding;
  const builtin =
    logo === 'custom' ? BUILTIN_LOGO.midnight : BUILTIN_LOGO[logo];
  const source =
    logo === 'custom' && customLogoPath
      ? { uri: brandLogoFileUri(customLogoPath) }
      : builtin.source;
  return (
    <Image
      source={source}
      accessibilityIgnoresInvertColors
      resizeMode="cover"
      style={[
        styles.logo,
        {
          width: size,
          height: size,
          borderRadius: Math.max(4, Math.round(size * 0.23)),
          backgroundColor: builtin.background,
        },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  logo: {
    overflow: 'hidden',
  },
});
