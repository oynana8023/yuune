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
  /** 沉浸歌词模式：隐藏底部动作坞、收起按钮改为退出歌词模式 */
  lyricsFocus: boolean;
  lines: LyricLine[];
  activeLineIndex: number;
  lyricsLoading: boolean;
  lyricsSearching: boolean;
  lyricColor: string | null;
  lyricScale: number;
  lyricDelayMs: number;
  sleepTimer: SleepTimerState | null;
  sleepRemainingMs: number;
  insetTop: number;
  insetBottom: number;
  onClose: () => void;
  onExitLyricsFocus: () => void;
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
  onOpenMore: () => void;
  onSearchLyrics: () => void;
}
