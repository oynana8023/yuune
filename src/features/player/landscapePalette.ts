export const L_MINT_TEAL = '#0B7B75';
export const L_MINT_INK = '#123D3A';
export const L_MINT_PALE = '#3E9B94';
export const L_DISC_INK = '#5C1F2C';
export const L_DISC_ACTIVE = '#6C1B2F';
export const L_DISC_ROSE = '#B97483';

/** 黄金分割：宽屏三栏 = .382 / .382 / .236；手机双栏 = .382 / .618。 */
export const GOLDEN = 0.382;
export const GOLDEN_MINOR = 0.236;

import { mixHex, relativeLuminance, withAlpha } from '../../design/color';
import type { PanelPalette } from './LandscapePanels';

export interface LandscapePalette {
  rootBg: string;
  title: string;
  textMuted: string;
  closeTint: string;
  closeBg: string;
  closeBorder: string;
  slider: string;
  track: string;
  thumbBorder: string;
  time: string;
  tint: string;
  muted: string;
  activeTint: string;
  playBg: string;
  playInk: string;
  playBorder?: string;
  playShadow: string;
  sideCircle?: { backgroundColor: string; borderColor: string };
  placeholderColor: string;
  placeholderMuted: string;
  placeholderOrb: string;
  searchBg: string;
  searchBorder: string;
  searchColor: string;
  artBg: string;
  artBorder: string;
  artShadow: string;
  divider: string;
  drawerBg: string;
  drawerBorder: string;
}

