import React from 'react';
import type { PlayerLayoutProps } from './playerTypes';
import { PlayerThemeView } from './PlayerThemes';

/** 竖屏播放页入口：按当前布局渲染极简 / 封面 / 液态玻璃三种主题。 */
export function PlayerPortrait(props: PlayerLayoutProps) {
  return <PlayerThemeView {...props} />;
}
