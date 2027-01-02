import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';
import type { OriginLaunch } from '../core/import/originPlayback';
import type { PlaybackStatus, RepeatMode, Track } from '../core/types';

export interface NativeAudioFile {
  id: string;
  title: string;
  artist: string;
  album: string;
  albumId?: string;
  duration: number;
  uri: string;
  albumArtUri?: string;
  fileName?: string;
  dateAdded?: number;
  trackNumber?: number;
}

export interface NativePickedFile {
  name: string;
  content: string;
}

export interface NativeQueueItem {
  id: string;
  url: string;
  title: string;
  artist: string;
  album?: string;
  artwork?: string;
  headers?: Record<string, string> | null;
}

export interface NativeOriginLaunchResult {
  /** app：定向唤起官方 App；browser：网页 / 系统选择器；none：没有可响应的 Activity */
  mode: 'app' | 'browser' | 'none';
  installed: boolean;
  packageName: string;
  marketUri: string;
}

export interface NativeDownloadResult {
  uri: string;
  fileName: string;
  /** 展示用相对路径，如 Music/Yuune/歌手 - 歌名.mp3 */
  path: string;
  mime: string;
  size: number;
}

export interface NativePlaybackEvent {
  status: PlaybackStatus;
  index: number;
  position: number;
  duration: number;
  playing: boolean;
  buffering: boolean;
  /** 原生当前播放项的 mediaId（即 track.id），用于把原生队列下标映射回 App 全量队列。 */
  mediaId?: string | null;
  /** 播放失败时的可读原因（错误码 / HTTP 状态 / 超时等），由原生层透传。 */
  error?: string | null;
  /** 真正失败的曲目 id；用于忽略切歌瞬间迟到的旧错误事件。 */
  errorMediaId?: string | null;
}

interface YuuneNativeModule {
  scanAudio(): Promise<NativeAudioFile[]>;
  checkAudioPermission(): Promise<boolean>;
  requestAudioPermission(): Promise<boolean>;
  requestNotificationPermission(): Promise<boolean>;
  getDominantColor(uri: string): Promise<string | null>;
  pickPluginFile(): Promise<NativePickedFile | null>;
  pickBrandLogo(): Promise<string | null>;
  applyBrandLogo(kind: string, path: string | null): Promise<boolean>;
  pinBrandShortcut(): Promise<boolean>;
  clearBrandLogo(): Promise<boolean>;
  hideBrandSplash(): Promise<boolean>;
  haptic(kind: string): Promise<boolean>;
  yuuneLoad(
    pluginId: string,
    source: string,
    envJson: string,
  ): Promise<string>;
  yuuneInvoke(
    pluginId: string,
    method: string,
    argsJson: string,
  ): Promise<string>;
  musicFreeLoad(
    pluginId: string,
    source: string,
    envJson: string,
  ): Promise<string>;
  musicFreeInvoke(
    pluginId: string,
    method: string,
    argsJson: string,
  ): Promise<string>;
  storageGet(key: string): Promise<string | null>;
  storageSet(key: string, value: string): Promise<boolean>;
  storageRemove(key: string): Promise<boolean>;
  playQueue(
    items: NativeQueueItem[],
    startIndex: number,
    playWhenReady: boolean,
    startPositionMs: number,
  ): Promise<boolean>;
  pause(): Promise<boolean>;
  resume(): Promise<boolean>;
  seekTo(positionMs: number): Promise<boolean>;
  skipNext(): Promise<boolean>;
  skipPrevious(): Promise<boolean>;
  setRepeatMode(mode: RepeatMode): Promise<boolean>;
  setShuffle(enabled: boolean): Promise<boolean>;
  setVolume(volume: number): Promise<boolean>;
  getPlaybackState(): Promise<NativePlaybackEvent>;
  checkOverlayPermission(): Promise<boolean>;
  requestOverlayPermission(): Promise<boolean>;
  setDesktopLyric(text: string | null, playing: boolean): Promise<boolean>;
  insertNext(item: NativeQueueItem): Promise<boolean>;
  appendQueueItem(item: NativeQueueItem): Promise<boolean>;
  removeAt(index: number): Promise<boolean>;
  seekToIndex(index: number): Promise<boolean>;
  clearQueue(): Promise<boolean>;
  setNotificationTheme(theme: string): Promise<boolean>;
  setNotificationLiked(liked: boolean): Promise<boolean>;
  setSleepTimer(minutes: number): Promise<boolean>;
  readCrashLog(): Promise<string>;
  clearCrashLog(): Promise<boolean>;
  appendAppLog(level: string, tag: string, message: string): Promise<boolean>;
  copyToClipboard(text: string): Promise<boolean>;
  getClipboardText(): Promise<string>;
  getAppVersion(): Promise<{ versionName: string; versionCode: number }>;
  recordJsError(message: string, stack: string): Promise<boolean>;
  getDevicePerformanceTier(): Promise<DevicePerformanceTier>;
  openOriginPlayer(
    packageName: string,
    deepLink: string,
    webUrl: string,
    marketUri: string,
  ): Promise<NativeOriginLaunchResult>;
  downloadAudio(
    url: string,
    headersJson: string,
    fileName: string,
    title: string,
    artist: string,
    album: string,
  ): Promise<NativeDownloadResult>;
  deleteDownloadedFile(fileRef: string): Promise<boolean>;
  openMusicFolder(): Promise<boolean>;
  getUpdateApkStatus(
    version: string,
    variant: UpdateVariant,
  ): Promise<NativeUpdateApkStatus>;
  downloadUpdateApk(
    url: string,
    version: string,
    variant: UpdateVariant,
    sha256?: string,
  ): Promise<NativeUpdateDownloadResult>;
  installUpdateApk(
    version: string,
    variant: UpdateVariant,
  ): Promise<NativeUpdateInstallResult>;
  deleteUpdateApk(version: string, variant: UpdateVariant): Promise<boolean>;
  cleanupUpdateApks(currentVersion: string): Promise<number>;
  startMatchKeepAlive(title: string, text: string): Promise<boolean>;
  updateMatchKeepAlive(text: string): Promise<boolean>;
  stopMatchKeepAlive(): Promise<boolean>;
}

