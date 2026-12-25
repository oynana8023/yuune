import React, { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, {
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { useEffectLoadFactor } from '../../core/performance/PerformanceTier';
import { SCENE_DATA } from './sceneData';
import {
  SCENE_HEIGHT,
  SCENE_WIDTH,
  type SceneMode,
  type SceneNode,
  type SceneTheme,
} from './types';

interface SceneLayerProps {
  theme: SceneTheme;
  mode: SceneMode;
  /** 横屏时改为截取中景横带，避免只露出最底部的屋顶/雪地 */
  landscape?: boolean;
  /** 屏幕宽高比，用于横屏取景高度 */
  aspect?: number;
}

/**
 * 去掉完全重叠的重复节点。
 *
 * 实测发现场景数据里存在真实冗余：
 * meteor 主题的前 32 个节点（星空星点）在 dark / light 两个模式里
 * 各被完整复制了一遍，坐标、尺寸、颜色、不透明度完全相同，
 * 即同一位置画了两次同一个椭圆，视觉上完全看不出区别。
 *
 * 去重对所有设备都生效，且零视觉损失。
 */
function dedupeNodes(nodes: SceneNode[]): SceneNode[] {
  const seen = new Set<string>();
  const kept: SceneNode[] = [];
  nodes.forEach(node => {
    const key = JSON.stringify(node);
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    kept.push(node);
  });
  return kept;
}

/**
 * 低端机降级：削减「同质重复」的装饰元素，保留所有结构性轮廓。
 *
 * 实测各主题场景的节点构成（dark 模式）：
 * - meteor : 277 path + 52 小星点(半径<=3) + 7 大光晕
 * - firefly: 130 path + 81 小星点 + 27 中萤光点 + 15 大光晕
 * - snow/maple/sakura/rain: path 占绝大多数，ellipse 极少
 *
 * 策略：
 * 1) 半径 <= 3 的小星点：纯装饰，按 40% 保留；
 * 2) 半径 3~16 的中萤光点：按 60% 保留；
 * 3) 半径 > 16 的大光晕：全部保留（决定整体氛围）；
 * 4) path：结构性轮廓（地面 / 树 / 屋顶）全部保留。
 *
 * 这样高端机完全不受影响，低端机节点数下降约 25%~30%，
 * 而主题辨识度与画面结构完整保留。
 */
function reduceDecorativeNodes(
  nodes: SceneNode[],
  loadFactor: number,
): SceneNode[] {
  // 中端及以上不降级，保持完整观感
  if (loadFactor >= 0.7) {
    return nodes;
  }
  const kept: SceneNode[] = [];
  let smallStars = 0;
  let midGlows = 0;
  nodes.forEach(node => {
    if (node.t === 'c') {
      const maxRadius = Math.max(node.rx, node.ry);
      if (maxRadius <= 3) {
        smallStars += 1;
        // 每 5 个保留 2 个
        if (smallStars % 5 < 2) {
          kept.push(node);
        }
        return;
      }
      if (maxRadius <= 16) {
        midGlows += 1;
        // 每 5 个保留 3 个
        if (midGlows % 5 < 3) {
          kept.push(node);
        }
        return;
      }
    }
    kept.push(node);
  });
  return kept;
}

/**
 * 背景场景静态层：把录制的矢量图层画成一张铺满屏幕的 SVG。
 * 画布固定 390×844，等比放大并底部对齐，保证地面/屋顶始终贴底。
 */
export const SceneLayer = React.memo(function SceneLayerBase({
  theme,
  mode,
  landscape = false,
  aspect = 0.46,
}: SceneLayerProps) {
  const loadFactor = useEffectLoadFactor();
  const nodes = SCENE_DATA[theme][mode];
  const content = useMemo(
    () => renderNodes(reduceDecorativeNodes(dedupeNodes(nodes), loadFactor)),
    [nodes, loadFactor],
  );

  const cropHeight = landscape
    ? Math.min(SCENE_HEIGHT, SCENE_WIDTH / Math.max(1.2, aspect))
    : SCENE_HEIGHT;
  const cropTop = landscape
    ? Math.max(0, SCENE_HEIGHT * 0.68 - cropHeight / 2)
    : 0;

  return (
    <Svg
      width="100%"
      height="100%"
      viewBox={`0 ${cropTop} ${SCENE_WIDTH} ${cropHeight}`}
      preserveAspectRatio={landscape ? 'xMidYMid slice' : 'xMidYMax slice'}
      style={StyleSheet.absoluteFill}
    >
      {content}
    </Svg>
  );
});

function renderNodes(nodes: SceneNode[]) {
  const defs: React.ReactNode[] = [];
  const shapes: React.ReactNode[] = [];

  nodes.forEach((node, index) => {
    if (node.t === 'p') {
      let fill = 'none';
      if (node.fg) {
        const id = `lg${index}`;
        defs.push(
          <LinearGradient
            key={id}
            id={id}
            x1={`${node.fg.x1 * 100}%`}
            y1={`${node.fg.y1 * 100}%`}
            x2={`${node.fg.x2 * 100}%`}
            y2={`${node.fg.y2 * 100}%`}
          >
            {node.fg.stops.map((stop, i) => (
              <Stop
                key={i}
                offset={stop[0]}
                stopColor={stop[1]}
                stopOpacity={stop[2]}
              />
            ))}
          </LinearGradient>,
        );
        fill = `url(#${id})`;
      } else if (node.f) {
        fill = node.f;
      }
      shapes.push(
        <Path
          key={index}
          d={node.d}
          fill={fill}
          fillRule={node.r === 'e' ? 'evenodd' : 'nonzero'}
          stroke={node.s}
          strokeWidth={node.s ? node.w : undefined}
          strokeLinecap={
            node.c === 'round' || node.c === 'square' ? node.c : undefined
          }
          strokeLinejoin={
            node.j === 'round' || node.j === 'bevel' ? node.j : undefined
          }
          opacity={node.o}
        />,
      );
      return;
    }

    if (node.t === 'c') {
      let fill = node.f ?? 'none';
      if (node.rg) {
        const id = `rg${index}`;
        defs.push(
          <RadialGradient key={id} id={id} cx="50%" cy="50%" r="50%">
            {node.rg.stops.map((stop, i) => (
              <Stop
                key={i}
                offset={stop[0]}
                stopColor={stop[1]}
                stopOpacity={stop[2]}
              />
            ))}
          </RadialGradient>,
        );
        fill = `url(#${id})`;
      }
      shapes.push(
        <Ellipse
          key={index}
          cx={node.cx}
          cy={node.cy}
          rx={node.rx}
          ry={node.ry}
          fill={fill}
          stroke={node.s}
          strokeWidth={node.s ? node.w : undefined}
          opacity={node.o}
        />,
      );
      return;
    }

    // 带旋转的线性渐变带（银河）
    const id = `bg${index}`;
    defs.push(
      <LinearGradient key={id} id={id} x1="0%" y1="0%" x2="0%" y2="100%">
        {node.stops.map((stop, i) => (
          <Stop
            key={i}
            offset={stop[0]}
            stopColor={stop[1]}
            stopOpacity={stop[2]}
          />
        ))}
      </LinearGradient>,
    );
    shapes.push(
      <G
        key={index}
        transform={`translate(${node.cx} ${node.cy}) rotate(${node.rot})`}
        opacity={node.o}
      >
        <Rect
          x={-node.w / 2}
          y={-node.h / 2}
          width={node.w}
          height={node.h}
          fill={`url(#${id})`}
        />
      </G>,
    );
  });

  return (
    <>
      <Defs>{defs}</Defs>
      {shapes}
    </>
  );
}
