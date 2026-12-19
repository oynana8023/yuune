import React from 'react';
import type { PlayerLayoutProps } from './playerTypes';
import { PlayerStageLandscapeView } from './PlayerStageThemes';

/** 横屏播放页入口：与竖屏共用四套歌词主题，内部自适应横屏排版。 */
export function PlayerLandscape(props: PlayerLayoutProps) {
  return <PlayerStageLandscapeView {...props} />;
}
