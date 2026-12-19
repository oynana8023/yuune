import { useCallback, useEffect, useRef, useState } from 'react';
import { parseLrc } from '../../core/lyrics';
import { usePlayer } from '../../core/player/PlayerProvider';
import { usePlugins } from '../../core/plugins/PluginProvider';
import type { LyricLine } from '../../core/types';

const lyricCache = new Map<string, LyricLine[]>();

export interface CurrentLyricsState {
  lines: LyricLine[];
  loading: boolean;
  searching: boolean;
  hasLyrics: boolean;
  searchLyrics: () => Promise<boolean>;
}

/** 获取当前曲目的歌词（带内存缓存），并支持手动按音源顺序搜索匹配。 */
export function useCurrentLyrics(): CurrentLyricsState {
  const { currentTrack } = usePlayer();
  const {
    fetchLyrics,
    searchLyrics: searchLyricsAcrossPlugins,
    cacheRevision,
  } = usePlugins();
  const [lines, setLines] = useState<LyricLine[]>([]);
  const [loading, setLoading] = useState(false);
  const [searching, setSearching] = useState(false);
  const searchTokenRef = useRef(0);

  const trackId = currentTrack?.id ?? null;

  useEffect(() => {
    let alive = true;
    const track = currentTrack;
    searchTokenRef.current += 1;
    setSearching(false);
    if (!track) {
      setLines([]);
      setLoading(false);
      return;
    }
    const cacheKey = `${cacheRevision}:${track.id}`;
    const cached = lyricCache.get(cacheKey);
    if (cached) {
      setLines(cached);
      setLoading(false);
      return;
    }
    setLines([]);
    setLoading(true);
    fetchLyrics(track)
      .then(lrc => {
        const parsed = parseLrc(lrc);
        if (lyricCache.size > 240) {
          lyricCache.clear();
        }
        lyricCache.set(cacheKey, parsed);
        if (alive) {
          setLines(parsed);
          setLoading(false);
        }
      })
      .catch(() => {
        if (alive) {
          setLines([]);
          setLoading(false);
        }
      });
    return () => {
      alive = false;
    };
  }, [currentTrack, fetchLyrics, cacheRevision]);

  const search = useCallback(async (): Promise<boolean> => {
    const track = currentTrack;
    if (!track) {
      return false;
    }
    const token = searchTokenRef.current + 1;
    searchTokenRef.current = token;
    setSearching(true);
    try {
      const lrc = await searchLyricsAcrossPlugins(track);
      const parsed = parseLrc(lrc);
      const cacheKey = `${cacheRevision}:${track.id}`;
      if (lyricCache.size > 240) {
        lyricCache.clear();
      }
      lyricCache.set(cacheKey, parsed);
      if (searchTokenRef.current === token && trackId === track.id) {
        setLines(parsed);
        setLoading(false);
      }
      return parsed.length > 0;
    } catch {
      return false;
    } finally {
      if (searchTokenRef.current === token) {
        setSearching(false);
      }
    }
  }, [cacheRevision, currentTrack, searchLyricsAcrossPlugins, trackId]);

  return {
    lines,
    loading,
    searching,
    hasLyrics: lines.length > 0,
    searchLyrics: search,
  };
}