/** 应用内更新包类型：完整版 / 精简版 */
export type UpdateVariant = 'full' | 'lite';

/**
 * 设备性能档位。
 *
 * - high：高性能机，全量特效
 * - medium：普通机，适度减量
 * - low：低端机（低内存 / 内存等级紧张），大幅减量，避免 ANR 与 OOM 闪退
 */
export type DevicePerformanceTier = 'low' | 'medium' | 'high';

export const PLAYBACK_EVENT = 'YuunePlaybackState';
export const UI_EVENT = 'YuuneUiEvent';
export const UPDATE_PROGRESS_EVENT = 'YuuneUpdateProgress';

export interface NativeUpdateApkStatus {
  version: string;
  variant: UpdateVariant;
  partialSize: number;
  completeSize: number;
  complete: boolean;
  path: string;
}

export interface NativeUpdateDownloadResult {
  path: string;
  size: number;
  resumed: boolean;
}

export interface NativeUpdateInstallResult {
  status: 'installing' | 'permission' | 'signatureMismatch';
}

export interface UpdateProgressEvent {
  version: string;
  variant: UpdateVariant;
  received: number;
  total: number;
  phase: 'downloading' | 'done' | 'error';
  message?: string;
}

const native: YuuneNativeModule | undefined = (
  NativeModules as { YuuneNative?: YuuneNativeModule }
).YuuneNative;

export const isNativeAvailable = Boolean(native);

const IDLE_STATE: NativePlaybackEvent = {
  status: 'idle',
  index: -1,
  position: 0,
  duration: 0,
  playing: false,
  buffering: false,
};

let fallbackState: NativePlaybackEvent = { ...IDLE_STATE };
const fallbackMemory = new Map<string, string>();

function emitFallback(patch: Partial<NativePlaybackEvent>) {
  fallbackState = { ...fallbackState, ...patch };
  DeviceEventEmitter.emit(PLAYBACK_EVENT, fallbackState);
}

export async function scanAudio(): Promise<NativeAudioFile[]> {
  if (!native) {
    return [];
  }
  try {
    return await native.scanAudio();
  } catch {
    return [];
  }
}

