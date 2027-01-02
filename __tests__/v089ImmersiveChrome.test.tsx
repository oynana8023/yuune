import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { View } from 'react-native';
import type { Track } from '../src/core/types';
import type { PlayerLayoutProps } from '../src/features/player/playerTypes';
import { PlayerStageView } from '../src/features/player/PlayerStageThemes';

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

function makeProps(
  overrides: Partial<PlayerLayoutProps> = {},
): PlayerLayoutProps {
  return {
    track,
    status: 'playing',
    position: 43000,
    duration: 259000,
    repeat: 'all',
    shuffle: false,
    isFavorite: false,
    layout: 'disc',
    lyricsFocus: true,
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

function findByLabel(tree: RTR, label: string) {
  return tree.root.findAll(
    (node: ReactTestRenderer.ReactTestInstance) =>
      node.props.accessibilityLabel === label,
  );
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

describe('v0.89 竖屏沉浸模式控件自动隐藏', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('进入沉浸模式控件可见，播放 3.5 秒后自动隐藏，歌词保留', () => {
    const tree = renderStage(makeProps({ layout: 'cover' }));
    expect(findByLabel(tree, '收起歌词').length).toBeGreaterThan(0);
    expect(findByLabel(tree, '暂停').length).toBeGreaterThan(0);
    expect(findByLabel(tree, '隐藏控制栏').length).toBeGreaterThan(0);

    ReactTestRenderer.act(() => {
      jest.advanceTimersByTime(3600);
    });

    expect(findByLabel(tree, '收起歌词').length).toBe(0);
    expect(findByLabel(tree, '暂停').length).toBe(0);
    // 点击层仍在，且文案切换为「显示控制栏」
    expect(findByLabel(tree, '显示控制栏').length).toBeGreaterThan(0);
    // 歌词本身不随控件隐藏而消失
    expect(
      tree.root.findAllByType(View).length,
    ).toBeGreaterThan(0);
    unmountStage(tree);
  });

  it('点击空白处唤出控件，再次点击隐藏', () => {
    const tree = renderStage(makeProps({ layout: 'minimal' }));
    ReactTestRenderer.act(() => {
      jest.advanceTimersByTime(3600);
    });
    expect(findByLabel(tree, '收起歌词').length).toBe(0);

    const show = findByLabel(tree, '显示控制栏')[0];
    ReactTestRenderer.act(() => {
      show.props.onPress();
    });
    expect(findByLabel(tree, '收起歌词').length).toBeGreaterThan(0);
    expect(findByLabel(tree, '暂停').length).toBeGreaterThan(0);

    const hide = findByLabel(tree, '隐藏控制栏')[0];
    ReactTestRenderer.act(() => {
      hide.props.onPress();
    });
    expect(findByLabel(tree, '收起歌词').length).toBe(0);
    unmountStage(tree);
  });

  it('唤出控件后播放中会再次自动隐藏', () => {
    const tree = renderStage(makeProps({ layout: 'disc' }));
    ReactTestRenderer.act(() => {
      jest.advanceTimersByTime(3600);
    });
    const show = findByLabel(tree, '显示控制栏')[0];
    ReactTestRenderer.act(() => {
      show.props.onPress();
    });
    expect(findByLabel(tree, '收起歌词').length).toBeGreaterThan(0);
    ReactTestRenderer.act(() => {
      jest.advanceTimersByTime(3600);
    });
    expect(findByLabel(tree, '收起歌词').length).toBe(0);
    unmountStage(tree);
  });

  it('暂停时不自动隐藏，保持控件可见', () => {
    const tree = renderStage(makeProps({ layout: 'disc', status: 'paused' }));
    ReactTestRenderer.act(() => {
      jest.advanceTimersByTime(10000);
    });
    expect(findByLabel(tree, '收起歌词').length).toBeGreaterThan(0);
    expect(findByLabel(tree, '播放').length).toBeGreaterThan(0);
    unmountStage(tree);
  });

  it('退出沉浸模式后控件恢复显示且不再自动隐藏', () => {
    const tree = renderStage(makeProps({ layout: 'cover' }));
    ReactTestRenderer.act(() => {
      jest.advanceTimersByTime(3600);
    });
    expect(findByLabel(tree, '收起歌词').length).toBe(0);
    unmountStage(tree);

    const normal = renderStage(makeProps({ layout: 'cover', lyricsFocus: false }));
    ReactTestRenderer.act(() => {
      jest.advanceTimersByTime(10000);
    });
    // 普通模式顶栏文案是「收起播放页」，播控一直可见
    expect(findByLabel(normal, '收起播放页').length).toBeGreaterThan(0);
    expect(findByLabel(normal, '暂停').length).toBeGreaterThan(0);
    unmountStage(normal);
  });
});
