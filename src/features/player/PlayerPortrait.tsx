import React from 'react';
import type { PlayerLayoutProps } from './playerTypes';
import { PlayerStageView } from './PlayerStageThemes';

/** 竖屏播放页入口：清透 / 液态玻璃 / 封面 / 圆盘四套歌词主题。 */
export function PlayerPortrait(props: PlayerLayoutProps) {
  return <PlayerStageView {...props} />;
}
