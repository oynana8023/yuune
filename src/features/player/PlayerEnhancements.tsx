import { useEffect, useRef } from 'react';
import { usePlayer, usePlayerProgress } from '../../core/player/PlayerProvider';
import { useSettings } from '../../core/settings/SettingsProvider';
import { findActiveLineIndex } from '../../core/lyrics';
import { seedAccent } from '../../design/color';
import { useTheme } from '../../design/theme';
import { getDominantColor, playerSetDesktopLyric } from '../../native/bridge';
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

/** 监听全局播放状态，驱动封面取色主题与桌面歌词悬浮窗。 */
export function PlayerEnhancements() {
  const { currentTrack, status } = usePlayer();
  const { position } = usePlayerProgress();
  const { setDynamicAccent, mode, dynamicColorEnabled } = useTheme();
  const { settings } = useSettings();
  const { lines } = useCurrentLyrics();
  const lastDesktopRef = useRef<{ text: string; playing: boolean } | null>(
    null,
  );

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
    const hide = () => {
      if (lastDesktopRef.current !== null) {
        lastDesktopRef.current = null;
        void playerSetDesktopLyric(null, false);
      }
    };
    if (!settings.playback.desktopLyrics) {
      hide();
      return;
    }
    const track = currentTrack;
    if (!track) {
      hide();
      return;
    }
    const playingNow = status === 'playing' || status === 'buffering';
    const index = lines.length > 0 ? findActiveLineIndex(lines, position) : -1;
    const activeText =
      index >= 0 && lines[index]?.text.trim()
        ? lines[index].text.trim()
        : `♪ ${track.title}`;
    const prev = lastDesktopRef.current;
    if (!prev || prev.text !== activeText || prev.playing !== playingNow) {
      lastDesktopRef.current = { text: activeText, playing: playingNow };
      void playerSetDesktopLyric(activeText, playingNow);
    }
  }, [settings.playback.desktopLyrics, currentTrack, status, lines, position]);

  useEffect(() => {
    return () => {
      void playerSetDesktopLyric(null, false);
    };
  }, []);

  return null;
}
