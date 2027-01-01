/**
 * 原平台兜底播放的 JS 侧入口：先暂停予音自身播放，再分级唤起官方 App。
 * 唤起结果交给 UI 层展示提示，避免两个 App 同时出声。
 */
import { Linking } from 'react-native';
import { launchOriginPlayer, playerPause } from '../../native/bridge';
import type { Track } from '../types';
import { buildOriginLaunch, type OriginLaunch } from './originPlayback';

export interface OriginPlayResult {
  launch: OriginLaunch;
  mode: 'app' | 'browser' | 'none';
  installed: boolean;
  notice: string;
}

export async function playTrackInOriginApp(
  track: Track,
): Promise<OriginPlayResult | null> {
  const launch = buildOriginLaunch(track);
  if (!launch) {
    return null;
  }
  // 先停掉予音的 ExoPlayer，避免跳转后两个 App 叠音
  await playerPause();
  let result = await launchOriginPlayer(launch);
  if (result.mode === 'none') {
    try {
      await Linking.openURL(launch.webUrl);
      result = { ...result, mode: 'browser' };
    } catch {
      // 系统确实没有可处理原曲页面的组件
    }
  }
  let notice: string;
  if (result.mode === 'app') {
    notice = `已用${launch.label}打开`;
  } else if (result.mode === 'browser') {
    notice = result.installed
      ? `已打开${launch.label}歌曲页`
      : `本机未安装${launch.label}，已打开网页版`;
  } else {
    notice = `无法唤起${launch.label}，请手动打开原页面`;
  }
  return {
    launch,
    mode: result.mode,
    installed: result.installed,
    notice,
  };
}
