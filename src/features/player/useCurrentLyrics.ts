import { useCallback, useEffect, useRef, useState } from 'react';
import { parseLrc } from '../../core/lyrics';
import {
  getLyricBinding,
  loadLyricBindings,
  subscribeLyricBindings,
  type LyricBinding,
} from '../../core/lyrics/lyricBindings';
import { findBestLyricVersion } from '../../core/lyrics/lyricPlatforms';
import { usePlayer } from '../../core/player/PlayerProvider';
import { usePlugins } from '../../core/plugins/PluginProvider';
import type { LyricLine, Track } from '../../core/types';

const lyricCache = new Map<string, LyricLine[]>();

/** 自动匹配优先走网易云 / 酷狗 / QQ 正规歌词平台，失败再回退音源插件。 */
async function resolveAutoLyrics(
  track: Track,
  force: boolean,
  fetchLyrics: (track: Track) => Promise<string>,
  searchLyricsAcrossPlugins: (track: Track) => Promise<string>,
): Promise<string> {
  try {
    const best = await findBestLyricVersion(track);
    if (best?.lrc) {
      return best.lrc;
    }
  } catch {
    // 正规平台不可用时回退到音源插件
  }
  return force
    ? searchLyricsAcrossPlugins(track)
    : fetchLyrics(track);
}

export interface CurrentLyricsState {
  lines: LyricLine[];
  loading: boolean;
  searching: boolean;
  hasLyrics: boolean;
  /** 当前曲目是否关联了手动选择的歌词版本 */
  binding: LyricBinding | null;
  /** 重新按音源顺序自动匹配 */
  searchLyrics: () => Promise<boolean>;
  /** 应用一个手动关联的歌词版本 */
  applyBinding: (binding: LyricBinding) => void;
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
  const [bindingTick, setBindingTick] = useState(0);
  const searchTokenRef = useRef(0);

  const trackId = currentTrack?.id ?? null;

  useEffect(() => {
    void loadLyricBindings().then(() => setBindingTick(tick => tick + 1));
    return subscribeLyricBindings(() => setBindingTick(tick => tick + 1));
  }, []);

  const binding = trackId ? getLyricBinding(trackId) : null;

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

    // 优先使用用户手动关联的歌词版本
    const manual = getLyricBinding(track.id);
    if (manual) {
      const parsed = parseLrc(manual.lrc);
      setLines(parsed);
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
    resolveAutoLyrics(track, false, fetchLyrics, searchLyricsAcrossPlugins)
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
    // bindingTick 变化时重新读取绑定，切歌时重新取词
  }, [
    currentTrack,
    fetchLyrics,
    searchLyricsAcrossPlugins,
    cacheRevision,
    bindingTick,
  ]);

  const search = useCallback(async (): Promise<boolean> => {
    const track = currentTrack;
    if (!track) {
      return false;
    }
    const token = searchTokenRef.current + 1;
    searchTokenRef.current = token;
    setSearching(true);
    try {
      const lrc = await resolveAutoLyrics(
        track,
        true,
        fetchLyrics,
        searchLyricsAcrossPlugins,
      );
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
  }, [
    cacheRevision,
    currentTrack,
    fetchLyrics,
    searchLyricsAcrossPlugins,
    trackId,
  ]);

  const applyBinding = useCallback((next: LyricBinding) => {
    setLines(parseLrc(next.lrc));
    setLoading(false);
    setSearching(false);
  }, []);

  return {
    lines,
    loading,
    searching,
    hasLyrics: lines.length > 0,
    binding,
    searchLyrics: search,
    applyBinding,
  };
}
