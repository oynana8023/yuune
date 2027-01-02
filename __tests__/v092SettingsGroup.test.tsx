import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text } from 'react-native';
import { SettingsGroup } from '../src/features/settings/SettingsGroup';

jest.mock('../src/design/theme', () => ({
  useTheme: () => ({
    mode: 'light',
    colors: { text: '#201B17', textMuted: '#5F564E', border: 'rgba(0,0,0,0.09)' },
    reducedMotion: true,
  }),
}));

jest.mock('../src/design/backdrop/cardTint', () => ({
  useCardTint: () => ({
    decor: '#D77A8A',
    decorAlt: '#E8B4BD',
    washOpacity: 0.11,
    wash: '#FBF3F4',
    washGlass: 'rgba(251, 243, 244, 0.68)',
    ink: '#8A4A55',
    inkSoft: 'rgba(138, 74, 85, 0.12)',
  }),
}));

jest.mock('../src/design/haptics', () => ({ haptic: jest.fn() }));

type RTR = ReturnType<typeof ReactTestRenderer.create>;

function render(expanded: boolean, onToggle = jest.fn()): RTR {
  let renderer!: RTR;
  ReactTestRenderer.act(() => {
    renderer = ReactTestRenderer.create(
      <SettingsGroup
        icon="play"
        title="播放"
        summary="列表循环"
        expanded={expanded}
        onToggle={onToggle}
      >
        <Text>分组内容</Text>
      </SettingsGroup>,
    );
  });
  return renderer;
}

function chevronStyle(renderer: RTR): Record<string, unknown> {
  // 箭头是 header 内带 transform 的容器
  const nodes = renderer.root.findAll(
    node =>
      typeof node.type === 'string' &&
      Array.isArray((node.props as Record<string, unknown>).style) &&
      JSON.stringify((node.props as Record<string, unknown>).style).includes('rotate'),
  );
  expect(nodes.length).toBe(1);
  const style = (nodes[0].props as { style: Array<Record<string, unknown>> }).style;
  const flat = style.find(item => item && item.transform);
  return flat as Record<string, unknown>;
}

describe('v0.92.0 设置分组箭头方向确定', () => {
  it('收起时箭头朝下（0deg），且不渲染分组内容', () => {
    const renderer = render(false);
    expect(chevronStyle(renderer).transform).toEqual([{ rotate: '0deg' }]);
    const texts = renderer.root.findAllByType(Text).map(node => node.props.children);
    expect(texts).not.toContain('分组内容');
  });

  it('展开时箭头朝上（180deg），且渲染分组内容', () => {
    const renderer = render(true);
    expect(chevronStyle(renderer).transform).toEqual([{ rotate: '180deg' }]);
    const texts = renderer.root.findAllByType(Text).map(node => node.props.children);
    expect(texts).toContain('分组内容');
  });

  it('收起 / 展开切换时方向严格跟随状态，点击标题触发 onToggle', () => {
    const onToggle = jest.fn();
    const collapsed = render(false, onToggle);
    expect(chevronStyle(collapsed).transform).toEqual([{ rotate: '0deg' }]);
    ReactTestRenderer.act(() => {
      collapsed.update(
        <SettingsGroup
          icon="play"
          title="播放"
          summary="列表循环"
          expanded
          onToggle={onToggle}
        >
          <Text>分组内容</Text>
        </SettingsGroup>,
      );
    });
    expect(chevronStyle(collapsed).transform).toEqual([{ rotate: '180deg' }]);

    const header = collapsed.root.find(
      node =>
        typeof node.type === 'string' &&
        node.props.accessibilityRole === 'button',
    );
    ReactTestRenderer.act(() => {
      header.props.onClick({
        nativeEvent: {},
        currentTarget: header,
        target: header,
        stopPropagation: () => {},
      });
    });
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('分组图标容器底色使用主题 inkSoft 半透明 token', () => {
    const renderer = render(false);
    const iconNode = renderer.root.findAll(
      node =>
        typeof node.type === 'string' &&
        Array.isArray(node.props.style) &&
        node.props.style.some(
          (s: Record<string, unknown> | null) =>
            s && s.backgroundColor === 'rgba(138, 74, 85, 0.12)',
        ),
    );
    expect(iconNode.length).toBeGreaterThanOrEqual(1);
  });
});
