import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text } from 'react-native';
import type { Track } from '../src/core/types';

const mockFetchCollection = jest.fn();
const mockPlayTrack = jest.fn(async () => {});
const mockPop = jest.fn();
const mockOpenTrackMenu = jest.fn();
let mockCurrentTrack: Track | null = null;
let mockStatus = 'idle';

jest.mock('../src/core/plugins/PluginProvider', () => ({
  usePlugins: () => ({ fetchCollection: mockFetchCollection }),
}));

jest.mock('../src/core/player/PlayerProvider', () => ({
  usePlayer: () => ({
    playTrack: mockPlayTrack,
    currentTrack: mockCurrentTrack,
    status: mockStatus,
  }),
}));

jest.mock('../src/features/track/TrackMenuProvider', () => ({
  useTrackMenu: () => ({ openTrackMenu: mockOpenTrackMenu }),
}));

jest.mock('../src/features/navigation/NavigationProvider', () => ({
  useNavigation: () => ({ pop: mockPop }),
}));

jest.mock('../src/features/player/MiniPlayer', () => ({
  MiniPlayer: () => null,
}));

jest.mock('../src/design/components/AmbientBackdrop', () => ({
  AmbientBackdrop: () => null,
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('../src/design/theme', () => ({
  useTheme: () => ({
    mode: 'light',
    colors: {
      background: '#fbfbf9',
      surface: '#f3f3f1',
      border: '#dadad5',
      text: '#1c1c1e',
      textMuted: '#77787c',
      accent: '#5b5bd6',
      accentSoft: '#ececfb',
      shadow: '#000000',
    },
    reducedMotion: true,
  }),
}));

import { SourceCollectionScreen } from '../src/features/search/SourceCollectionScreen';

const parent: Track = {
  id: 'plugin:yuune.bilibili:BV1col',
  source: 'plugin',
  title: '2026抖音热歌合集',
  artist: '音乐歌单up',
  album: '2026抖音热歌合集',
  duration: 6558000,
  uri: '',
  artworkUri: 'https://example.com/cover.jpg',
  pluginId: 'yuune.bilibili',
  raw: { bvid: 'BV1col', _isCollection: 'true' },
};

const items: Track[] = [
  {
    id: 'plugin:yuune.bilibili:BV1col#111',
    source: 'plugin',
    title: '第一首热歌',
    artist: '音乐歌单up',
    album: '2026抖音热歌合集',
    duration: 180000,
    uri: '',
    pluginId: 'yuune.bilibili',
  },
  {
    id: 'plugin:yuune.bilibili:BV1col#222',
    source: 'plugin',
    title: '第二首热歌',
    artist: '音乐歌单up',
    album: '2026抖音热歌合集',
    duration: 200000,
    uri: '',
    pluginId: 'yuune.bilibili',
  },
];

const textsOf = (tree: ReactTestRenderer.ReactTestRenderer) =>
  tree.root
    .findAllByType(Text)
    .map(node =>
      Array.isArray(node.props.children)
        ? node.props.children.join('')
        : String(node.props.children),
    )
    .join('|');

const pressByLabel = (
  tree: ReactTestRenderer.ReactTestRenderer,
  label: string,
) => {
  const target = tree.root
    .findAll(
      node =>
        node.props.accessibilityLabel === label &&
        typeof node.props.onPress === 'function',
    )
    .at(-1);
  expect(target).toBeDefined();
  ReactTestRenderer.act(() => {
    target!.props.onPress();
  });
};

describe('合集二级页', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockFetchCollection.mockReset();
    mockPlayTrack.mockReset();
    mockPop.mockReset();
    mockOpenTrackMenu.mockReset();
    mockCurrentTrack = null;
    mockStatus = 'idle';
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  const renderScreen = async (fromPlayer = false) => {
    let tree: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <SourceCollectionScreen
          route={{ name: 'sourceCollection', track: parent, fromPlayer }}
        />,
      );
    });
    return tree!;
  };

  it('进入后拉取合集曲目并展示标题、总数与列表', async () => {
    mockFetchCollection.mockResolvedValue(items);
    const tree = await renderScreen();
    expect(mockFetchCollection).toHaveBeenCalledWith(parent);
    const all = textsOf(tree);
    expect(all).toContain('2026抖音热歌合集');
    expect(all).toContain('音乐歌单up');
    expect(all).toContain('共 2 首');
    expect(all).toContain('6 分钟');
    expect(all).toContain('第一首热歌');
    expect(all).toContain('第二首热歌');
  });

  it('点合集里的歌会以整个合集为队列播放，并留在合集页继续挑选', async () => {
    mockFetchCollection.mockResolvedValue(items);
    const tree = await renderScreen();
    pressByLabel(tree, '第二首热歌 音乐歌单up');
    expect(mockPlayTrack).toHaveBeenCalledWith(items[1], items);
    expect(mockPop).not.toHaveBeenCalled();
  });

  it('从播放页歌手搜索进入时，选歌后回到正在播放', async () => {
    mockFetchCollection.mockResolvedValue(items);
    const tree = await renderScreen(true);
    pressByLabel(tree, '第一首热歌 音乐歌单up');
    expect(mockPlayTrack).toHaveBeenCalledWith(items[0], items);
    expect(mockPop).toHaveBeenCalledTimes(2);
  });

  it('读取失败时显示原因并可重试', async () => {
    mockFetchCollection
      .mockRejectedValueOnce(new Error('音源触发风控，请稍后再试'))
      .mockResolvedValueOnce(items);
    const tree = await renderScreen();
    expect(textsOf(tree)).toContain('音源触发风控，请稍后再试');
    pressByLabel(tree, '重试');
    await ReactTestRenderer.act(async () => {});
    expect(mockFetchCollection).toHaveBeenCalledTimes(2);
    expect(textsOf(tree)).toContain('第一首热歌');
  });

  it('播放全部从第一首开始，并把整个合集作为播放队列', async () => {
    mockFetchCollection.mockResolvedValue(items);
    const tree = await renderScreen();
    pressByLabel(tree, '播放全部');
    expect(mockPlayTrack).toHaveBeenCalledWith(items[0], items);
  });
});
