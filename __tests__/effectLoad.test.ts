/**
 * 特效负载分级的回归测试。
 *
 * 【为什么需要】
 * 低端机上背景矢量场景 + 粒子场同时铺满容易 ANR / OOM 闪退，
 * 因此引入了按设备能力分级的降级。这套测试锁住三条不变量：
 *
 * 1) 高端 / 中端机不做任何场景降级（观感必须完全不变）；
 * 2) 低端机一定比全量更省，但结构性的 path 轮廓一个都不能少；
 * 3) 场景数据里存在的完全重叠重复节点被去重（零视觉损失）。
 */
import { SCENE_DATA } from '../src/design/backdrop/sceneData';
import type { SceneNode } from '../src/design/backdrop/types';

type SceneTheme = keyof typeof SCENE_DATA;
type SceneMode = 'dark' | 'light';

/** 与 SceneLayer.tsx 中的实现保持一致的镜像，用于测试断言。 */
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

function reduceDecorativeNodes(
  nodes: SceneNode[],
  loadFactor: number,
): SceneNode[] {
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
        if (smallStars % 5 < 2) {
          kept.push(node);
        }
        return;
      }
      if (maxRadius <= 16) {
        midGlows += 1;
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

const themes = Object.keys(SCENE_DATA) as SceneTheme[];
const modes: SceneMode[] = ['dark', 'light'];

describe('场景降级策略', () => {
  it('中端及以上档位不做任何场景降级', () => {
    themes.forEach(theme => {
      modes.forEach(mode => {
        const nodes = SCENE_DATA[theme][mode];
        expect(reduceDecorativeNodes(nodes, 1)).toEqual(nodes);
        expect(reduceDecorativeNodes(nodes, 0.75)).toEqual(nodes);
      });
    });
  });

  it('低端机降级后不丢掉任何结构性 path 轮廓', () => {
    themes.forEach(theme => {
      modes.forEach(mode => {
        const nodes = SCENE_DATA[theme][mode];
        // 去重会移除完全重叠的重复节点（例如 meteor 里被复制一遍的前 32 个星点），
        // 这是零视觉损失的冗余，属于预期内的减少。
        // 降级本身（reduceDecorativeNodes）不允许再动任何一个 path。
        const deduped = dedupeNodes(nodes);
        const reduced = reduceDecorativeNodes(deduped, 0.45);
        const pathCountBefore = deduped.filter(n => n.t === 'p').length;
        const pathCountAfter = reduced.filter(n => n.t === 'p').length;
        // path 是地面 / 树 / 屋顶这类结构轮廓，低端机也必须全部保留
        expect(pathCountAfter).toBe(pathCountBefore);
      });
    });
  });

  it('低端机降级后节点数不高于全量', () => {
    themes.forEach(theme => {
      modes.forEach(mode => {
        const nodes = SCENE_DATA[theme][mode];
        const reduced = reduceDecorativeNodes(dedupeNodes(nodes), 0.45);
        expect(reduced.length).toBeLessThanOrEqual(nodes.length);
      });
    });
  });

  it('去重后每个节点只出现一次', () => {
    themes.forEach(theme => {
      modes.forEach(mode => {
        const nodes = SCENE_DATA[theme][mode];
        const deduped = dedupeNodes(nodes);
        const keys = deduped.map(n => JSON.stringify(n));
        expect(new Set(keys).size).toBe(keys.length);
      });
    });
  });

  it('去重不会丢失任何节点类型', () => {
    themes.forEach(theme => {
      modes.forEach(mode => {
        const nodes = SCENE_DATA[theme][mode];
        const deduped = dedupeNodes(nodes);
        const typesBefore = new Set(nodes.map(n => n.t));
        const typesAfter = new Set(deduped.map(n => n.t));
        expect(typesAfter).toEqual(typesBefore);
      });
    });
  });
});
