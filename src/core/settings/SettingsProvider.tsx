import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { loadJSON, saveJSON, STORAGE_KEYS } from '../storage';
import type { PlayerLayout, RepeatMode } from '../types';

export type ThemePreference = 'system' | 'light' | 'dark';

export type BackdropTheme =
  | 'snow'
  | 'meteor'
  | 'maple'
  | 'sakura'
  | 'firefly'
  | 'rain'
  | 'none';

/** 横屏播放页布局：双栏 / 双栏+抽屉 / 三栏 / 沉浸歌词。 */
export type LandscapeLayout = 'split' | 'drawer' | 'threepane' | 'immersive';

/** 应用 Logo 来源：六套内置配色图标（前两套为品牌原图），以及用户自定义图片。 */
export type BrandLogoKind =
  | 'light'
  | 'dark'
  | 'sakura'
  | 'mint'
  | 'amber'
  | 'midnight'
  | 'custom';

export interface AppSettings {
  appearance: {
    themeMode: ThemePreference;
    dynamicColor: boolean;
    reducedMotion: boolean;
    defaultLayout: PlayerLayout;
    backdropTheme: BackdropTheme;
    landscapeLayout: LandscapeLayout;
    /** 横屏歌名/歌手叠在封面底部渐变上（false 则放在封面下方）。 */
    landscapeTitleOnCover: boolean;
  };
  playback: {
    defaultRepeat: RepeatMode;
    defaultShuffle: boolean;
    desktopLyrics: boolean;
  };
  /**
   * 播放页外观调节（歌词颜色/字号、歌名字号、背景朦胧）。
   * 均为全局观感偏好；歌词时间轴偏移属于单曲数据，单独存于 lyricOffsets。
   */
  playerDisplay: {
    lyricColor: string | null;
    lyricScale: number;
    titleScale: number;
    ambientBlur: number;
  };
  /** 应用 Logo：启动页、应用内与通知栏共用同一份选择。 */
  branding: {
    logo: BrandLogoKind;
    /** 自定义图片的本地文件路径（仅 logo === 'custom' 时生效）。 */
    customLogoPath: string | null;
  };
  /** 内置测试音源：新用户默认关闭，需在关于 APP 确认免责声明后手动开启 */
  testing: {
    builtinSourcesEnabled: boolean;
    disclaimerAcceptedAt: number | null;
  };
}

export const DEFAULT_SETTINGS: AppSettings = {
  appearance: {
    themeMode: 'system',
    dynamicColor: true,
    reducedMotion: false,
    defaultLayout: 'cover',
    backdropTheme: 'snow',
    landscapeLayout: 'drawer',
    landscapeTitleOnCover: true,
  },
  playback: {
    defaultRepeat: 'all',
    defaultShuffle: false,
    desktopLyrics: false,
  },
  playerDisplay: {
    lyricColor: null,
    lyricScale: 1,
    titleScale: 1,
    ambientBlur: 14,
  },
  branding: {
    logo: 'midnight',
    customLogoPath: null,
  },
  testing: {
    builtinSourcesEnabled: false,
    disclaimerAcceptedAt: null,
  },
};

const THEME_MODES: ThemePreference[] = ['system', 'light', 'dark'];
const REPEAT_MODES: RepeatMode[] = ['off', 'all', 'one'];
const LAYOUTS: PlayerLayout[] = ['theater', 'minimal', 'cover', 'disc'];
const BACKDROP_THEMES: BackdropTheme[] = [
  'snow',
  'meteor',
  'maple',
  'sakura',
  'firefly',
  'rain',
  'none',
];
const LANDSCAPE_LAYOUTS: LandscapeLayout[] = [
  'split',
  'drawer',
  'threepane',
  'immersive',
];
const BRAND_LOGOS: BrandLogoKind[] = [
  'light',
  'dark',
  'sakura',
  'mint',
  'amber',
  'midnight',
  'custom',
];

