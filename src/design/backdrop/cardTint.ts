import { useMemo } from 'react';
import { useSettings } from '../../core/settings/SettingsProvider';
import { mixHex, withAlpha } from '../color';
import { useTheme } from '../theme';
import type { ThemeMode } from '../tokens';
import { dockTint, type DockBackdropTheme } from './dockTint';

/**
 * 卡片配色（v0.35.0）
 * - 与底栏共用同一套场景色板，保证卡片装饰、容器洗底与背景主题同色系。
 * - 渐变 Stop 一律用纯 HEX + stopOpacity；安卓 react-native-svg 的 stopColor 不解析 rgba()，
 *   误用会导致整张卡片被不透明主题色盖住、文字无法辨认。
 * - ink 按深浅色向正文色靠拢，保证在洗底上的对比度 ≥ 4.5:1。
 */
export interface CardTint {
  /** 主装饰色（纯 HEX，供 SVG stopColor 使用） */
  decor: string;
  /** 次装饰色（纯 HEX） */
  decorAlt: string;
  /** 卡片洗底强度（0~1，供 stopOpacity 使用） */
  washOpacity: number;
  /** 卡片整体淡洗底色（实色，用于对比度计算与同源校验） */
  wash: string;
  /** 卡片洗底的实际渲染色（半透明，可透出插画背景） */
  washGlass: string;
  /** 卡片内小图标 / 强调文字色（保证可读） */
  ink: string;
  /** 图标/胶囊的浅底（半透明主题墨色，随背景融合而非一块固定白底） */
  inkSoft: string;
}

export function cardTint(
  theme: DockBackdropTheme | string | null | undefined,
  mode: ThemeMode,
): CardTint {
  const tint = dockTint(theme, mode);
  const base = mode === 'dark' ? '#1C1916' : '#FFFFFF';
  const ink = mode === 'dark'
    ? mixHex(tint.primary, '#FFFFFF', 0.42)
    : mixHex(tint.primary, '#201B17', 0.38);
  // 与 buildThemeColors 的 surface 同源，避免分组卡片与弹层/按钮出现色差
  const washSolid = mode === 'dark'
    ? mixHex(tint.veil, base, 0.58)
    : mixHex(tint.veil, base, 0.22);
  return {
    decor: tint.primary,
    decorAlt: tint.secondary,
    washOpacity: mode === 'dark' ? 0.16 : 0.11,
    wash: washSolid,
    // 半透明洗底：卡片叠在插画上时与背景融合，不再是独立的白块
    washGlass: withAlpha(washSolid, mode === 'dark' ? 0.78 : 0.68),
    ink,
    // 半透明墨色浅底：图标格、胶囊按钮不再有固定的白/粉底色
    inkSoft: withAlpha(ink, mode === 'dark' ? 0.22 : 0.12),
  };
}

/** 读取当前背景主题 + 深浅色，返回卡片配色。 */
export function useCardTint(): CardTint {
  const { settings } = useSettings();
  const { mode } = useTheme();
  const theme = settings.appearance.backdropTheme;
  return useMemo(() => cardTint(theme, mode), [theme, mode]);
}
