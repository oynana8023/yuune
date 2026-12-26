import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { PlayerProvider, usePlayer } from '../src/core/player/PlayerProvider';
import type { Track } from '../src/core/types';

const mockResolveTrack = jest.fn();
const mockPlayQueue = jest.fn(async (..._args: unknown[]) => true);
const mockAppendQueueItem = jest.fn(async (_track: Track) => {});
let mockPlaybackListener:
  | ((event: Record<string, unknown>) => void)
  | null = null;

jest.mock('../src/core/settings/SettingsProvider', () => ({
  useSettings: () => ({
    settings: {
      playback: { defaultRepeat: 'all', defaultShuffle: false },
    },
    loaded: true,
    updateSettings: jest.fn(),
  }),
}));

jest.mock('../src/core/library/LibraryProvider', () => ({
  useLibrary: () => ({
    recordPlay: jest.fn(() => Date.now()),
    recordListenTime: jest.fn(),
  }),
}));

jest.mock('../src/core/plugins/PluginProvider', () => ({
  usePlugins: () => ({
    resolveTrack: (track: Track) => mockResolveTrack(track),
    findSourceCandidates: jest.fn(async () => []),
  }),
}));

jest.mock('../src/native/bridge', () => ({
  isNativeAvailable: true,
  playerAppendQueueItem: (track: Track) => mockAppendQueueItem(track),
  playerClearQueue: jest.fn(async () => true),
  playerGetState: jest.fn(async () => ({
    status: 'idle',
    index: -1,
    position: 0,
    duration: 0,
    playing: false,
    buffering: false,
  })),
  playerInsertNext: jest.fn(async () => {}),
  playerPause: jest.fn(async () => true),
  playerPlayQueue: (...args: unknown[]) => mockPlayQueue(...args),
  playerRemoveAt: jest.fn(async () => {}),
  playerResume: jest.fn(async () => true),
  playerSeek: jest.fn(async () => {}),
  playerSeekToIndex: jest.fn(async () => {}),
  playerSetRepeatMode: jest.fn(async () => true),
  playerSetShuffle: jest.fn(async () => true),
  playerSetSleepTimer: jest.fn(async () => true),
  playerSetVolume: jest.fn(async () => true),
  playerSkipNext: jest.fn(async () => {}),
  playerSkipPrevious: jest.fn(async () => {}),
  requestNotificationPermission: jest.fn(async () => true),
  subscribePlaybackState: (
    listener: (event: Record<string, unknown>) => void,
  ) => {
    mockPlaybackListener = listener;
    return { remove: jest.fn() };
  },
  subscribeUiEvent: jest.fn(() => ({ remove: jest.fn() })),
  storageGet: jest.fn(async () => null),
  storageSet: jest.fn(async () => true),
  storageRemove: jest.fn(async () => true),
  appendAppLog: jest.fn(async () => true),
}));

function makeTracks(count: number): Track[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `plugin:yuune-bilibili:BV${index}`,
    source: 'plugin' as const,
    title: `歌曲 ${index}`,
    artist: '歌手',
    album: '专辑',
    duration: 180000,
    uri: '',
    pluginId: 'yuune-bilibili',
  }));
}

async function flush() {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
  }
}

