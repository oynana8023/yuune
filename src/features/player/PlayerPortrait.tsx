import React from 'react';
import type { PlayerLayoutProps } from './playerTypes';
import { PlayerStageView } from './PlayerStageThemes';

/** 竖屏播放页入口：四套独立舞台，仅用于竖屏系统。 */
export function PlayerPortrait(props: PlayerLayoutProps) {
  return <PlayerStageView {...props} />;
}
