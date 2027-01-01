import {
  groupTracksByMatch,
  isMatchedTrack,
  runBatchMatch,
  summarizeMatch,
} from '../src/core/import/batchMatch';
import type { Track } from '../src/core/types';

function makeTrack(id: string, partial: Partial<Track> = {}): Track {
  return {
    id,
    source: 'pending',
    title: `歌曲 ${id}`,
    artist: '歌手',
    album: '',
    duration: 180000,
    uri: '',
    ...partial,
  };
}

describe('歌单一键匹配与分组', () => {
  it('按 source 区分已匹配与未匹配', () => {
    const tracks = [
      makeTrack('a'),
      makeTrack('b', { source: 'plugin', uri: 'https://cdn.example/b.mp3' }),
      makeTrack('c'),
      makeTrack('d', { source: 'local', uri: 'file:///d.mp3' }),
    ];
    expect(isMatchedTrack(tracks[0])).toBe(false);
    expect(isMatchedTrack(tracks[1])).toBe(true);
    const grouped = groupTracksByMatch(tracks);
    expect(grouped.matched.map(t => t.id)).toEqual(['b', 'd']);
    expect(grouped.unmatched.map(t => t.id)).toEqual(['a', 'c']);
    expect(summarizeMatch(tracks)).toEqual({
      total: 4,
      matched: 2,
      unmatched: 2,
      failed: 0,
    });
  });

  it('统计已确认无源的曲目数', () => {
    const tracks = [
      makeTrack('a', { matchFailedAt: 1000 }),
      makeTrack('b', { source: 'plugin', uri: 'https://cdn.example/b.mp3' }),
    ];
    expect(summarizeMatch(tracks).failed).toBe(1);
  });

  it('串行逐首匹配并回报实时进度', async () => {
    const tracks = [makeTrack('a'), makeTrack('b'), makeTrack('c')];
    const progress: number[] = [];
    const calls: string[] = [];
    const result = await runBatchMatch(
      tracks,
      async track => {
        calls.push(track.id);
        return track.id === 'b' ? null : { ...track, source: 'plugin', uri: 'https://cdn/x.mp3' };
      },
      { onProgress: p => progress.push(p.done) },
    );
    expect(calls).toEqual(['a', 'b', 'c']);
    expect(progress).toEqual([1, 2, 3]);
    expect(result.matchedIds).toEqual(['a', 'c']);
    expect(result.failedIds).toEqual(['b']);
    expect(result.aborted).toBe(false);
    expect(result.searchFailed).toBe(false);
  });

  it('音源整体故障立即中止，不把剩余曲目误判为无源', async () => {
    const tracks = [makeTrack('a'), makeTrack('b'), makeTrack('c')];
    let called = 0;
    const result = await runBatchMatch(tracks, async () => {
      called += 1;
      return undefined;
    });
    expect(called).toBe(1);
    expect(result.searchFailed).toBe(true);
    expect(result.aborted).toBe(true);
    expect(result.failedIds).toEqual([]);
  });

  it('用户取消时停止后续匹配', async () => {
    const tracks = [makeTrack('a'), makeTrack('b'), makeTrack('c')];
    let called = 0;
    const result = await runBatchMatch(
      tracks,
      async track => {
        called += 1;
        return { ...track, source: 'plugin', uri: 'https://cdn/x.mp3' };
      },
      { shouldAbort: () => called >= 2 },
    );
    expect(called).toBe(2);
    expect(result.aborted).toBe(true);
    expect(result.matchedIds).toEqual(['a', 'b']);
  });
});
