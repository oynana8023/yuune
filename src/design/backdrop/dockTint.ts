import type { ThemeMode } from '../tokens';

/** 背景主题（与 SettingsProvider 的 BackdropTheme 结构一致，避免反向依赖） */
export type DockBackdropTheme =
  | 'snow'
  | 'meteor'
  | 'maple'
  | 'sakura'
  | 'firefly'
  | 'rain'
  | 'none';

export interface DockTint {
  /** 主色：玻璃渐变两端、glowA、彩球 A、播放进度 */
  primary: string;
  /** 次色：glowB、彩球 B，较柔和 */
  secondary: string;
  /** 玻璃中带：压低饱和度，让底栏融入背景而不是盖过内容 */
  veil: string;
}

/**
 * 每个背景主题一套底栏配色。
 * - 取自对应场景的远景 / 地面主色调，再降饱和、压明度，避免像旧的鲜青蓝那样突兀。
 * - 深色与浅色各一套；none 用中性暖灰，不偏冷蓝。
 */
const TINTS: Record<DockBackdropTheme, Record<ThemeMode, DockTint>> = {
  snow: {
    dark: { primary: '#8FA9C4', secondary: '#7C93AE', veil: '#43546B' },
    light: { primary: '#6E88A6', secondary: '#8AA1BA', veil: '#E4ECF4' },
  },
  meteor: {
    dark: { primary: '#8E93C6', secondary: '#7A7FAC', veil: '#3C3F63' },
    light: { primary: '#6E73A8', secondary: '#959BBC', veil: '#E6E7F5' },
  },
  maple: {
    dark: { primary: '#C98A5E', secondary: '#B07049', veil: '#5A3A2E' },
    light: { primary: '#B46B3E', secondary: '#CE9368', veil: '#F3E4D7' },
  },
  sakura: {
    dark: { primary: '#CE8AA6', secondary: '#B57492', veil: '#5C3A4A' },
    light: { primary: '#BE7396', secondary: '#DDA2B8', veil: '#F6E4EC' },
  },
  firefly: {
    dark: { primary: '#6FA895', secondary: '#548A79', veil: '#2C4640' },
    light: { primary: '#4F8C77', secondary: '#7FB09C', veil: '#DCEBE4' },
  },
  rain: {
    dark: { primary: '#8498AC', secondary: '#70879C', veil: '#394854' },
    light: { primary: '#66809A', secondary: '#8BA2B7', veil: '#E2EAF1' },
  },
  none: {
    dark: { primary: '#B08A76', secondary: '#937260', veil: '#4A3A32' },
    light: { primary: '#A77A62', secondary: '#C29A82', veil: '#F0E6DE' },
  },
};

export function dockTint(
  theme: DockBackdropTheme | string | null | undefined,
  mode: ThemeMode,
): DockTint {
  const key = (theme && theme in TINTS ? theme : 'none') as DockBackdropTheme;
  return TINTS[key][mode];
}
