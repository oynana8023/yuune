import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Dimensions, StyleSheet, Text, View } from 'react-native';
import type { Track } from '../src/core/types';

let mockStoredSettings: string | null = null;

jest.mock('../src/native/bridge', () => ({
  storageGet: jest.fn(async () => mockStoredSettings),
  storageSet: jest.fn(async () => {}),
  storageRemove: jest.fn(async () => {}),
  getDominantColor: jest.fn(async () => '#224466'),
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

import {
  DEFAULT_SETTINGS,
  SettingsProvider,
  useSettings,
} from '../src/core/settings/SettingsProvider';
import {
  LandscapeInfoPanel,
  countUpcoming,
} from '../src/features/player/LandscapePanels';
import { PlayerLandscape } from '../src/features/player/PlayerLandscape';
import type { PlayerLayoutProps } from '../src/features/player/playerTypes';

const makeTrack = (index: number): Track => ({
  id: `t-${index}`,
  source: 'plugin',
  title: `歌曲 ${index}`,
  artist: '阿明',
  album: '测试专辑',
  duration: 180000 + index * 1000,
  uri: `https://example.com/${index}.mp3`,
  artworkUri: `https://example.com/${index}.jpg`,
  pluginId: 'yuune-bilibili',
});

const palette = {
  title: '#111111',
  muted: '#777777',
  accent: '#3355ff',
  divider: '#dddddd',
  surface: '#ffffff',
  surfaceBorder: '#cccccc',
};

describe('横屏布局默认项', () => {
  it('默认采用双栏+抽屉，歌名叠在封面上', () => {
    expect(DEFAULT_SETTINGS.appearance.landscapeLayout).toBe('drawer');
    expect(DEFAULT_SETTINGS.appearance.landscapeTitleOnCover).toBe(true);
  });

  it('设置页提供四种横屏布局与歌名位置开关', () => {
    const fs = require('fs');
    const source = fs.readFileSync(
      'src/features/settings/SettingsScreen.tsx',
      'utf8',
    );
    ['split', 'drawer', 'threepane', 'immersive'].forEach(value => {
      expect(source).toContain(`value: '${value}'`);
    });
    expect(source).toContain('landscapeLayout');
    expect(source).toContain('landscapeTitleOnCover');
  });

  it('旧设置缺失字段时补默认值，非法值回退', async () => {
    mockStoredSettings = JSON.stringify({
      appearance: {
        themeMode: 'dark',
        landscapeLayout: 'unknown-layout',
        defaultLayout: 'disc',
      },
    });
    let snapshot: ReturnType<typeof useSettings>['settings'] | null = null;
    const Probe = () => {
      snapshot = useSettings().settings;
      return null;
    };
    let tree: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <SettingsProvider>
          <Probe />
        </SettingsProvider>,
      );
    });
    expect(snapshot).not.toBeNull();
    expect(snapshot!.appearance.themeMode).toBe('dark');
    expect(snapshot!.appearance.defaultLayout).toBe('disc');
    expect(snapshot!.appearance.landscapeLayout).toBe('drawer');
    expect(snapshot!.appearance.landscapeTitleOnCover).toBe(true);
    await ReactTestRenderer.act(async () => {
      tree!.unmount();
    });
  });

  it('合法横屏布局与关闭歌名叠封面会被保留', async () => {
    mockStoredSettings = JSON.stringify({
      appearance: {
        landscapeLayout: 'threepane',
        landscapeTitleOnCover: false,
      },
    });
    let snapshot: ReturnType<typeof useSettings>['settings'] | null = null;
    const Probe = () => {
      snapshot = useSettings().settings;
      return null;
    };
    let tree: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <SettingsProvider>
          <Probe />
        </SettingsProvider>,
      );
    });
    expect(snapshot!.appearance.landscapeLayout).toBe('threepane');
    expect(snapshot!.appearance.landscapeTitleOnCover).toBe(false);
    await ReactTestRenderer.act(async () => {
      tree!.unmount();
    });
  });
});

