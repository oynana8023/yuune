const mockStorage = new Map<string, string>();

jest.mock('../src/native/bridge', () => ({
  storageGet: jest.fn(async (key: string) => mockStorage.get(key) ?? null),
  storageSet: jest.fn(async (key: string, value: string) => {
    mockStorage.set(key, value);
    return true;
  }),
  storageRemove: jest.fn(async (key: string) => {
    mockStorage.delete(key);
    return true;
  }),
}));

import {
  clearLyricOffsets,
  getLyricOffset,
  loadLyricOffsets,
  resetLyricOffset,
  resetLyricOffsetCacheForTest,
  setLyricOffset,
} from '../src/core/lyrics/lyricOffsets';

beforeEach(() => {
  mockStorage.clear();
  resetLyricOffsetCacheForTest();
});

describe('按曲目独立的歌词偏移', () => {
  it('每首歌各自保存，互不继承', async () => {
    await loadLyricOffsets();
    await setLyricOffset('track-a', 3000);
    await setLyricOffset('track-b', -1500);

    expect(getLyricOffset('track-a')).toBe(3000);
    expect(getLyricOffset('track-b')).toBe(-1500);
    // 未调整过的歌曲保持 0，不会继承上一首的偏移
    expect(getLyricOffset('track-c')).toBe(0);
    expect(getLyricOffset(null)).toBe(0);
  });

  it('偏移会持久化，重启后按曲目恢复', async () => {
    await loadLyricOffsets();
    await setLyricOffset('track-a', 2000);
    await setLyricOffset('track-b', -500);

    const raw = mockStorage.get('yuune.lyric.offsets.v1');
    expect(raw).toBeTruthy();
    // v0.90.0：存储统一为 { v, data } 信封，业务数据在 data 字段
    const saved = JSON.parse(raw as string) as { v: number; data: Record<string, number> };
    expect(saved.v).toBe(2);
    expect(saved.data).toEqual({ 'track-a': 2000, 'track-b': -500 });

    // 模拟重启：清空内存缓存后重新从存储加载
    resetLyricOffsetCacheForTest();
    expect(getLyricOffset('track-a')).toBe(0);
    await loadLyricOffsets();
    expect(getLyricOffset('track-a')).toBe(2000);
    expect(getLyricOffset('track-b')).toBe(-500);
  });

  it('超出范围会被夹取，归零会删除该曲目的记录', async () => {
    await loadLyricOffsets();
    await setLyricOffset('track-a', 99999);
    expect(getLyricOffset('track-a')).toBe(5000);

    await setLyricOffset('track-a', -99999);
    expect(getLyricOffset('track-a')).toBe(-5000);

    await resetLyricOffset('track-a');
    expect(getLyricOffset('track-a')).toBe(0);
    const saved = JSON.parse(
      mockStorage.get('yuune.lyric.offsets.v1') as string,
    ) as { v: number; data: Record<string, number> };
    expect(saved.data).toEqual({});
  });

  it('读取到损坏数据时忽略非法项', async () => {
    mockStorage.set(
      'yuune.lyric.offsets.v1',
      JSON.stringify({ good: 1200, bad: 'abc', nan: null, zero: 0 }),
    );
    await loadLyricOffsets();
    expect(getLyricOffset('good')).toBe(1200);
    expect(getLyricOffset('bad')).toBe(0);
    expect(getLyricOffset('nan')).toBe(0);
    expect(getLyricOffset('zero')).toBe(0);
  });

  it('清空数据会清掉所有偏移', async () => {
    await loadLyricOffsets();
    await setLyricOffset('track-a', 1000);
    await clearLyricOffsets();
    expect(getLyricOffset('track-a')).toBe(0);
    const cleared = JSON.parse(
      mockStorage.get('yuune.lyric.offsets.v1') as string,
    ) as { v: number; data: Record<string, number> };
    expect(cleared.data).toEqual({});
  });
});
