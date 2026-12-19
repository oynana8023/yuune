import { useEffect, useState } from 'react';
import { parseLrc } from '../../core/lyrics';
import { usePlayer } from '../../core/player/PlayerProvider';
import { usePlugins } from '../../core/plugins/PluginProvider';
import type { LyricLine } from '../../core/types';

const lyricCache = new Map<string, LyricLine[]>();

export interface CurrentLyricsState {
  lines: LyricLine[];
  loading: boolean;
  hasLyrics: boolean;
}

/** 获取当前曲目的歌词（来自插件能力，带内存缓存）。 */
export function useCurrentLyrics(): CurrentLyricsState {
  const { currentTrack } = usePlayer();
  const { fetchLyrics, cacheRevision } = usePlugins();
  const [lines, setLines] = useState<LyricLine[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let alive = true;
    const track = currentTrack;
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

  return { lines, loading, hasLyrics: lines.length > 0 };
}
