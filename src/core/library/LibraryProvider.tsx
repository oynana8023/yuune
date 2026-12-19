import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  checkAudioPermission,
  requestAudioPermission,
  requestNotificationPermission,
  scanAudio,
  type NativeAudioFile,
} from '../../native/bridge';
import { clearStoredData, loadJSON, saveJSON, STORAGE_KEYS } from '../storage';
import { MAX_HISTORY, buildRecap, type RecapSummary } from '../stats/recap';
import type { PlayEvent, Playlist, Track } from '../types';

interface LibraryData {
  favorites: Track[];
  playlists: Playlist[];
}

interface StatsData {
  history: PlayEvent[];
  recentTracks: Track[];
}

const MAX_RECENT_TRACKS = 50;

function isValidTrack(value: unknown): value is Track {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const track = value as Partial<Track>;
  return (
    typeof track.id === 'string' &&
    typeof track.title === 'string' &&
    typeof track.uri === 'string' &&
    (track.source === 'local' || track.source === 'plugin')
  );
}

function toTrack(file: NativeAudioFile): Track {
  return {
    id: `local:${file.id}`,
    source: 'local',
    title: file.title || '未知歌曲',
    artist: file.artist || '未知歌手',
    album: file.album || '未知专辑',
    duration: file.duration > 0 ? file.duration : 0,
    uri: file.uri,
    artworkUri: file.albumArtUri,
    dateAdded: file.dateAdded,
    trackNumber: file.trackNumber,
  };
}

interface LibraryContextValue {
  ready: boolean;
  tracks: Track[];
  scanning: boolean;
  permissionGranted: boolean | null;
  favorites: Track[];
  playlists: Playlist[];
  history: PlayEvent[];
  recentTracks: Track[];
  recap: RecapSummary;
  refreshLibrary: (askPermission?: boolean) => Promise<boolean>;
  searchLocal: (keyword: string) => Track[];
  isFavorite: (trackId: string) => boolean;
  toggleFavorite: (track: Track) => void;
  createPlaylist: (name: string) => Playlist | null;
  renamePlaylist: (playlistId: string, name: string) => void;
  deletePlaylist: (playlistId: string) => void;
  addToPlaylist: (playlistId: string, track: Track) => void;
  removeFromPlaylist: (playlistId: string, trackId: string) => void;
  recordPlay: (track: Track) => void;
  resetUserData: () => Promise<void>;
}

const LibraryContext = createContext<LibraryContextValue | null>(null);

