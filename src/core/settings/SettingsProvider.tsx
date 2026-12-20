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

export interface AppSettings {
  appearance: {
    themeMode: ThemePreference;
    dynamicColor: boolean;
    reducedMotion: boolean;
    defaultLayout: PlayerLayout;
  };
  playback: {
    defaultRepeat: RepeatMode;
    defaultShuffle: boolean;
    desktopLyrics: boolean;
  };
}

export const DEFAULT_SETTINGS: AppSettings = {
  appearance: {
    themeMode: 'system',
    dynamicColor: true,
    reducedMotion: false,
    defaultLayout: 'cover',
  },
  playback: {
    defaultRepeat: 'all',
    defaultShuffle: false,
    desktopLyrics: false,
  },
};

const THEME_MODES: ThemePreference[] = ['system', 'light', 'dark'];
const REPEAT_MODES: RepeatMode[] = ['off', 'all', 'one'];
const LAYOUTS: PlayerLayout[] = ['theater', 'minimal', 'cover', 'disc'];

function mergeSettings(raw: unknown): AppSettings {
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_SETTINGS;
  }
  const input = raw as {
    appearance?: Partial<AppSettings['appearance']>;
    playback?: Partial<AppSettings['playback']>;
  };
  const appearance = input.appearance ?? {};
  const playback = input.playback ?? {};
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
          : typeof (playback as { statusBarLyrics?: unknown })
              .statusBarLyrics === 'boolean'
          ? Boolean((playback as { statusBarLyrics?: boolean }).statusBarLyrics)
          : DEFAULT_SETTINGS.playback.desktopLyrics,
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