describe('PlayerProvider 局部原生窗口对齐', () => {
  beforeEach(() => {
    mockResolveTrack.mockReset();
    mockPlayQueue.mockClear();
    mockAppendQueueItem.mockClear();
    mockPlaybackListener = null;
  });

  test('点第 60 首立即切换显示，解析后原生只提交该曲，窗口下标映射回 60', async () => {
    jest.useFakeTimers();
    const tracks = makeTracks(80);
    let releaseResolver: (() => void) | null = null;
    const resolverGate = new Promise<void>(resolve => {
      releaseResolver = resolve;
    });
    mockResolveTrack.mockImplementation(async (track: Track) => {
      await resolverGate;
      return {
        ...track,
        uri: `https://cdn.example/${track.id}.mp3`,
        resolved: true,
        resolvedAt: Date.now(),
      };
    });

    let api: ReturnType<typeof usePlayer> | null = null;
    function Probe() {
      api = usePlayer();
      return null;
    }

    let tree: ReactTestRenderer.ReactTestRenderer | undefined;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <PlayerProvider>
          <Probe />
        </PlayerProvider>,
      );
      await flush();
    });

    await ReactTestRenderer.act(async () => {
      void api!.playTrack(tracks[60], tracks);
      await flush();
    });
    // 解析尚未完成也要立刻显示用户点的第 60 首，而不是上一首
    expect(api!.currentIndex).toBe(60);
    expect(api!.currentTrack?.id).toBe(tracks[60].id);
    expect(api!.status).toBe('loading');

    releaseResolver!();
    await ReactTestRenderer.act(async () => {
      await flush();
      await flush();
    });

    // 原生队列只提交起始曲，且 index=0，避免空 url 被原生跳过造成下标错位
    expect(mockPlayQueue).toHaveBeenCalledTimes(1);
    const [queuedTracks, startIndex] = mockPlayQueue.mock.calls[0] as unknown as [
      Track[],
      number,
    ];
    expect(queuedTracks).toHaveLength(1);
    expect(queuedTracks[0].id).toBe(tracks[60].id);
    expect(startIndex).toBe(0);

    // 后台先等首响再逐首预解析：750ms 初始延迟 + 每首 500ms 间隔，窗口 3 首
    const advance = async (ms: number) => {
      await ReactTestRenderer.act(async () => {
        jest.advanceTimersByTime(ms);
        await flush();
      });
    };
    await advance(800);
    await advance(520);
    await advance(520);
    expect(mockAppendQueueItem.mock.calls.map(call => call[0].id)).toEqual([
      tracks[61].id,
      tracks[62].id,
      tracks[63].id,
    ]);

    // 原生 index=0 对应 App 第 60 首：不覆盖当前曲目
    await ReactTestRenderer.act(async () => {
      mockPlaybackListener?.({
        status: 'playing',
        index: 0,
        mediaId: tracks[60].id,
        position: 0,
        duration: 180000,
        playing: true,
        buffering: false,
      });
      await flush();
    });
    expect(api!.currentIndex).toBe(60);
    expect(api!.currentTrack?.id).toBe(tracks[60].id);
    expect(api!.status).toBe('playing');

    // 原生切到窗口第 2 项 => App 第 62 首
    await ReactTestRenderer.act(async () => {
      mockPlaybackListener?.({
        status: 'playing',
        index: 2,
        mediaId: tracks[62].id,
        position: 0,
        duration: 180000,
        playing: true,
        buffering: false,
      });
      await flush();
    });
    expect(api!.currentIndex).toBe(62);
    expect(api!.currentTrack?.id).toBe(tracks[62].id);

    // 原生下标偶发错位时，窗口内的 mediaId 仍能校准回正确曲目
    await ReactTestRenderer.act(async () => {
      mockPlaybackListener?.({
        status: 'playing',
        index: 0,
        mediaId: tracks[63].id,
        position: 0,
        duration: 180000,
        playing: true,
        buffering: false,
      });
      await flush();
    });
    expect(api!.currentIndex).toBe(63);

    // 上一轮队列的迟到事件（不在当前原生窗口内）直接忽略，不会把播放页拉回旧歌
    await ReactTestRenderer.act(async () => {
      mockPlaybackListener?.({
        status: 'playing',
        index: 0,
        mediaId: tracks[59].id,
        position: 0,
        duration: 180000,
        playing: true,
        buffering: false,
      });
      await flush();
    });
    expect(api!.currentIndex).toBe(63);

    await ReactTestRenderer.act(async () => {
      tree?.unmount();
      await flush();
    });
    jest.useRealTimers();
  });

  test('解析失败时停留在用户点的曲目并标记 error', async () => {
    const tracks = makeTracks(10);
    mockResolveTrack.mockRejectedValue(new Error('风控 412 冷却中'));
    let api: ReturnType<typeof usePlayer> | null = null;
    function Probe() {
      api = usePlayer();
      return null;
    }
    let tree: ReactTestRenderer.ReactTestRenderer | undefined;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <PlayerProvider>
          <Probe />
        </PlayerProvider>,
      );
      await flush();
    });

    await ReactTestRenderer.act(async () => {
      await api!.playTrack(tracks[7], tracks);
      await flush();
    });
    expect(api!.currentIndex).toBe(7);
    expect(api!.currentTrack?.id).toBe(tracks[7].id);
    expect(api!.status).toBe('error');

    await ReactTestRenderer.act(async () => {
      tree?.unmount();
      await flush();
    });
  });
});
