import { useEffect, useRef } from 'react';
import { usePlayer, usePlayerProgress } from '../../core/player/PlayerProvider';
import { useSettings } from '../../core/settings/SettingsProvider';
import { findActiveLineIndex } from '../../core/lyrics';
import { seedAccent } from '../../design/color';
import { useTheme } from '../../design/theme';
import { getDominantColor, playerSetLyricLine } from '../../native/bridge';
import { useCurrentLyrics } from './useCurrentLyrics';

const colorCache = new Map<string, string | null>();

function rememberColor(uri: string, hex: string | null) {
  colorCache.set(uri, hex);
  if (colorCache.size > 120) {
    const oldest = colorCache.keys().next().value;
    if (oldest) {
      colorCache.delete(oldest);
    }
  }
}

/** 监听全局播放状态，驱动封面取色主题与状态栏歌词。 */
export function PlayerEnhancements() {
  const { currentTrack, status } = usePlayer();
  const { position } = usePlayerProgress();
  const { setDynamicAccent, mode, dynamicColorEnabled } = useTheme();
  const { settings } = useSettings();
  const { lines } = useCurrentLyrics();
  const lastLineRef = useRef<string | null>(null);

  useEffect(() => {
    if (!dynamicColorEnabled) {
      setDynamicAccent(null);
      return;
    }
    let alive = true;
    const track = currentTrack;
    if (!track) {
      setDynamicAccent(null);
      return;
    }
    const fallback = seedAccent(track.id, mode);
    const artworkUri = track.artworkUri;
    if (!artworkUri) {
      setDynamicAccent(fallback);
    } else if (colorCache.has(artworkUri)) {
      setDynamicAccent(colorCache.get(artworkUri) ?? fallback);
    } else {
      getDominantColor(artworkUri)
        .then(hex => {
          rememberColor(artworkUri, hex);
          if (alive) {
            setDynamicAccent(hex ?? fallback);
          }
        })
        .catch(() => {
          rememberColor(artworkUri, null);
          if (alive) {
            setDynamicAccent(fallback);
          }
        });
    }
    return () => {
      alive = false;
    };
  }, [currentTrack, dynamicColorEnabled, mode, setDynamicAccent]);

  useEffect(() => {
    if (
      !settings.playback.statusBarLyrics ||
      status !== 'playing' ||
      lines.length === 0
    ) {
      if (lastLineRef.current !== null) {
        lastLineRef.current = null;
        void playerSetLyricLine(null);
      }
      return;
    }
    const index = findActiveLineIndex(lines, position);
    const text = index >= 0 ? lines[index].text : null;
    if (lastLineRef.current !== text) {
      lastLineRef.current = text;
      void playerSetLyricLine(text);
    }
  }, [settings.playback.statusBarLyrics, status, lines, position]);

  useEffect(() => {
    return () => {
      void playerSetLyricLine(null);
    };
  }, []);

  return null;
}