export async function checkAudioPermission(): Promise<boolean> {
  if (!native) {
    return true;
  }
  try {
    return await native.checkAudioPermission();
  } catch {
    return false;
  }
}

export async function requestAudioPermission(): Promise<boolean> {
  if (!native) {
    return true;
  }
  try {
    return await native.requestAudioPermission();
  } catch {
    return false;
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (!native) {
    return true;
  }
  if (Platform.OS !== 'android') {
    return true;
  }
  try {
    return await native.requestNotificationPermission();
  } catch {
    return false;
  }
}

export async function getDominantColor(uri: string): Promise<string | null> {
  if (!native || !uri) {
    return null;
  }
  try {
    return await native.getDominantColor(uri);
  } catch {
    return null;
  }
}

export async function pickPluginFile(): Promise<NativePickedFile | null> {
  if (!native) {
    return null;
  }
  try {
    return await native.pickPluginFile();
  } catch (error) {
    throw new Error(
      error instanceof Error ? error.message : '读取插件文件失败',
    );
  }
}

/** 打开系统图片选择器挑选自定义 Logo，返回应用内保存后的文件路径（取消返回 null）。 */
export async function pickBrandLogo(): Promise<string | null> {
  if (!native || Platform.OS !== 'android') {
    return null;
  }
  try {
    return await native.pickBrandLogo();
  } catch (error) {
    throw new Error(
      error instanceof Error ? error.message : '读取 Logo 图片失败',
    );
  }
}

/** 把当前 Logo 选择同步给原生层（通知栏小图标 / 大图标 / 角标与图标缓存）。 */
export async function applyBrandLogo(
  kind: string,
  path: string | null,
): Promise<boolean> {
  if (!native || Platform.OS !== 'android') {
    return true;
  }
  try {
    return await native.applyBrandLogo(kind, path);
  } catch {
    return false;
  }
}

/** 把当前自定义 Logo 固定为桌面快捷方式（系统弹出确认框）。返回是否已发起请求。 */
export async function pinBrandShortcut(): Promise<boolean> {
  if (!native || Platform.OS !== 'android') {
    return false;
  }
  try {
    return await native.pinBrandShortcut();
  } catch {
    return false;
  }
}

/**
 * 轻触感反馈（走系统 View.performHapticFeedback，不需要额外权限，
 * 会遵守用户在系统里关闭触感反馈的设置）。
 */
export async function nativeHaptic(kind: string): Promise<boolean> {
  if (!native || Platform.OS !== 'android') {
    return false;
  }
  try {
    return await native.haptic(kind);
  } catch {
    return false;
  }
}

/** 首屏渲染完成：让原生层移除冷启动时的 Logo 过渡层。 */
export async function hideBrandSplash(): Promise<void> {
  if (!native || Platform.OS !== 'android') {
    return;
  }
  try {
    await native.hideBrandSplash();
  } catch {
    // 忽略：原生层有超时兜底，最迟数秒后自动移除
  }
}

/** 清空本地数据时恢复默认 Logo 并删除自定义图片文件。 */
export async function clearBrandLogo(): Promise<boolean> {
  if (!native || Platform.OS !== 'android') {
    return true;
  }
  try {
    return await native.clearBrandLogo();
  } catch {
    return false;
  }
}

export async function yuuneLoad(
  pluginId: string,
  source: string,
  envJson: string,
): Promise<string> {
  if (!native) {
    throw new Error('当前环境不支持予音原生音源运行时');
  }
  try {
    return await native.yuuneLoad(pluginId, source, envJson);
  } catch (error) {
    throw new Error(
      error instanceof Error && error.message
        ? error.message
        : '予音音源加载失败',
    );
  }
}

export async function yuuneInvoke(
  pluginId: string,
  method: string,
  argsJson: string,
): Promise<string> {
  if (!native) {
    throw new Error('当前环境不支持予音原生音源运行时');
  }
  try {
    return await native.yuuneInvoke(pluginId, method, argsJson);
  } catch (error) {
    throw new Error(
      error instanceof Error && error.message
        ? error.message
        : '予音音源调用失败',
    );
  }
}

export async function musicFreeLoad(
  pluginId: string,
  source: string,
  envJson: string,
): Promise<string> {
  if (!native) {
    throw new Error('当前环境不支持 MusicFree 插件运行时');
  }
  try {
    return await native.musicFreeLoad(pluginId, source, envJson);
  } catch (error) {
    throw new Error(
      error instanceof Error && error.message
        ? error.message
        : 'MusicFree 插件加载失败',
    );
  }
}

export async function musicFreeInvoke(
  pluginId: string,
  method: string,
  argsJson: string,
): Promise<string> {
  if (!native) {
    throw new Error('当前环境不支持 MusicFree 插件运行时');
  }
  try {
    return await native.musicFreeInvoke(pluginId, method, argsJson);
  } catch (error) {
    throw new Error(
      error instanceof Error && error.message
        ? error.message
        : 'MusicFree 插件调用失败',
    );
  }
}

export async function storageGet(key: string): Promise<string | null> {
  if (!native) {
    return fallbackMemory.get(key) ?? null;
  }
  try {
    return await native.storageGet(key);
  } catch {
    return fallbackMemory.get(key) ?? null;
  }
}

export async function storageSet(key: string, value: string): Promise<void> {
  fallbackMemory.set(key, value);
  if (!native) {
    return;
  }
  try {
    await native.storageSet(key, value);
  } catch {
    // 本地存储失败时仍保留内存副本，不阻塞交互
  }
}

export async function storageRemove(key: string): Promise<void> {
  fallbackMemory.delete(key);
  if (!native) {
    return;
  }
  try {
    await native.storageRemove(key);
  } catch {
    // 忽略清理异常
  }
}

export function toNativeQueueItem(track: Track): NativeQueueItem {
  const headers = track.headers;
  const normalizedHeaders =
    headers && Object.keys(headers).length > 0 ? headers : null;
  return {
    id: track.id,
    url: track.uri,
    title: track.title,
    artist: track.artist,
    album: track.album,
    artwork: track.artworkUri,
    headers: normalizedHeaders,
  };
}

export async function playerPlayQueue(
  tracks: Track[],
  startIndex: number,
  playWhenReady: boolean,
  startPositionMs = 0,
): Promise<void> {
  const items = tracks.map(toNativeQueueItem);
  const startPosition = Math.max(0, Math.round(startPositionMs));
  if (!native) {
    const track = tracks[startIndex];
    emitFallback({
      status: track ? (playWhenReady ? 'playing' : 'paused') : 'idle',
      index: track ? startIndex : -1,
      position: startPosition,
      duration: track?.duration ?? 0,
      playing: Boolean(track) && playWhenReady,
      buffering: false,
    });
    return;
  }
  try {
    await native.playQueue(items, startIndex, playWhenReady, startPosition);
  } catch (error) {
    emitFallback({ status: 'error' });
    throw error instanceof Error ? error : new Error('启动原生播放队列失败');
  }
}

export async function playerPause(): Promise<void> {
  if (!native) {
    emitFallback({ status: 'paused', playing: false });
    return;
  }
  try {
    await native.pause();
  } catch {
    // 忽略暂停异常
  }
}

export async function playerResume(): Promise<void> {
  if (!native) {
    emitFallback({ status: 'playing', playing: true });
    return;
  }
  try {
    await native.resume();
  } catch {
    // 忽略恢复异常
  }
}

export async function playerSeek(positionMs: number): Promise<void> {
  if (!native) {
    fallbackState = { ...fallbackState, position: positionMs };
    return;
  }
  try {
    await native.seekTo(Math.max(0, Math.round(positionMs)));
  } catch {
    // 忽略跳转异常
  }
}

export async function playerSkipNext(): Promise<void> {
  if (!native) {
    emitFallback({ index: fallbackState.index + 1 });
    return;
  }
  try {
    await native.skipNext();
  } catch {
    // 忽略切歌异常
  }
}

export async function playerSkipPrevious(): Promise<void> {
  if (!native) {
    emitFallback({ index: Math.max(0, fallbackState.index - 1) });
    return;
  }
  try {
    await native.skipPrevious();
  } catch {
    // 忽略切歌异常
  }
}

export async function playerSetRepeatMode(mode: RepeatMode): Promise<void> {
  if (!native) {
    return;
  }
  try {
    await native.setRepeatMode(mode);
  } catch {
    // 忽略模式设置异常
  }
}

export async function playerSetShuffle(enabled: boolean): Promise<void> {
  if (!native) {
    return;
  }
  try {
    await native.setShuffle(enabled);
  } catch {
    // 忽略随机模式异常
  }
}

/**
 * 设置睡眠定时（分钟），0 表示取消。
 * 计时在原生播放服务里跑，App 进后台也能到点停播。
 */
export async function playerSetSleepTimer(minutes: number): Promise<void> {
  if (!native) {
    return;
  }
  try {
    await native.setSleepTimer(Math.max(0, Math.round(minutes)));
  } catch {
    // 忽略定时设置异常
  }
}

export async function playerSetVolume(volume: number): Promise<void> {
  if (!native) {
    return;
  }
  try {
    await native.setVolume(Math.min(1, Math.max(0, volume)));
  } catch {
    // 忽略音量设置异常
  }
}

export async function playerGetState(): Promise<NativePlaybackEvent> {
  if (!native) {
    return fallbackState;
  }
  try {
    return await native.getPlaybackState();
  } catch {
    return fallbackState;
  }
}

export async function checkOverlayPermission(): Promise<boolean> {
  if (!native) {
    return true;
  }
  if (Platform.OS !== 'android') {
    return true;
  }
  try {
    return await native.checkOverlayPermission();
  } catch {
    return false;
  }
}

export async function requestOverlayPermission(): Promise<boolean> {
  if (!native) {
    return true;
  }
  if (Platform.OS !== 'android') {
    return true;
  }
  try {
    return await native.requestOverlayPermission();
  } catch {
    return false;
  }
}

export async function playerSetDesktopLyric(
  text: string | null,
  playing: boolean,
): Promise<boolean> {
  if (!native) {
    return false;
  }
  try {
    return await native.setDesktopLyric(text, playing);
  } catch {
    return false;
  }
}

export async function playerInsertNext(track: Track): Promise<void> {
  if (!native) {
    return;
  }
  try {
    await native.insertNext(toNativeQueueItem(track));
  } catch {
    // 忽略队列插入异常
  }
}

/**
 * 追加一首已解析曲目到原生队列末尾。
 * JS 侧只把「当前 + 后面几首已解析」的连续窗口交给原生，原生下标 = 窗口起点 + k，
 * 避免未解析的空 url 被原生跳过导致原生下标与 App 全量队列错位。
 */
export async function playerAppendQueueItem(track: Track): Promise<void> {
  if (!native) {
    return;
  }
  try {
    await native.appendQueueItem(toNativeQueueItem(track));
  } catch {
    // 追加失败不影响当前播放，后续切歌时会重新解析并重建窗口
  }
}

export async function playerRemoveAt(index: number): Promise<void> {
  if (!native) {
    return;
  }
  try {
    await native.removeAt(index);
  } catch {
    // 忽略队列移除异常
  }
}

export async function playerSeekToIndex(index: number): Promise<void> {
  if (!native) {
    emitFallback({
      index,
      position: 0,
      status: 'playing',
      playing: true,
    });
    return;
  }
  try {
    await native.seekToIndex(index);
  } catch {
    // 忽略队列跳转异常
  }
}

export async function playerClearQueue(): Promise<void> {
  if (!native) {
    emitFallback({
      status: 'idle',
      index: -1,
      position: 0,
      duration: 0,
      playing: false,
      buffering: false,
    });
    return;
  }
  try {
    await native.clearQueue();
  } catch {
    // 忽略清空队列异常
  }
}

export function subscribePlaybackState(
  listener: (event: NativePlaybackEvent) => void,
): { remove: () => void } {
  return DeviceEventEmitter.addListener(
    PLAYBACK_EVENT,
    (payload: NativePlaybackEvent) => listener(payload),
  );
}

export async function setNotificationTheme(theme: string): Promise<void> {
  if (!native) {
    return;
  }
  try {
    await native.setNotificationTheme(theme);
  } catch {
    // 忽略通知栏主题同步失败
  }
}

export async function setNotificationLiked(liked: boolean): Promise<void> {
  if (!native) {
    return;
  }
  try {
    await native.setNotificationLiked(liked);
  } catch {
    // 忽略通知栏收藏同步失败
  }
}

export function subscribeUiEvent(
  listener: (event: string) => void,
): { remove: () => void } {
  return DeviceEventEmitter.addListener(UI_EVENT, (event: string) =>
    listener(event),
  );
}

/** 写入一条运行日志（播放 / 解析 / 网络诊断），原生落盘到滚动日志文件。 */
export async function appendAppLog(
  level: string,
  tag: string,
  message: string,
): Promise<boolean> {
  if (!native) {
    return false;
  }
  try {
    return await native.appendAppLog(level, tag, message);
  } catch {
    return false;
  }
}

/**
 * 读取最近一次崩溃日志与运行日志（播放失败 / 音源解析 / 网络请求）。
 * 闪退只留下结果、不留原因，这里把崩溃现场（原生栈 / JS 栈 + 设备信息）取回来，
 * 用户复制出来就能定位到具体是哪个文件哪一行出的问题。
 */
export async function readCrashLog(): Promise<string> {
  if (!native) {
    return '';
  }
  try {
    return await native.readCrashLog();
  } catch {
    return '';
  }
}

/** 读取安装包版本号（versionName + versionCode），供设置页核对当前装的是哪个包。 */
export async function getAppVersion(): Promise<{
  versionName: string;
  versionCode: number;
}> {
  if (!native) {
    return { versionName: '', versionCode: 0 };
  }
  try {
    return await native.getAppVersion();
  } catch {
    return { versionName: '', versionCode: 0 };
  }
}

/** 读取系统剪贴板文本；原生不可用或读不到时返回空串。 */
export async function getClipboardText(): Promise<string> {
  if (!native) {
    return '';
  }
  try {
    return (await native.getClipboardText()) ?? '';
  } catch {
    return '';
  }
}

/** 把文本写入系统剪贴板。 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (!native) {
    return false;
  }
  try {
    return await native.copyToClipboard(text);
  } catch {
    return false;
  }
}

export async function clearCrashLog(): Promise<void> {
  if (!native) {
    return;
  }
  try {
    await native.clearCrashLog();
  } catch {
    // 忽略清理失败
  }
}

/** 把 JS 侧未捕获异常写入原生崩溃日志。 */
export async function recordJsError(
  message: string,
  stack: string,
): Promise<void> {
  if (!native) {
    return;
  }
  try {
    await native.recordJsError(message, stack);
  } catch {
    // 忽略写入失败
  }
}

/**
 * 查询设备性能档位，用于按设备能力分级渲染特效。
 *
 * 原生不可用（Web / 测试环境）时返回 medium，
 * 既不误伤体验，也不会让特效完全失控。
 */
export async function getDevicePerformanceTier(): Promise<DevicePerformanceTier> {
  if (!native) {
    return 'medium';
  }
  try {
    const tier = await native.getDevicePerformanceTier();
    if (tier === 'low' || tier === 'high' || tier === 'medium') {
      return tier;
    }
    return 'medium';
  } catch {
    return 'medium';
  }
}

/** 分级唤起导入来源的官方音乐 App 播放原曲。 */
export async function launchOriginPlayer(
  launch: OriginLaunch,
): Promise<NativeOriginLaunchResult> {
  if (!native) {
    return {
      mode: 'none',
      installed: false,
      packageName: launch.packageName,
      marketUri: launch.marketUri,
    };
  }
  try {
    return await native.openOriginPlayer(
      launch.packageName,
      launch.deepLink ?? '',
      launch.webUrl,
      launch.marketUri,
    );
  } catch {
    return {
      mode: 'none',
      installed: false,
      packageName: launch.packageName,
      marketUri: launch.marketUri,
    };
  }
}

/** 下载已匹配音频到 Music/Yuune 并登记到系统媒体库。 */
export async function downloadAudioFile(
  url: string,
  headers: Record<string, string> | undefined,
  fileName: string,
  title: string,
  artist: string,
  album: string,
): Promise<NativeDownloadResult> {
  if (!native) {
    throw new Error('当前环境不支持音频下载');
  }
  return native.downloadAudio(
    url,
    JSON.stringify(headers ?? {}),
    fileName,
    title,
    artist,
    album,
  );
}

/** 删除已下载音频。 */
export async function deleteDownloadedFile(fileRef: string): Promise<boolean> {
  if (!native) {
    return false;
  }
  try {
    return await native.deleteDownloadedFile(fileRef);
  } catch {
    return false;
  }
}

/** 跳转系统文件管理器定位到下载目录。 */
export async function openMusicFolder(): Promise<boolean> {
  if (!native) {
    return false;
  }
  try {
    return await native.openMusicFolder();
  } catch {
    return false;
  }
}

/** 查询某版本更新包的本地状态（半成品大小 / 是否完整）。 */
export async function getUpdateApkStatus(
  version: string,
  variant: UpdateVariant = 'full',
): Promise<NativeUpdateApkStatus | null> {
  if (!native) {
    return null;
  }
  try {
    return await native.getUpdateApkStatus(version, variant);
  } catch {
    return null;
  }
}

/** 后台断点续传下载更新 APK；失败保留半成品并返回 null。
 * sha256 为 Release 说明中的期望摘要：下载完成后先验完整性，不匹配直接报错丢弃。 */
export async function downloadUpdateApk(
  url: string,
  version: string,
  variant: UpdateVariant = 'full',
  sha256 = '',
): Promise<NativeUpdateDownloadResult | null> {
  if (!native) {
    return null;
  }
  try {
    return await native.downloadUpdateApk(url, version, variant, sha256);
  } catch {
    return null;
  }
}

/** 拉起系统安装器；无权限时跳转授权页并返回 'permission'；
 * 更新包签名证书与当前应用不一致时返回 'signatureMismatch'（需卸载重装）。 */
export async function installUpdateApk(
  version: string,
  variant: UpdateVariant = 'full',
): Promise<'installing' | 'permission' | 'signatureMismatch' | 'failed'> {
  if (!native) {
    return 'failed';
  }
  try {
    const result = await native.installUpdateApk(version, variant);
    return result.status;
  } catch {
    return 'failed';
  }
}

/** 删除某版本的更新包文件。 */
export async function deleteUpdateApk(
  version: string,
  variant: UpdateVariant = 'full',
): Promise<boolean> {
  if (!native) {
    return false;
  }
  try {
    return await native.deleteUpdateApk(version, variant);
  } catch {
    return false;
  }
}

/** 清理已安装 / 过期版本的更新包，返回删除数量。 */
export async function cleanupUpdateApks(
  currentVersion: string,
): Promise<number> {
  if (!native) {
    return 0;
  }
  try {
    return await native.cleanupUpdateApks(currentVersion);
  } catch {
    return 0;
  }
}

/** 后台匹配保活：启动前台服务 + 局部 WakeLock，保证熄屏 / 切后台仍继续匹配。 */
export async function startMatchKeepAlive(
  title: string,
  text: string,
): Promise<boolean> {
  if (!native) {
    return false;
  }
  try {
    return await native.startMatchKeepAlive(title, text);
  } catch {
    return false;
  }
}

/** 更新保活通知上的匹配进度文案。 */
export async function updateMatchKeepAlive(text: string): Promise<boolean> {
  if (!native) {
    return false;
  }
  try {
    return await native.updateMatchKeepAlive(text);
  } catch {
    return false;
  }
}

/** 停止匹配保活前台服务并释放 WakeLock。 */
export async function stopMatchKeepAlive(): Promise<boolean> {
  if (!native) {
    return false;
  }
  try {
    return await native.stopMatchKeepAlive();
  } catch {
    return false;
  }
}

/** 订阅更新包下载进度（原生产事件）。 */
export function subscribeUpdateProgress(
  listener: (event: UpdateProgressEvent) => void,
): { remove: () => void } {
  return DeviceEventEmitter.addListener(
    UPDATE_PROGRESS_EVENT,
    (payload: UpdateProgressEvent) => listener(payload),
  );
}