function mergeSettings(raw: unknown): AppSettings {
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_SETTINGS;
  }
  const input = raw as {
    appearance?: Partial<AppSettings['appearance']>;
    playback?: Partial<AppSettings['playback']>;
    playerDisplay?: Partial<AppSettings['playerDisplay']>;
    branding?: Partial<AppSettings['branding']>;
    testing?: Partial<AppSettings['testing']>;
  };
  const branding = input.branding ?? {};
  const testing = input.testing ?? {};
  const appearance = input.appearance ?? {};
  const playback = input.playback ?? {};
  const display = input.playerDisplay ?? {};
  const clamp = (v: unknown, min: number, max: number, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v)
      ? Math.min(max, Math.max(min, v))
      : fallback;
  const customLogoPath =
    typeof branding.customLogoPath === 'string' &&
    branding.customLogoPath.length > 0
      ? branding.customLogoPath
      : null;
  const requestedLogo = BRAND_LOGOS.includes(branding.logo as BrandLogoKind)
    ? (branding.logo as BrandLogoKind)
    : DEFAULT_SETTINGS.branding.logo;
  const brandLogo: BrandLogoKind =
    requestedLogo === 'custom' && customLogoPath == null
      ? 'midnight'
      : requestedLogo;
  return {
    appearance: {
      themeMode: THEME_MODES.includes(appearance.themeMode as ThemePreference)
        ? (appearance.themeMode as ThemePreference)
        : DEFAULT_SETTINGS.appearance.themeMode,
      dynamicColor:
        typeof appearance.dynamicColor === 'boolean'
          ? appearance.dynamicColor
          : DEFAULT_SETTINGS.appearance.dynamicColor,
      reducedMotion:
        typeof appearance.reducedMotion === 'boolean'
          ? appearance.reducedMotion
          : DEFAULT_SETTINGS.appearance.reducedMotion,
      defaultLayout: LAYOUTS.includes(appearance.defaultLayout as PlayerLayout)
        ? (appearance.defaultLayout as PlayerLayout)
        : DEFAULT_SETTINGS.appearance.defaultLayout,
      backdropTheme: BACKDROP_THEMES.includes(
        appearance.backdropTheme as BackdropTheme,
      )
        ? (appearance.backdropTheme as BackdropTheme)
        : DEFAULT_SETTINGS.appearance.backdropTheme,
      landscapeLayout: LANDSCAPE_LAYOUTS.includes(
        appearance.landscapeLayout as LandscapeLayout,
      )
        ? (appearance.landscapeLayout as LandscapeLayout)
        : DEFAULT_SETTINGS.appearance.landscapeLayout,
      landscapeTitleOnCover:
        typeof appearance.landscapeTitleOnCover === 'boolean'
          ? appearance.landscapeTitleOnCover
          : DEFAULT_SETTINGS.appearance.landscapeTitleOnCover,
    },
    playback: {
      defaultRepeat: REPEAT_MODES.includes(playback.defaultRepeat as RepeatMode)
        ? (playback.defaultRepeat as RepeatMode)
        : DEFAULT_SETTINGS.playback.defaultRepeat,
      defaultShuffle:
        typeof playback.defaultShuffle === 'boolean'
          ? playback.defaultShuffle
          : DEFAULT_SETTINGS.playback.defaultShuffle,
      desktopLyrics:
        typeof playback.desktopLyrics === 'boolean'
          ? playback.desktopLyrics
          : DEFAULT_SETTINGS.playback.desktopLyrics,
    },
    playerDisplay: {
      lyricColor:
        typeof display.lyricColor === 'string'
          ? display.lyricColor
          : DEFAULT_SETTINGS.playerDisplay.lyricColor,
      lyricScale: clamp(
        display.lyricScale,
        0.8,
        1.5,
        DEFAULT_SETTINGS.playerDisplay.lyricScale,
      ),
      titleScale: clamp(
        display.titleScale,
        0.8,
        1.4,
        DEFAULT_SETTINGS.playerDisplay.titleScale,
      ),
      ambientBlur: clamp(
        display.ambientBlur,
        0,
        48,
        DEFAULT_SETTINGS.playerDisplay.ambientBlur,
      ),
    },
    branding: {
      logo: brandLogo,
      customLogoPath,
    },
    testing: {
      builtinSourcesEnabled:
        typeof testing.builtinSourcesEnabled === 'boolean'
          ? testing.builtinSourcesEnabled
          : DEFAULT_SETTINGS.testing.builtinSourcesEnabled,
      disclaimerAcceptedAt:
        typeof testing.disclaimerAcceptedAt === 'number' &&
        testing.disclaimerAcceptedAt > 0
          ? testing.disclaimerAcceptedAt
          : null,
    },
  };
}

interface SettingsContextValue {
  settings: AppSettings;
  loaded: boolean;
  updateSettings: (updater: (prev: AppSettings) => AppSettings) => void;
  resetSettings: () => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    loadJSON<unknown>(STORAGE_KEYS.settings, null).then(stored => {
      if (!alive) {
        return;
      }
      setSettings(mergeSettings(stored));
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (loaded) {
      saveJSON(STORAGE_KEYS.settings, settings);
    }
  }, [settings, loaded]);

  const updateSettings = useCallback(
    (updater: (prev: AppSettings) => AppSettings) => {
      setSettings(prev => mergeSettings(updater(prev)));
    },
    [],
  );

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
  }, []);

  const value = useMemo<SettingsContextValue>(
    () => ({ settings, loaded, updateSettings, resetSettings }),
    [settings, loaded, updateSettings, resetSettings],
  );

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings(): SettingsContextValue {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error('useSettings 必须在 SettingsProvider 内使用');
  }
  return context;
}
