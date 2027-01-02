import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Dimensions, StyleSheet, Text, View } from 'react-native';
import type { Track } from '../src/core/types';
import type { PlayerLayoutProps } from '../src/features/player/playerTypes';
import { PlayerStageView } from '../src/features/player/PlayerStageThemes';
import { contrastRatio } from '../src/design/color';
import {
  computeKineticTilt,
  KINETIC_PROJECT_RATIO,
  stageLyricBase,
} from '../src/features/player/lyricLayout';
import { stageLyricBackground } from '../src/features/player/lyricTone';

type RTR = ReturnType<typeof ReactTestRenderer.create>;

jest.mock('../src/native/bridge', () => ({
  storageGet: jest.fn(async () => null),
  storageSet: jest.fn(async () => {}),
  storageRemove: jest.fn(async () => {}),
  getDominantColor: jest.fn(async () => '#E8B8C4'),
}));

jest.mock('../src/design/theme', () => ({
  useTheme: () => ({
    mode: 'light',
    colors: {
      accentSoft: '#eef',
      text: '#111111',
      textMuted: '#777777',
      accent: '#3355ff',
      onAccent: '#ffffff',
    },
    reducedMotion: true,
  }),
}));

const track: Track = {
  id: 't-1',
  source: 'plugin',
  title: '读心术',
  artist: '卓文萱',
  album: '测试专辑',
  duration: 259000,
  uri: 'https://example.com/1.mp3',
  artworkUri: 'https://example.com/1.jpg',
  pluginId: 'yuune-kuwo',
};

const lyricText = '仿佛我只须轻轻地闭上眼';

function makeProps(overrides: Partial<PlayerLayoutProps> = {}): PlayerLayoutProps {
  return {
    track,
    status: 'playing',
    position: 43000,
    duration: 259000,
    repeat: 'all',
    shuffle: false,
    isFavorite: false,
    layout: 'disc',
    lyricsFocus: false,
    landscapeLayout: 'split',
    landscapeTitleOnCover: true,
    queue: [track],
    currentIndex: 0,
    sourceLabel: '酷我',
    drawerOpen: false,
    lines: [
      { time: 0, text: '上一句歌词' },
      { time: 40000, text: lyricText },
      { time: 60000, text: '下一句歌词' },
    ],
    activeLineIndex: 1,
    lyricsLoading: false,
    lyricsSearching: false,
    lyricColor: null,
    lyricScale: 1,
    titleScale: 1,
    ambientBlur: 14,
    lyricDelayMs: 0,
    sleepTimer: null,
    sleepRemainingMs: 0,
    insetTop: 24,
    insetBottom: 16,
    insetLeft: 0,
    insetRight: 0,
    onClose: jest.fn(),
    onExitLyricsFocus: jest.fn(),
    onTogglePlay: jest.fn(),
    onNext: jest.fn(),
    onPrevious: jest.fn(),
    onSeek: jest.fn(),
    onToggleFavorite: jest.fn(),
    onCycleLayout: jest.fn(),
    onOpenMore: jest.fn(),
    onSearchLyrics: jest.fn(),
    onJumpTo: jest.fn(),
    onOpenQueue: jest.fn(),
    onToggleDrawer: jest.fn(),
    onCloseDrawer: jest.fn(),
    onSearchArtist: jest.fn(),
    ...overrides,
  };
}

function lyricNodes(tree: RTR) {
  return tree.root
    .findAllByType(Text)
    .filter(node => node.props.children === lyricText);
}

function renderStage(props: PlayerLayoutProps): RTR {
  let tree!: RTR;
  ReactTestRenderer.act(() => {
    tree = ReactTestRenderer.create(<PlayerStageView {...props} />);
  });
  return tree;
}

function unmountStage(tree: RTR) {
  ReactTestRenderer.act(() => {
    tree.unmount();
  });
}

describe('v0.88 竖屏舞台歌词排版', () => {
  const layouts: PlayerLayoutProps['layout'][] = [
    'minimal',
    'cover',
    'theater',
    'disc',
  ];

  it('100% 字号下四套舞台当前行字号统一', () => {
    const { height } = Dimensions.get('window');
    const expected = stageLyricBase(height < 660, false, 1);
    for (const layout of layouts) {
      const tree = renderStage(makeProps({ layout }));
      const nodes = lyricNodes(tree);
      expect(nodes.length).toBeGreaterThan(0);
      const style = StyleSheet.flatten(nodes[0].props.style);
      // 圆盘舞台当前行按内容宽度做单行自适应，字号不得小于统一基准的 58%
      expect(style.fontSize).toBeGreaterThanOrEqual(Math.round(expected * 0.58));
      expect(style.fontSize).toBeLessThanOrEqual(expected);
      unmountStage(tree);
    }
  });

  it('沉浸模式字号相对普通模式受控，不突然翻倍', () => {
    for (const layout of layouts) {
      const normal = renderStage(makeProps({ layout, lyricsFocus: false }));
      const immersive = renderStage(makeProps({ layout, lyricsFocus: true }));
      const normalSize = StyleSheet.flatten(lyricNodes(normal)[0].props.style)
        .fontSize as number;
      const immersiveSize = StyleSheet.flatten(
        lyricNodes(immersive)[0].props.style,
      ).fontSize as number;
      expect(immersiveSize).toBeLessThanOrEqual(normalSize * 1.15);
      expect(immersiveSize).toBeGreaterThanOrEqual(normalSize * 0.85);
      unmountStage(normal);
      unmountStage(immersive);
    }
  });

  it('圆盘沉浸：倾斜投影占比 0.96，单行字数充足，不再一行四五个字', () => {
    const { width } = Dimensions.get('window');
    const tilt = computeKineticTilt(width - 24, KINETIC_PROJECT_RATIO);
    expect(tilt.projectedWidth).toBeGreaterThanOrEqual((width - 24) * 0.94);
    const tree = renderStage(makeProps({ layout: 'disc', lyricsFocus: true }));
    const node = lyricNodes(tree)[0];
    const style = StyleSheet.flatten(node.props.style);
    expect(Math.round(style.fontSize) * lyricText.length).toBeLessThanOrEqual(
      tilt.contentWidth,
    );
    expect(node.props.numberOfLines).toBeLessThanOrEqual(2);
    unmountStage(tree);
  });

  it('浅粉封面下手动选白色歌词自动校正为可读色', () => {
    const tree = renderStage(
      makeProps({ layout: 'disc', lyricColor: '#FFFFFF' }),
    );
    const style = StyleSheet.flatten(lyricNodes(tree)[0].props.style);
    const background = stageLyricBackground('#E8B8C4', '#F7E4E9', 'light');
    expect(style.color).not.toBe('#FFFFFF');
    expect(contrastRatio(style.color, background)).toBeGreaterThanOrEqual(4.5);
    unmountStage(tree);
  });

  it('所有舞台歌词视口均裁剪，不向顶栏与播控穿模', () => {
    for (const layout of layouts) {
      for (const lyricsFocus of [false, true]) {
        const tree = renderStage(makeProps({ layout, lyricsFocus }));
        const row = tree.root.findAllByType(View).filter(node => {
          const style = StyleSheet.flatten(node.props.style);
          return style?.overflow === 'hidden' && style?.justifyContent === 'center';
        });
        expect(row.length).toBeGreaterThan(0);
        unmountStage(tree);
      }
    }
  });
});
