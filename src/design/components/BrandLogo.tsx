import React from 'react';
import { Image, StyleSheet } from 'react-native';
import logoDark from '../../assets/branding/logo-dark.jpg';
import logoLight from '../../assets/branding/logo-light.jpg';
import { useSettings } from '../../core/settings/SettingsProvider';

interface BrandLogoProps {
  size?: number;
}

/** 把设置里记录的本机图片路径转成 Image 可用的 file:// 地址。 */
export function brandLogoFileUri(path: string): string {
  return path.startsWith('file://') ? path : `file://${path}`;
}

/**
 * 予音 Yuune 应用 Logo「黑猫扑蝶」。
 *
 * 图片来源统一由「设置 → 应用 Logo」决定，启动页、侧栏、首页、设置页脚共用本组件：
 * 内置「白底黑猫 / 暗夜白猫」两版，或用户上传的自定义图片。
 * 通知栏的小图标（剪影）、大图标、封面占位与角标由原生 Branding 读取同一份设置生成。
 */
export function BrandLogo({ size = 48 }: BrandLogoProps) {
  const { settings } = useSettings();
  const { logo, customLogoPath } = settings.branding;
  const source =
    logo === 'custom' && customLogoPath
      ? { uri: brandLogoFileUri(customLogoPath) }
      : logo === 'dark'
      ? logoDark
      : logoLight;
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
          backgroundColor: logo === 'dark' ? '#141414' : '#FFFFFF',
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