export function LibraryProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [scanning, setScanning] = useState(false);
  const [permissionGranted, setPermissionGranted] = useState<boolean | null>(
    null,
  );
  const [favorites, setFavorites] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [history, setHistory] = useState<PlayEvent[]>([]);
  const [recentTracks, setRecentTracks] = useState<Track[]>([]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [library, stats] = await Promise.all([
        loadJSON<Partial<LibraryData>>(STORAGE_KEYS.library, {}),
        loadJSON<Partial<StatsData>>(STORAGE_KEYS.stats, {}),
      ]);
      if (!alive) {
        return;
      }
      setFavorites(
        Array.isArray(library.favorites)
          ? library.favorites.filter(isValidTrack)
          : [],
      );
      setPlaylists(
        Array.isArray(library.playlists)
          ? library.playlists.filter(
              item =>
                Boolean(item) &&
                typeof item.id === 'string' &&
                typeof item.name === 'string' &&
                Array.isArray(item.tracks),
            )
          : [],
      );
      setHistory(
        Array.isArray(stats.history)
          ? stats.history.filter(
              item =>
                Boolean(item) &&
                typeof item.trackId === 'string' &&
                typeof item.playedAt === 'number',
            )
          : [],
      );
      setRecentTracks(
        Array.isArray(stats.recentTracks)
          ? stats.recentTracks.filter(isValidTrack)
          : [],
      );
      setReady(true);
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!ready) {
      return;
    }
    saveJSON(STORAGE_KEYS.library, { favorites, playlists });
  }, [ready, favorites, playlists]);

  useEffect(() => {
    if (!ready) {
      return;
    }
    saveJSON(STORAGE_KEYS.stats, { history, recentTracks });
  }, [ready, history, recentTracks]);

  const refreshLibrary = useCallback(
    async (askPermission = false): Promise<boolean> => {
      setScanning(true);
      try {
        let granted = await checkAudioPermission();
        if (!granted && askPermission) {
          granted = await requestAudioPermission();
        }
        setPermissionGranted(granted);
        if (!granted) {
          return false;
        }
        if (askPermission) {
          void requestNotificationPermission();
        }
        const files = await scanAudio();
        const mapped = files
          .map(toTrack)
          .sort((a, b) => (b.dateAdded ?? 0) - (a.dateAdded ?? 0));
        setTracks(mapped);
        return true;
      } finally {
        setScanning(false);
      }
    },
    [],
  );

  useEffect(() => {
    void refreshLibrary(false);
  }, [refreshLibrary]);

  const searchLocal = useCallback(
    (keyword: string): Track[] => {
      const query = keyword.trim().toLowerCase();
      if (!query) {
        return [];
      }
      return tracks.filter(
        track =>
          track.title.toLowerCase().includes(query) ||
          track.artist.toLowerCase().includes(query) ||
          track.album.toLowerCase().includes(query),
      );
    },
    [tracks],
  );

  const isFavorite = useCallback(
    (trackId: string) => favorites.some(track => track.id === trackId),
    [favorites],
  );

  const toggleFavorite = useCallback((track: Track) => {
    setFavorites(prev =>
      prev.some(item => item.id === track.id)
        ? prev.filter(item => item.id !== track.id)
        : [track, ...prev],
    );
  }, []);

  const createPlaylist = useCallback((name: string): Playlist | null => {
    const trimmed = name.trim();
    if (!trimmed) {
      return null;
    }
    const now = Date.now();
    const playlist: Playlist = {
      id: `playlist-${now}-${Math.floor(Math.random() * 1000)}`,
      name: trimmed,
      tracks: [],
      createdAt: now,
      updatedAt: now,
    };
    setPlaylists(prev => [...prev, playlist]);
    return playlist;
  }, []);

  const renamePlaylist = useCallback((playlistId: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) {
      return;
    }
    setPlaylists(prev =>
      prev.map(item =>
        item.id === playlistId
          ? { ...item, name: trimmed, updatedAt: Date.now() }
          : item,
      ),
    );
  }, []);

  const deletePlaylist = useCallback((playlistId: string) => {
    setPlaylists(prev => prev.filter(item => item.id !== playlistId));
  }, []);

  const addToPlaylist = useCallback((playlistId: string, track: Track) => {
    setPlaylists(prev =>
      prev.map(item => {
        if (item.id !== playlistId) {
          return item;
        }
        if (item.tracks.some(existing => existing.id === track.id)) {
          return item;
        }
        return {
          ...item,
          tracks: [...item.tracks, track],
          updatedAt: Date.now(),
        };
      }),
    );
  }, []);

  const removeFromPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      setPlaylists(prev =>
        prev.map(item =>
          item.id === playlistId
            ? {
                ...item,
                tracks: item.tracks.filter(track => track.id !== trackId),
                updatedAt: Date.now(),
              }
            : item,
        ),
      );
    },
    [],
  );

  const recordPlay = useCallback((track: Track) => {
    const event: PlayEvent = {
      trackId: track.id,
      title: track.title,
      artist: track.artist,
      album: track.album,
      playedAt: Date.now(),
      durationMs: track.duration > 0 ? track.duration : 0,
    };
    setHistory(prev => [event, ...prev].slice(0, MAX_HISTORY));
    setRecentTracks(prev =>
      [track, ...prev.filter(item => item.id !== track.id)].slice(
        0,
        MAX_RECENT_TRACKS,
      ),
    );
  }, []);

  const resetUserData = useCallback(async () => {
    await clearStoredData();
    setFavorites([]);
    setPlaylists([]);
    setHistory([]);
    setRecentTracks([]);
  }, []);

  const recap = useMemo(() => buildRecap(history), [history]);

  const value = useMemo<LibraryContextValue>(
    () => ({
      ready,
      tracks,
      scanning,
      permissionGranted,
      favorites,
      playlists,
      history,
      recentTracks,
      recap,
      refreshLibrary,
      searchLocal,
      isFavorite,
      toggleFavorite,
      createPlaylist,
      renamePlaylist,
      deletePlaylist,
      addToPlaylist,
      removeFromPlaylist,
      recordPlay,
      resetUserData,
    }),
    [
      ready,
      tracks,
      scanning,
      permissionGranted,
      favorites,
      playlists,
      history,
      recentTracks,
      recap,
      refreshLibrary,
      searchLocal,
      isFavorite,
      toggleFavorite,
      createPlaylist,
      renamePlaylist,
      deletePlaylist,
      addToPlaylist,
      removeFromPlaylist,
      recordPlay,
      resetUserData,
    ],
  );

  return (
    <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>
  );
}

export function useLibrary(): LibraryContextValue {
  const context = useContext(LibraryContext);
  if (!context) {
    throw new Error('useLibrary 必须在 LibraryProvider 内使用');
  }
  return context;
}
