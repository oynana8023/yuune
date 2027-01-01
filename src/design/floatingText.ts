import { withAlpha } from './color';

/**
 * 透明悬浮文字的柔光投影。
 * 页面入口、底栏、迷你播放条统一不铺底色容器，仅靠与明暗相反方向的柔光投影
 * 在复杂背景插画上保持文字可读。
 */
export function floatingText(mode: 'light' | 'dark') {
  return {
    textShadowColor: withAlpha(
      mode === 'dark' ? '#000000' : '#FFFFFF',
      mode === 'dark' ? 0.65 : 0.85,
    ),
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  };
}

/** 透明悬浮图标的柔光投影（RN View 阴影，用于返回键等纯图标控件） */
export function floatingIcon(mode: 'light' | 'dark') {
  return {
    shadowColor: withAlpha(
      mode === 'dark' ? '#000000' : '#FFFFFF',
      mode === 'dark' ? 0.65 : 0.85,
    ),
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 1 },
    elevation: 0,
  };
}
