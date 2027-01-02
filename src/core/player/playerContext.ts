import { createContext, useContext } from 'react';
import type { PlaybackStatus, RepeatMode, Track } from '../types';

export interface SleepTimerState {
  minutes: number;
  endsAt: number;
}

export interface PlayerContextValue {
  queue: Track[];
  currentIndex: number;
  currentTrack: Track | null;
  status: PlaybackStatus;
  repeat: RepeatMode;
  shuffle: boolean;
  notice: string | null;
  sleepTimer: SleepTimerState | null;
  sleepRemainingMs: number;
  playTracks: (tracks: Track[], startIndex?: number) => Promise<void>;
  playTrack: (track: Track, contextTracks?: Track[]) => Promise<void>;
  togglePlay: () => Promise<void>;
  next: () => Promise<void>;
  previous: () => Promise<void>;
  seek: (positionMs: number) => Promise<void>;
  cycleRepeat: () => void;
  toggleShuffle: () => void;
  playNext: (track: Track) => Promise<void>;
  removeFromQueue: (index: number) => Promise<void>;
  jumpTo: (index: number) => Promise<void>;
  replaceCurrentTrack: (track: Track) => Promise<void>;
  startSleepTimer: (minutes: number) => void;
  cancelSleepTimer: () => void;
  dismissNotice: () => void;
  showNotice: (message: string) => void;
  resetPlayer: () => Promise<void>;
}

export interface PlayerProgressValue {
  position: number;
  duration: number;
}

export const PlayerContext = createContext<PlayerContextValue | null>(null);
export const PlayerProgressContext = createContext<PlayerProgressValue | null>(null);

export function usePlayer(): PlayerContextValue {
  const context = useContext(PlayerContext);
  if (!context) {
    throw new Error('usePlayer 必须在 PlayerProvider 内使用');
  }
  return context;
}

/** 单独订阅播放进度，避免 500ms 进度刷新触发整个页面树重渲染。 */
export function usePlayerProgress(): PlayerProgressValue {
  const context = useContext(PlayerProgressContext);
  if (!context) {
    throw new Error('usePlayerProgress 必须在 PlayerProvider 内使用');
  }
  return context;
}
