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
  /** 歌名大小缩放（v0.31，0.8~1.4），作用于横竖屏歌名字号 */
  titleScale: number;
  /** 封面背景模糊半径（v0.31.2，0~48），用户可在播放页手动调节；0 表示不模糊 */
  ambientBlur: number;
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
  onToggleFavorite: () => void;
  onCycleLayout: () => void;
  onOpenMore: () => void;
  onSearchLyrics: () => void;
}
