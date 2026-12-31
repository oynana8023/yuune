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

/** 插画原始画幅（720×1260），用于按原比例完整展示，不做裁切放大 */
export const BACKDROP_ART_RATIO = 720 / 1260;

/**
 * 每张插画顶边的平均色：屏幕比插画更修长时，图片等比完整展示并贴底，
 * 上方留出的空隙用同色铺底，和插画天空自然接上，不留白边。
 */
export const BACKDROP_EDGE: Record<
  ArtTheme,
  { light: string; dark: string }
> = {
  snow: { light: '#9AB5C1', dark: '#17283C' },
  sakura: { light: '#D7B9A9', dark: '#322F4C' },
  maple: { light: '#E7D8C0', dark: '#304056' },
  rain: { light: '#8C9592', dark: '#293E50' },
  firefly: { light: '#A6AC8A', dark: '#1D4247' },
  meteor: { light: '#999CC1', dark: '#122239' },
};
