import type { SleepTimerState } from '../../core/player/PlayerProvider';
import type { LandscapeLayout } from '../../core/settings/SettingsProvider';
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
  /** 竖屏沉浸模式顶栏与播控是否可见（由播放页自动隐藏 / 点击唤出，缺省可见） */
  immersiveChromeVisible?: boolean;
  /** 竖屏沉浸模式点击歌词区空白处，切换顶栏与播控显隐 */
  onToggleImmersiveChrome?: () => void;
  /** 横屏布局偏好（设置页可选） */
  landscapeLayout: LandscapeLayout;
  /** 横屏歌名是否叠在封面底部渐变上 */
  landscapeTitleOnCover: boolean;
  /** 全量播放队列与当前下标（横屏待播列表 / 三栏右栏使用） */
  queue: Track[];
  currentIndex: number;
  /** 当前曲目来源标签（如「Bilibili 4.4.0」或「本地音乐」） */
  sourceLabel: string;
  /** 横屏抽屉是否展开（展开时禁用手势切歌） */
  drawerOpen: boolean;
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
  /** 横屏刘海 / 侧边导航栏占用的安全区宽度 */
  insetLeft: number;
  insetRight: number;
  onClose: () => void;
  onExitLyricsFocus: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onSeek: (ms: number) => void;
  onToggleFavorite: () => void;
  onCycleLayout: () => void;
  onOpenMore: () => void;
  onDownload?: () => void;
  onSearchLyrics: () => void;
  onJumpTo: (index: number) => void;
  onOpenQueue: () => void;
  onToggleDrawer: () => void;
  onCloseDrawer: () => void;
  onSearchArtist: (artist: string) => void;
}
