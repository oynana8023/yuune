import { useEffect, useRef } from 'react';
import { useLibrary } from '../../core/library/LibraryProvider';
import { usePlayer, usePlayerProgress } from '../../core/player/PlayerProvider';
import { useSettings } from '../../core/settings/SettingsProvider';
import { findActiveLineIndex } from '../../core/lyrics';
import { seedAccent } from '../../design/color';
import { useTheme } from '../../design/theme';
import {
  getDominantColor,
  playerSetDesktopLyric,
  setNotificationLiked,
  setNotificationTheme,
  subscribeUiEvent,
} from '../../native/bridge';
import { useNavigation } from '../navigation/NavigationProvider';
import { useCurrentLyrics } from './useCurrentLyrics';
import { useLyricOffset } from './useLyricOffset';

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
  const { offsetMs } = useLyricOffset(currentTrack?.id);
  const { favorites, toggleFavorite } = useLibrary();
  const navigation = useNavigation();
  const lastDesktopRef = useRef<{ text: string; playing: boolean } | null>(
    null,
  );
  const uiRef = useRef({ currentTrack, favorites, toggleFavorite, navigation });
  uiRef.current = { currentTrack, favorites, toggleFavorite, navigation };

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
    // 与播放页一致：使用当前曲目自己的偏移，保证桌面歌词和页内歌词同步
    const index =
      lines.length > 0
        ? findActiveLineIndex(lines, Math.max(0, position - offsetMs))
        : -1;
    const activeText =
      index >= 0 && lines[index]?.text.trim()
        ? lines[index].text.trim()
        : `♪ ${track.title}`;
    const prev = lastDesktopRef.current;
    if (!prev || prev.text !== activeText || prev.playing !== playingNow) {
      lastDesktopRef.current = { text: activeText, playing: playingNow };
      void playerSetDesktopLyric(activeText, playingNow);
    }
  }, [
    settings.playback.desktopLyrics,
    currentTrack,
    status,
    lines,
    position,
    offsetMs,
  ]);

  useEffect(() => {
    void setNotificationTheme(settings.appearance.backdropTheme);
  }, [settings.appearance.backdropTheme]);

  useEffect(() => {
    const liked = Boolean(
      currentTrack && favorites.some(item => item.id === currentTrack.id),
    );
    void setNotificationLiked(liked);
  }, [currentTrack, favorites]);

  useEffect(() => {
    const sub = subscribeUiEvent(event => {
      const ref = uiRef.current;
      if (event === 'like' && ref.currentTrack) {
        ref.toggleFavorite(ref.currentTrack);
      } else if (event === 'lyrics' && ref.currentTrack) {
        if (ref.navigation.current?.name !== 'player') {
          ref.navigation.push({ name: 'player' });
        }
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    return () => {
      void playerSetDesktopLyric(null, false);
    };
  }, []);

  return null;
}
