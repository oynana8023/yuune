import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text } from 'react-native';

import { TrackRow } from '../src/design/components/TrackRow';
import { BackButton } from '../src/design/components/BackButton';
import { Cover } from '../src/design/components/Cover';
import { filterPlayableTracks, needsTrackResolution } from '../src/core/player/queue';
import { expandShareLink } from '../src/core/import/linkImport';
import { hitSize } from '../src/design/tokens';
import type { Track } from '../src/core/types';

type RTR = ReturnType<typeof ReactTestRenderer.create>;

jest.mock('../src/design/theme', () => ({
  useTheme: () => ({
    mode: 'light',
    colors: {
      accentSoft: '#eeeaff',
      accent: '#6a4ce0',
      text: '#26211e',
      textMuted: '#8b8494',
      surfaceAlt: '#f3eff8',
      onAccent: '#ffffff',
      border: '#e6e0ee',
    },
    reducedMotion: true,
  }),
}));

jest.mock('../src/design/haptics', () => ({
  haptic: jest.fn(),
}));

const baseTrack: Track = {
  id: 't-1',
  source: 'plugin',
  title: '晴天',
  artist: '周杰伦',
  album: '叶惠美',
  duration: 269000,
  uri: 'https://example.com/qingtian.m4a',
  pluginId: 'yuune.kuwo',
};

/** Pressable 在 RN 渲染树中展开为宿主 View，role=button 即用户可点击节点。 */
function collectButtons(node: ReactTestRenderer.ReactTestInstance): ReactTestRenderer.ReactTestInstance[] {
  const out: ReactTestRenderer.ReactTestInstance[] = [];
  const walk = (current: ReactTestRenderer.ReactTestInstance) => {
    if (
      typeof current.type === 'string' &&
      current.props.accessibilityRole === 'button'
    ) {
      out.push(current);
    }
    current.children.forEach(child => {
      if (typeof child !== 'string') walk(child);
    });
  };
  walk(node);
  return out;
}

function assertAccessiblePressables(renderer: RTR, _label: string) {
  const nodes = collectButtons(renderer.root);
  expect(nodes.length).toBeGreaterThan(0);
  for (const node of nodes) {
    const labelText = node.props.accessibilityLabel;
    expect(typeof labelText).toBe('string');
    expect((labelText as string).trim().length).toBeGreaterThan(0);
    expect(node.props.accessibilityRole).toBe('button');
  }
  return nodes;
}

/** 模拟 RN Pressable 的无障碍点击（宿主 View 上的 onClick） */
function tap(node: ReactTestRenderer.ReactTestInstance) {
  const event = {
    nativeEvent: {},
    currentTarget: node,
    target: node,
    stopPropagation: () => {},
  };
  ReactTestRenderer.act(() => {
    node.props.onClick(event);
  });
}

describe('v0.90.0 P1-1：将源码文本断言替换为真实渲染与行为断言', () => {
  it('TrackRow 未匹配曲目灰显、禁用、带「未匹配」徽标，且具备无障碍标签', () => {
    const pending: Track = {
      ...baseTrack,
      id: 'pending:abc:0',
      source: 'pending',
      uri: '',
    };
    let renderer!: RTR;
    ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <TrackRow track={pending} onPress={jest.fn()} onMore={jest.fn()} />,
      );
    });
    const texts = renderer.root.findAllByType(Text).map(node => node.props.children);
    expect(texts).toContain('未匹配');
    expect(texts).not.toContain('无音源');
    const pressables = assertAccessiblePressables(renderer, 'pending TrackRow');
    expect(pressables[0].props.accessibilityState).toEqual({ disabled: true });
    expect(pressables[0].props.accessibilityLabel).toContain('未匹配');
    const style = pressables[0].props.style;
    expect(style.some((s: Record<string, unknown> | null) => s?.opacity === 0.52)).toBe(true);
  });

  it('TrackRow 匹配失败曲目显示「无音源」，点击更多操作触发回调', () => {
    const failed: Track = {
      ...baseTrack,
      id: 'pending:abc:1',
      source: 'pending',
      uri: '',
      matchFailedAt: Date.now(),
    };
    const onMore = jest.fn();
    let renderer!: RTR;
    ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <TrackRow track={failed} onPress={jest.fn()} onMore={onMore} />,
      );
    });
    const texts = renderer.root.findAllByType(Text).map(node => node.props.children);
    expect(texts).toContain('无音源');
    const pressables = assertAccessiblePressables(renderer, 'failed TrackRow');
    expect(pressables).toHaveLength(2);
    tap(pressables[1]);
    expect(onMore).toHaveBeenCalledTimes(1);
  });

  it('TrackRow 正常曲目不禁用、不显示未匹配徽标', () => {
    let renderer!: RTR;
    ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <TrackRow track={baseTrack} onPress={jest.fn()} />,
      );
    });
    const texts = renderer.root.findAllByType(Text).map(node => node.props.children);
    expect(texts).not.toContain('未匹配');
    expect(texts).not.toContain('无音源');
    expect(texts).toContain('4:29');
    const pressables = assertAccessiblePressables(renderer, 'normal TrackRow');
    expect(pressables[0].props.accessibilityState).toEqual({ disabled: false });
  });

  it('filterPlayableTracks 与 needsTrackResolution 从队列层排除未匹配曲目', () => {
    const pending: Track = {
      ...baseTrack,
      id: 'pending:abc:0',
      source: 'pending',
      uri: '',
    };
    expect(filterPlayableTracks([pending, baseTrack])).toEqual([baseTrack]);
    expect(filterPlayableTracks([pending])).toEqual([]);
    expect(needsTrackResolution(pending)).toBe(true);
    expect(needsTrackResolution(baseTrack)).toBe(false);
  });

  it('expandShareLink 在响应对象带最终 URL 时返回重定向后的落地地址', async () => {
    const fetchImpl = jest.fn(async (_url: string) => ({
      ok: true,
      status: 200,
      url: 'https://activity.kugou.com/share/v-x/index.html?specialid=9003543',
      text: async () => '',
    }));
    const expanded = await expandShareLink('https://t1.kugou.com/7HxEVb3G8V2', fetchImpl as never);
    expect(expanded).toContain('specialid=9003543');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe('v0.90.0 P2-8：可点击元素无障碍渲染契约', () => {
  it('BackButton 提供无障碍标签与至少 44dp 命中区', () => {
    const onPress = jest.fn();
    let renderer!: RTR;
    ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(<BackButton onPress={onPress} />);
    });
    const [node] = assertAccessiblePressables(renderer, 'BackButton');
    expect(node.props.accessibilityLabel).toBe('返回');
    const size = 40;
    expect(size + 2 * (node.props.hitSlop as number)).toBeGreaterThanOrEqual(hitSize);
    tap(node);
    expect(onPress).toHaveBeenCalledTimes(1);

    ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(<BackButton onPress={onPress} compact />);
    });
    const [compactNode] = assertAccessiblePressables(renderer, 'compact BackButton');
    expect(36 + 2 * (compactNode.props.hitSlop as number)).toBeGreaterThanOrEqual(hitSize);
  });

  it('Cover 装饰节点对 TalkBack 隐藏，不制造噪声焦点', () => {
    let renderer!: RTR;
    ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <Cover title="晴天" size={48} />,
      );
    });
    const hidden = renderer.root.findAll(
      node => node.props?.importantForAccessibility === 'no-hide-descendants',
    );
    expect(hidden.length).toBeGreaterThan(0);
    expect(hidden[0].props.accessibilityElementsHidden).toBe(true);
  });
});
