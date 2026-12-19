import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import { useColorScheme } from 'react-native';
import { useSettings } from '../core/settings/SettingsProvider';
import { ensureAccentForMode, pickOnColor, withAlpha } from './color';
import { palette, type ThemeColors, type ThemeMode } from './tokens';

export interface ThemeValue {
  mode: ThemeMode;
  colors: ThemeColors;
  reducedMotion: boolean;
  dynamicColorEnabled: boolean;
  dynamicAccent: string | null;
  setDynamicAccent: (hex: string | null) => void;
}

const ThemeContext = createContext<ThemeValue | null>(null);

function buildColors(
  mode: ThemeMode,
  dynamicAccent: string | null,
): ThemeColors {
  const base = palette[mode];
  if (!dynamicAccent) {
    return { ...base };
  }
  const accent = ensureAccentForMode(dynamicAccent, mode);
  return {
    ...base,
    accent,
    accentSoft: withAlpha(accent, mode === 'dark' ? 0.2 : 0.16),
    accentGlow: withAlpha(accent, mode === 'dark' ? 0.36 : 0.3),
    onAccent: pickOnColor(accent),
  };
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { settings } = useSettings();
  const systemScheme = useColorScheme();
  const [dynamicAccent, setDynamicAccentState] = useState<string | null>(null);

  const preference = settings.appearance.themeMode;
  const mode: ThemeMode =
    preference === 'system'
      ? systemScheme === 'dark'
        ? 'dark'
        : 'light'
      : preference;

  const dynamicColorEnabled = settings.appearance.dynamicColor;
  const reducedMotion = settings.appearance.reducedMotion;

  const colors = useMemo(() => {
    if (!dynamicColorEnabled || !dynamicAccent) {
      return { ...palette[mode] };
    }
    return buildColors(mode, dynamicAccent);
  }, [mode, dynamicAccent, dynamicColorEnabled]);

  const setDynamicAccent = useCallback((hex: string | null) => {
    setDynamicAccentState(hex);
  }, []);

  const value = useMemo<ThemeValue>(
    () => ({
      mode,
      colors,
      reducedMotion,
      dynamicColorEnabled,
      dynamicAccent,
      setDynamicAccent,
    }),
    [
      mode,
      colors,
      reducedMotion,
      dynamicColorEnabled,
      dynamicAccent,
      setDynamicAccent,
    ],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme 必须在 ThemeProvider 内使用');
  }
  return context;
}