describe('横屏详情 / 待播面板', () => {
  const queue = Array.from({ length: 5 }, (_, i) => makeTrack(i + 1));

  const renderPanel = (overrides?: {
    repeat?: 'off' | 'all' | 'one';
    upNextLimit?: number;
  }) => {
    const onSearchArtist = jest.fn();
    const onJumpTo = jest.fn();
    const onOpenQueue = jest.fn();
    const onCloseDrawer = jest.fn();
    let tree: ReactTestRenderer.ReactTestRenderer;
    ReactTestRenderer.act(() => {
      tree = ReactTestRenderer.create(
        <View>
          <LandscapeInfoPanel
            track={queue[3]}
            queue={queue}
            currentIndex={3}
            repeat={overrides?.repeat ?? 'all'}
            shuffle={false}
            sourceLabel="Bilibili 4.4.0"
            palette={palette}
            titleScale={1}
            compact={false}
            upNextLimit={overrides?.upNextLimit ?? 3}
            showHeader
            onSearchArtist={onSearchArtist}
            onJumpTo={onJumpTo}
            onOpenQueue={onOpenQueue}
            onCloseDrawer={onCloseDrawer}
          />
        </View>,
      );
    });
    return {
      tree: tree!,
      onSearchArtist,
      onJumpTo,
      onOpenQueue,
      onCloseDrawer,
    };
  };

  const texts = (tree: ReactTestRenderer.ReactTestRenderer) =>
    tree.root
      .findAllByType(Text)
      .map(node => Array.isArray(node.props.children)
        ? node.props.children.join('')
        : String(node.props.children));

  it('展示专辑、来源与时长，并列出循环补位的待播', () => {
    const { tree } = renderPanel();
    const all = texts(tree).join('|');
    expect(all).toContain('歌曲 4');
    expect(all).toContain('测试专辑');
    expect(all).toContain('Bilibili 4.4.0');
    expect(all).toContain('3:04');
    // currentIndex=3，列表循环：4 → 0 → 1
    const labels = Array.from(
      new Set(
        tree.root
          .findAll(
            node =>
              node.props.accessibilityLabel &&
              String(node.props.accessibilityLabel).startsWith('播放 歌曲'),
          )
          .map(node => String(node.props.accessibilityLabel)),
      ),
    );
    expect(labels).toEqual(['播放 歌曲 5', '播放 歌曲 1', '播放 歌曲 2']);
    expect(texts(tree).join('|')).toContain('播放队列 · 5 首');
  });

  it('点击歌手、待播与播放队列分别触发回调', () => {
    const { tree, onSearchArtist, onJumpTo, onOpenQueue } = renderPanel();
    const press = (label: string) => {
      const target = tree.root
        .findAll(node => node.props.accessibilityLabel === label)
        .find(node => typeof node.props.onPress === 'function');
      expect(target).toBeDefined();
      target!.props.onPress();
    };
    ReactTestRenderer.act(() => {
      press('搜索歌手 阿明');
    });
    expect(onSearchArtist).toHaveBeenCalledWith('阿明');

    ReactTestRenderer.act(() => {
      press('播放 歌曲 5');
    });
    expect(onJumpTo).toHaveBeenCalledWith(4);

    ReactTestRenderer.act(() => {
      press('查看全部播放队列');
    });
    expect(onOpenQueue).toHaveBeenCalledTimes(1);
  });

  it('详情面板不重复展示歌手行，歌手只在标题下出现一次', () => {
    const { tree } = renderPanel({ repeat: 'off' });
    expect(texts(tree)).not.toContain('歌手');
    const artistTargets = tree.root
      .findAll(node => node.props.accessibilityLabel === '搜索歌手 阿明')
      .filter(node => typeof node.props.onPress === 'function');
    expect(artistTargets).toHaveLength(1);
  });

  it('待播数量：列表循环绕回队头，其余模式不越过队尾', () => {
    expect(countUpcoming(5, 4, 'all')).toBe(4);
    expect(countUpcoming(5, 4, 'off')).toBe(0);
    expect(countUpcoming(5, 4, 'one')).toBe(0);
    expect(countUpcoming(5, 1, 'off')).toBe(3);
    expect(countUpcoming(1, 0, 'all')).toBe(0);
    expect(countUpcoming(0, -1, 'all')).toBe(0);
  });

  it('顺序播放时待播不越过队尾', () => {
    const { tree } = renderPanel({ repeat: 'off', upNextLimit: 3 });
    const labels = Array.from(
      new Set(
        tree.root
          .findAll(
            node =>
              node.props.accessibilityLabel &&
              String(node.props.accessibilityLabel).startsWith('播放 歌曲'),
          )
          .map(node => String(node.props.accessibilityLabel)),
      ),
    );
    expect(labels).toEqual(['播放 歌曲 5']);
  });
});