/** 依据封面主色与舞台类型计算横屏四套色板（纯函数，零副作用） */
export function buildLandscapePalette(input: {
  coverColor?: string | null;
  isMint: boolean;
  isGlass: boolean;
  isDisc: boolean;
}): {
  panelBase: string;
  panelDeep: string;
  palette: LandscapePalette;
  panelPalette: PanelPalette;
} {
  const { coverColor, isMint, isGlass, isDisc } = input;
const rawAccent = coverColor ?? '#2F5F9E';
const accent = /^#[0-9a-fA-F]{6}$/.test(rawAccent) ? rawAccent : '#2F5F9E';
const accentLum = relativeLuminance(accent);
const panelBase =
  accentLum > 0.56
    ? mixHex(accent, '#143A63', 0.52)
    : accentLum < 0.13
    ? mixHex(accent, '#426392', 0.42)
    : mixHex(accent, '#0D213C', 0.24);
const panelDeep = mixHex(panelBase, '#07101E', 0.36);

const palette: LandscapePalette = isMint
  ? {
      rootBg: '#F6FBF9',
      title: L_MINT_INK,
      textMuted: withAlpha(L_MINT_TEAL, 0.82),
      closeTint: L_MINT_INK,
      closeBg: 'rgba(255,255,255,0.72)',
      closeBorder: 'rgba(11,123,117,0.14)',
      slider: L_MINT_TEAL,
      track: withAlpha(L_MINT_TEAL, 0.14),
      thumbBorder: '#FFFFFF',
      time: withAlpha(L_MINT_TEAL, 0.68),
      tint: L_MINT_INK,
      muted: withAlpha(L_MINT_INK, 0.6),
      activeTint: L_MINT_TEAL,
      playBg: L_MINT_TEAL,
      playInk: '#FFFFFF',
      playShadow: L_MINT_TEAL,
      placeholderColor: L_MINT_TEAL,
      placeholderMuted: L_MINT_PALE,
      placeholderOrb: withAlpha(L_MINT_TEAL, 0.1),
      searchBg: withAlpha(L_MINT_TEAL, 0.1),
      searchBorder: withAlpha(L_MINT_TEAL, 0.24),
      searchColor: L_MINT_TEAL,
      artBg: '#FFFFFF',
      artBorder: 'rgba(11,123,117,0.08)',
      artShadow: '#4C8E88',
      divider: 'rgba(11,123,117,0.14)',
      drawerBg: 'rgba(255,255,255,0.94)',
      drawerBorder: 'rgba(11,123,117,0.16)',
    }
  : isGlass
  ? {
      rootBg: '#0E0B20',
      title: '#FFFFFF',
      textMuted: 'rgba(255,255,255,0.7)',
      closeTint: '#FFFFFF',
      closeBg: 'rgba(255,255,255,0.12)',
      closeBorder: 'rgba(255,255,255,0.34)',
      slider: '#FFFFFF',
      track: 'rgba(255,255,255,0.24)',
      thumbBorder: 'rgba(255,255,255,0.9)',
      time: 'rgba(255,255,255,0.66)',
      tint: '#FFFFFF',
      muted: 'rgba(255,255,255,0.8)',
      activeTint: '#FF9DB8',
      playBg: 'rgba(255,255,255,0.16)',
      playInk: '#FFFFFF',
      playBorder: 'rgba(255,255,255,0.58)',
      playShadow: '#7B61FF',
      sideCircle: {
        backgroundColor: 'rgba(255,255,255,0.1)',
        borderColor: 'rgba(255,255,255,0.28)',
      },
      placeholderColor: '#FFFFFF',
      placeholderMuted: 'rgba(255,255,255,0.7)',
      placeholderOrb: 'rgba(255,255,255,0.14)',
      searchBg: 'rgba(255,255,255,0.14)',
      searchBorder: 'rgba(255,255,255,0.34)',
      searchColor: '#FFFFFF',
      artBg: 'rgba(255,255,255,0.14)',
      artBorder: 'rgba(255,255,255,0.36)',
      artShadow: '#000000',
      divider: 'rgba(255,255,255,0.2)',
      drawerBg: 'rgba(20,14,44,0.84)',
      drawerBorder: 'rgba(255,255,255,0.28)',
    }
  : isDisc
  ? {
      rootBg: '#FFF6F4',
      title: L_DISC_INK,
      textMuted: withAlpha(L_DISC_ROSE, 0.95),
      closeTint: L_DISC_INK,
      closeBg: 'rgba(255,255,255,0.5)',
      closeBorder: 'rgba(108,27,47,0.2)',
      slider: '#8A3346',
      track: 'rgba(122,34,54,0.16)',
      thumbBorder: '#FFF8F7',
      time: 'rgba(92,31,44,0.62)',
      tint: L_DISC_INK,
      muted: withAlpha(L_DISC_ROSE, 0.95),
      activeTint: L_DISC_ACTIVE,
      playBg: '#8A3346',
      playInk: '#FFFFFF',
      playShadow: 'rgba(138,51,70,0.4)',
      placeholderColor: L_DISC_ACTIVE,
      placeholderMuted: L_DISC_ROSE,
      placeholderOrb: 'rgba(108,27,47,0.08)',
      searchBg: 'rgba(108,27,47,0.08)',
      searchBorder: 'rgba(108,27,47,0.22)',
      searchColor: L_DISC_ACTIVE,
      artBg: 'transparent',
      artBorder: 'transparent',
      artShadow: '#7A3248',
      divider: 'rgba(108,27,47,0.16)',
      drawerBg: 'rgba(255,246,245,0.95)',
      drawerBorder: 'rgba(108,27,47,0.16)',
    }
  : {
      rootBg: panelBase,
      title: '#FFFFFF',
      textMuted: 'rgba(255,255,255,0.74)',
      closeTint: '#FFFFFF',
      closeBg: 'rgba(10,18,32,0.28)',
      closeBorder: 'rgba(255,255,255,0.32)',
      slider: '#FFFFFF',
      track: 'rgba(255,255,255,0.24)',
      thumbBorder: panelBase,
      time: 'rgba(255,255,255,0.66)',
      tint: '#FFFFFF',
      muted: 'rgba(255,255,255,0.7)',
      activeTint: '#FF9DB8',
      playBg: 'rgba(255,255,255,0.16)',
      playInk: '#FFFFFF',
      playBorder: 'rgba(255,255,255,0.5)',
      playShadow: '#000000',
      placeholderColor: '#FFFFFF',
      placeholderMuted: 'rgba(255,255,255,0.68)',
      placeholderOrb: 'rgba(255,255,255,0.14)',
      searchBg: 'rgba(255,255,255,0.14)',
      searchBorder: 'rgba(255,255,255,0.34)',
      searchColor: '#FFFFFF',
      artBg: panelBase,
      artBorder: 'rgba(255,255,255,0.16)',
      artShadow: '#000000',
      divider: 'rgba(255,255,255,0.16)',
      drawerBg: 'rgba(9,16,30,0.78)',
      drawerBorder: 'rgba(255,255,255,0.18)',
    };

const panelPalette: PanelPalette = {
  title: palette.title,
  muted: palette.muted,
  accent: palette.activeTint,
  divider: palette.divider,
  surface: palette.drawerBg,
  surfaceBorder: palette.drawerBorder,
};
  return { panelBase, panelDeep, palette, panelPalette };
}
