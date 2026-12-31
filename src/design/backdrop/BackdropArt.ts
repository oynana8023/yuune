import type { ImageSourcePropType } from 'react-native';
import type { BackdropTheme } from '../../core/settings/SettingsProvider';

export type ArtTheme = Exclude<BackdropTheme, 'none'>;

/**
 * 静态背景美术：每个主题深浅色各一张定制插画（远 / 中 / 近景已在同一画布内
 * 按空气透视分层，上半部留出干净的天空给文字与卡片），飘落粒子仍由代码实时绘制。
 * 由 12 张 720×1260 渐进式 JPEG 构成，总计约 1.1 MB，随 Metro 静态打包。
 */
export const BACKDROP_ART: Record<
  ArtTheme,
  { light: ImageSourcePropType; dark: ImageSourcePropType }
> = {
  snow: {
    light: require('../../assets/backdrop/snow_light.jpg'),
    dark: require('../../assets/backdrop/snow_dark.jpg'),
  },
  sakura: {
    light: require('../../assets/backdrop/sakura_light.jpg'),
    dark: require('../../assets/backdrop/sakura_dark.jpg'),
  },
  maple: {
    light: require('../../assets/backdrop/maple_light.jpg'),
    dark: require('../../assets/backdrop/maple_dark.jpg'),
  },
  rain: {
    light: require('../../assets/backdrop/rain_light.jpg'),
    dark: require('../../assets/backdrop/rain_dark.jpg'),
  },
  firefly: {
    light: require('../../assets/backdrop/firefly_light.jpg'),
    dark: require('../../assets/backdrop/firefly_dark.jpg'),
  },
  meteor: {
    light: require('../../assets/backdrop/meteor_light.jpg'),
    dark: require('../../assets/backdrop/meteor_dark.jpg'),
  },
};
