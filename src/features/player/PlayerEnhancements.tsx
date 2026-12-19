import { useEffect, useRef } from 'react';
import { usePlayer } from '../../core/player/PlayerProvider';
import { useSettings } from '../../core/settings/SettingsProvider';
import { findActiveLineIndex } from '../../core/lyrics';
import { seedAccent } from '../../design/color';
import { useTheme } from '../../design/theme';
import { getDominantColor, playerSetLyricLine } from '../../native/bridge';
import { useCurrentLyrics } from './useCurrentLyrics';

/** 监听全局播放状态，驱动封面取色主题与状态栏歌词。 */
export function PlayerEnhancements() {
  const { currentTrack, status, position } = usePlayer();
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
    if (track.artworkUri) {
      getDominantColor(track.artworkUri)
        .then(hex => {
          if (alive) {
            setDynamicAccent(hex ?? fallback);
          }
        })
        .catch(() => {
          if (alive) {
            setDynamicAccent(fallback);
          }
        });
    } else {
      setDynamicAccent(fallback);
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
