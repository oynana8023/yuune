import React from 'react';
import type { PlayerLayoutProps } from './playerTypes';
import { PlayerLandscapeThemeView } from './PlayerThemes';

/** 横屏播放页入口：三套主题各有专属横屏布局，沉浸歌词模式自适应全宽。 */
export function PlayerLandscape(props: PlayerLayoutProps) {
  return <PlayerLandscapeThemeView {...props} />;
}
