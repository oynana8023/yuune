import { useCallback, useEffect, useSyncExternalStore } from 'react';
import {
  getLyricOffset,
  loadLyricOffsets,
  setLyricOffset,
  subscribeLyricOffsets,
} from '../../core/lyrics/lyricOffsets';

export interface LyricOffsetControls {
  /** 当前曲目的歌词偏移（毫秒）；未设置时为 0。 */
  offsetMs: number;
  /** 设置当前曲目的偏移（自动按 ±5s 夹取，传 0 归零）。 */
  setOffset: (ms: number) => void;
}

/**
 * 读取并修改「当前歌曲」的歌词偏移。
 * 偏移按曲目 id 分别存储，切换歌曲后互不影响；
 * 磁盘加载完成后会自动触发一次重渲染。
 */
export function useLyricOffset(
  trackId: string | null | undefined,
): LyricOffsetControls {
  const offsetMs = useSyncExternalStore(
    subscribeLyricOffsets,
    () => getLyricOffset(trackId),
    () => 0,
  );

  useEffect(() => {
    void loadLyricOffsets();
  }, []);

  const setOffset = useCallback(
    (ms: number) => {
      if (!trackId) {
        return;
      }
      void setLyricOffset(trackId, ms);
    },
    [trackId],
  );

  return { offsetMs, setOffset };
}
