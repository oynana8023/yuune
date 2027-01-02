import type { ImageSourcePropType } from 'react-native';
import type { BackdropTheme } from '../../core/settings/SettingsProvider';

export type ArtTheme = Exclude<BackdropTheme, 'none'>;

/**
 * 静态背景美术：每个主题深浅色各一张定制插画（远 / 中 / 近景已在同一画布内
 * 按空气透视分层，上半部留出干净的天空给文字与卡片），飘落粒子仍由代码实时绘制。
 * 竖版由 12 张 720×1260 渐进式 JPEG 构成；横版以对应竖版为基准图生图重绘为
 * 16:9 原生横版构图（1600×900），随 Metro 静态打包。
 */
export const BACKDROP_ART: Record<
  ArtTheme,
  { light: ImageSourcePropType; dark: ImageSourcePropType }
> = {
  snow: {
    light: require('../../assets/backdrop/snow_light.webp'),
    dark: require('../../assets/backdrop/snow_dark.webp'),
  },
  sakura: {
    light: require('../../assets/backdrop/sakura_light.webp'),
    dark: require('../../assets/backdrop/sakura_dark.webp'),
  },
  maple: {
    light: require('../../assets/backdrop/maple_light.webp'),
    dark: require('../../assets/backdrop/maple_dark.webp'),
  },
  rain: {
    light: require('../../assets/backdrop/rain_light.webp'),
    dark: require('../../assets/backdrop/rain_dark.webp'),
  },
  firefly: {
    light: require('../../assets/backdrop/firefly_light.webp'),
    dark: require('../../assets/backdrop/firefly_dark.webp'),
  },
  meteor: {
    light: require('../../assets/backdrop/meteor_light.webp'),
    dark: require('../../assets/backdrop/meteor_dark.webp'),
  },
};

/** 横屏专属插画：与竖版一一对应，基于竖版图重新构图延展，不拉伸、不拼贴 */
export const BACKDROP_LANDSCAPE_ART: Record<
  ArtTheme,
  { light: ImageSourcePropType; dark: ImageSourcePropType }
> = {
  snow: {
    light: require('../../assets/backdrop/landscape/snow_light.webp'),
    dark: require('../../assets/backdrop/landscape/snow_dark.webp'),
  },
  sakura: {
    light: require('../../assets/backdrop/landscape/sakura_light.webp'),
    dark: require('../../assets/backdrop/landscape/sakura_dark.webp'),
  },
  maple: {
    light: require('../../assets/backdrop/landscape/maple_light.webp'),
    dark: require('../../assets/backdrop/landscape/maple_dark.webp'),
  },
  rain: {
    light: require('../../assets/backdrop/landscape/rain_light.webp'),
    dark: require('../../assets/backdrop/landscape/rain_dark.webp'),
  },
  firefly: {
    light: require('../../assets/backdrop/landscape/firefly_light.webp'),
    dark: require('../../assets/backdrop/landscape/firefly_dark.webp'),
  },
  meteor: {
    light: require('../../assets/backdrop/landscape/meteor_light.webp'),
    dark: require('../../assets/backdrop/landscape/meteor_dark.webp'),
  },
};

/** 竖版插画原始画幅（720×1260），用于按原比例完整展示，不做裁切放大 */
export const BACKDROP_ART_RATIO = 720 / 1260;

/** 横版插画原始画幅（1600×900，16:9） */
export const BACKDROP_LANDSCAPE_RATIO = 16 / 9;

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

/** 横屏设备尺寸档位：小 / 中 / 大手机，小 / 大平板 */
export type LandscapeDeviceTier =
  | 'phone-small'
  | 'phone-medium'
  | 'phone-large'
  | 'tablet-small'
  | 'tablet-large';

export interface LandscapeArtLayout {
  artWidth: number;
  artHeight: number;
  offsetX: number;
  offsetY: number;
  tier: LandscapeDeviceTier;
}

/**
 * 按横屏短边(dp)与宽高比判定设备档位：
 * 手机横屏比例通常 ≥ 1.75，平板（4:3 / 3:2 / 16:10）通常在 1.25 ~ 1.7。
 */
export function landscapeDeviceTier(
  width: number,
  height: number,
): LandscapeDeviceTier {
  const long = Math.max(width, height);
  const short = Math.min(width, height);
  // 手机横屏短边 ≤ 450dp，平板短边 ≥ 600dp；近方比例（4:3 / 3:2）也按平板处理
  if (short >= 600 || (height > 0 && width > 0 && long / short < 1.72)) {
    // 7~9.7 寸平板短边通常 ≤ 768，10 寸以上短边 > 768
    return short > 768 ? 'tablet-large' : 'tablet-small';
  }
  if (short <= 360) return 'phone-small';
  if (short < 410) return 'phone-medium';
  return 'phone-large';
}

/**
 * 横版插画自适应布局：以 16:9 原生横版原图为基准做 cover 铺满，
 * 再按设备档位微调垂直焦点，保证：
 * - 任何宽高比（19.5:9 手机 ~ 4:3 平板）都铺满无纯色边、无拉伸；
 * - 超宽手机优先保留天空与山脊，只裁掉底部多余雪坡；
 * - 近方平板左右对称裁切，中央木屋 / 主景完整保留。
 */
export function landscapeArtLayout(
  width: number,
  height: number,
): LandscapeArtLayout {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const tier = landscapeDeviceTier(w, h);
  const artWidth = Math.max(w, h * BACKDROP_LANDSCAPE_RATIO);
  const artHeight = artWidth / BACKDROP_LANDSCAPE_RATIO;
  const excessX = Math.max(0, artWidth - w);
  const excessY = Math.max(0, artHeight - h);
  const focusY =
    tier === 'phone-small' ? 0.22 : tier === 'phone-medium' ? 0.28 : 0.34;
  return {
    artWidth,
    artHeight,
    offsetX: -excessX * 0.5,
    offsetY: -excessY * focusY,
    tier,
  };
}
