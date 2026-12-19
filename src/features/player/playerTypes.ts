import type { SleepTimerState } from '../../core/player/PlayerProvider';
import type {
  LyricLine,
  PlaybackStatus,
  PlayerLayout,
  RepeatMode,
  Track,
} from '../../core/types';

export interface PlayerLayoutProps {
  track: Track;
  status: PlaybackStatus;
  position: number;
  duration: number;
  repeat: RepeatMode;
  shuffle: boolean;
  isFavorite: boolean;
  layout: PlayerLayout;
  lines: LyricLine[];
  activeLineIndex: number;
  lyricsLoading: boolean;
  sleepTimer: SleepTimerState | null;
  sleepRemainingMs: number;
  insetTop: number;
  insetBottom: number;
  onClose: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onSeek: (ms: number) => void;
  onCycleRepeat: () => void;
  onToggleShuffle: () => void;
  onToggleFavorite: () => void;
  onCycleLayout: () => void;
  onOpenLyrics: () => void;
  onOpenQueue: () => void;
  onOpenSleep: () => void;
  onOpenSource: () => void;
}