describe('横屏四套布局的实际渲染', () => {
  beforeEach(() => {
    // 手机横屏：800 x 360dp
    jest
      .spyOn(Dimensions, 'get')
      .mockReturnValue({ width: 800, height: 360, scale: 2, fontScale: 1 } as never);
  });
  afterEach(() => {
    jest.clearAllTimers();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  const queue = Array.from({ length: 3 }, (_, i) => makeTrack(i + 1));

  const renderLandscape = (overrides: Partial<PlayerLayoutProps> = {}) => {
    const props: PlayerLayoutProps = {
      track: queue[0],
      status: 'playing',
      position: 30000,
      duration: 180000,
      repeat: 'off',
      shuffle: false,
      isFavorite: false,
      layout: 'minimal',
      lyricsFocus: false,
      landscapeLayout: 'threepane',
      landscapeTitleOnCover: true,
      queue,
      currentIndex: 0,
      sourceLabel: 'Bilibili 4.4.0',
      drawerOpen: false,
      lines: [
        { time: 0, text: '第一行歌词' },
        { time: 10000, text: '第二行歌词' },
      ],
      activeLineIndex: 0,
      lyricsLoading: false,
      lyricsSearching: false,
      lyricColor: null,
      lyricScale: 1,
      titleScale: 1,
      ambientBlur: 0,
      lyricDelayMs: 0,
      sleepTimer: null,
      sleepRemainingMs: 0,
      insetTop: 0,
      insetBottom: 0,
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
    let tree: ReactTestRenderer.ReactTestRenderer;
    ReactTestRenderer.act(() => {
      tree = ReactTestRenderer.create(<PlayerLandscape {...props} />);
    });
    return tree!;
  };

  const labelsOf = (tree: ReactTestRenderer.ReactTestRenderer) =>
    tree.root
      .findAll(
        node =>
          typeof node.props.accessibilityLabel === 'string' &&
          typeof node.props.onPress === 'function',
      )
      .map(node => String(node.props.accessibilityLabel));

  it('手机横屏选择三栏时直接常驻右栏，不再回退成抽屉', () => {
    const tree = renderLandscape({ landscapeLayout: 'threepane' });
    const all = tree.root
      .findAllByType(Text)
      .map(node =>
        Array.isArray(node.props.children)
          ? node.props.children.join('')
          : String(node.props.children),
      )
      .join('|');
    expect(labelsOf(tree)).not.toContain('展开歌曲详情与待播列表');
    expect(all).toContain('接下来播放');
    expect(all).toContain('播放队列 · 3 首');
    expect(all).toContain('第一行歌词');
  });

  it('抽屉布局仍由右上按钮展开详情', () => {
    const tree = renderLandscape({ landscapeLayout: 'drawer' });
    expect(labelsOf(tree)).toContain('展开歌曲详情与待播列表');
  });

  it('沉浸布局播放 3.5 秒后自动隐藏控件，点击画面可再唤出', () => {
    jest.useFakeTimers();
    const tree = renderLandscape({ landscapeLayout: 'immersive' });
    const chromePointerEvents = () =>
      tree.root
        .findAll(node => node.props.testID === 'immersive-chrome')
        .map(node => node.props.pointerEvents);
    expect(labelsOf(tree)).toContain('隐藏播放控制');
    expect(chromePointerEvents().every(value => value === 'box-none')).toBe(true);

    ReactTestRenderer.act(() => {
      jest.advanceTimersByTime(3600);
    });
    expect(labelsOf(tree)).toContain('显示播放控制');
    expect(labelsOf(tree)).not.toContain('隐藏播放控制');
    expect(chromePointerEvents().every(value => value === 'none')).toBe(true);

    const reveal = tree.root
      .findAll(
        node =>
          node.props.accessibilityLabel === '显示播放控制' &&
          typeof node.props.onPress === 'function',
      )
      .at(-1);
    expect(reveal).toBeDefined();
    ReactTestRenderer.act(() => {
      reveal!.props.onPress();
    });
    expect(labelsOf(tree)).toContain('隐藏播放控制');
    expect(labelsOf(tree)).toContain('收起播放页');
    expect(chromePointerEvents().every(value => value === 'box-none')).toBe(true);
  });

  it('沉浸模式歌词逐行居中，圆盘舞台整块向左倾斜且没有逐行错位', () => {
    jest.useFakeTimers();
    const tree = renderLandscape({
      landscapeLayout: 'immersive',
      layout: 'disc',
    });
    const lyricTexts = tree.root.findAllByType(Text).filter(node => {
      const children = node.props.children;
      const text = Array.isArray(children)
        ? children.join('')
        : String(children);
      return text.includes('歌词');
    });
    expect(lyricTexts.length).toBeGreaterThan(0);
    lyricTexts.forEach(node => {
      const style = StyleSheet.flatten(node.props.style) as {
        textAlign?: string;
      };
      expect(style.textAlign).toBe('center');
    });

    const tilted = tree.root.findAll(node => {
      const style = StyleSheet.flatten(node.props.style) as {
        transform?: { rotateY?: string; scaleX?: number }[];
      } | null;
      return (
        style != null &&
        Array.isArray(style.transform) &&
        style.transform.some(item => item.rotateY === '-60deg')
      );
    });
    expect(tilted.length).toBeGreaterThan(0);
    const tiltStyle = StyleSheet.flatten(tilted[0].props.style) as {
      transform: { rotateY?: string; scaleX?: number }[];
    };
    const scaleX = tiltStyle.transform.find(
      item => typeof item.scaleX === 'number',
    );
    expect(scaleX?.scaleX).toBeCloseTo(2, 5);

    const lyricRows = tree.root.findAll(
      node =>
        typeof node.props.accessibilityLabel === 'string' &&
        node.props.accessibilityLabel.includes('歌词'),
    );
    expect(lyricRows.length).toBeGreaterThan(0);
    lyricRows.forEach(node => {
      const style = StyleSheet.flatten(node.props.style) as {
        marginLeft?: number;
      } | null;
      expect(style?.marginLeft).toBeUndefined();
    });
  });

  it('普通横版圆盘舞台也改成整块倾斜，不再是逐行错位', () => {
    const tree = renderLandscape({
      landscapeLayout: 'split',
      layout: 'disc',
    });
    const tilted = tree.root.findAll(node => {
      const style = StyleSheet.flatten(node.props.style) as {
        transform?: { rotateY?: string }[];
      } | null;
      return (
        style != null &&
        Array.isArray(style.transform) &&
        style.transform.some(item => item.rotateY === '-60deg')
      );
    });
    expect(tilted.length).toBeGreaterThan(0);
  });
});
