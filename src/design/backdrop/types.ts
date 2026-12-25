/** 背景场景的矢量图层数据格式（与 tools/record-scenes.js 的输出对应） */

export type GradientStop = [offset: number, color: string, opacity: number];

export interface LinearFill {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stops: GradientStop[];
}

export interface RadialFill {
  stops: GradientStop[];
}

export interface PathNode {
  t: 'p';
  d: string;
  /** 纯色填充 */
  f?: string;
  /** 线性渐变填充（按图形包围盒百分比） */
  fg?: LinearFill;
  /** 描边色 */
  s?: string;
  /** 描边宽度 */
  w?: number;
  /** 整体不透明度 */
  o?: number;
  /** 填充规则：e = evenodd */
  r?: 'e';
  /** 线帽 */
  c?: string;
  /** 拐角 */
  j?: string;
}

export interface EllipseNode {
  t: 'c';
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  f?: string;
  rg?: RadialFill;
  s?: string;
  w?: number;
  o?: number;
}

/** 带旋转的线性渐变带（如银河） */
export interface BandNode {
  t: 'band';
  cx: number;
  cy: number;
  w: number;
  h: number;
  rot: number;
  stops: GradientStop[];
  o?: number;
}

export type SceneNode = PathNode | EllipseNode | BandNode;

export type SceneTheme =
  | 'meteor'
  | 'snow'
  | 'maple'
  | 'sakura'
  | 'firefly'
  | 'rain';

export type SceneMode = 'dark' | 'light';

export type SceneData = Record<SceneTheme, Record<SceneMode, SceneNode[]>>;

/** 设计稿尺寸：场景按 390×844 绘制，渲染时等比铺满并底部对齐 */
export const SCENE_WIDTH = 390;
export const SCENE_HEIGHT = 844;
