import {
  LAYOUT_LABELS,
  mapWithConcurrency,
  needsTrackResolution,
  nextLayout,
  nextRepeatMode,
  REPEAT_LABELS,
  RESOLVED_URL_TTL_MS,
  resolveNextIndex,
  resolvePreviousIndex,
  uniqTracks,
} from '../src/core/player/queue';
import type { Track } from '../src/core/types';

describe('repeat and layout cycles', () => {
  it('cycles repeat modes', () => {
    expect(nextRepeatMode('off')).toBe('all');
    expect(nextRepeatMode('all')).toBe('one');
    expect(nextRepeatMode('one')).toBe('off');
    expect(REPEAT_LABELS.one).toBe('单曲循环');
  });

  it('cycles the four player stages with neutral labels', () => {
    expect(nextLayout('minimal')).toBe('theater');
    expect(nextLayout('theater')).toBe('cover');
    expect(nextLayout('cover')).toBe('disc');
    expect(nextLayout('disc')).toBe('minimal');
    expect(Object.keys(LAYOUT_LABELS)).toHaveLength(4);
    expect(LAYOUT_LABELS.minimal).toBe('舞台 1');
    expect(LAYOUT_LABELS.theater).toBe('舞台 2');
    expect(LAYOUT_LABELS.cover).toBe('舞台 3');
    expect(LAYOUT_LABELS.disc).toBe('舞台 4');
  });
});

describe('queue index resolution', () => {
  it('handles repeat off at the end', () => {
    expect(resolveNextIndex(0, 3, 'off')).toBe(1);
    expect(resolveNextIndex(2, 3, 'off')).toBe(-1);
    expect(resolveNextIndex(0, 0, 'off')).toBe(-1);
  });

  it('loops on repeat all and stays on repeat one', () => {
    expect(resolveNextIndex(2, 3, 'all')).toBe(0);
    expect(resolveNextIndex(1, 3, 'one')).toBe(1);
  });

  it('clamps previous index at zero', () => {
    expect(resolvePreviousIndex(2, 3)).toBe(1);
    expect(resolvePreviousIndex(0, 3)).toBe(0);
    expect(resolvePreviousIndex(0, 0)).toBe(-1);
  });

  it('removes duplicate tracks by id', () => {
    const tracks = [
      { id: 'a', title: 'A' },
      { id: 'b', title: 'B' },
      { id: 'a', title: 'A2' },
    ];
    expect(uniqTracks(tracks).map(item => item.title)).toEqual(['A', 'B']);
  });
});

function pluginTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: 'plugin:demo:1',
    source: 'plugin',
    title: '晴天',
    artist: '周杰伦',
    album: '叶惠美',
    duration: 269000,
    uri: '',
    pluginId: 'demo',
    ...overrides,
  };
}

describe('plugin playback resolution', () => {
  it('skips local and unresolvable direct plugin tracks', () => {
    expect(
      needsTrackResolution({
        ...pluginTrack(),
        id: 'local:1',
        source: 'local',
        uri: 'content://media/1',
      }),
    ).toBe(false);
    expect(
      needsTrackResolution(pluginTrack({ uri: 'https://cdn.test/1.mp3' })),
    ).toBe(false);
    expect(needsTrackResolution(pluginTrack({ uri: '' }))).toBe(true);
  });

  it('refreshes expired resolved URLs while reusing fresh ones', () => {
    const now = 10_000_000;
    const resolved = pluginTrack({
      uri: 'https://cdn.test/tmp.mp3',
      resolved: true,
      resolvedAt: now - 1000,
      originalUri: '',
    });
    expect(needsTrackResolution(resolved, now)).toBe(false);
    expect(needsTrackResolution(resolved, now + RESOLVED_URL_TTL_MS + 1)).toBe(
      true,
    );
    expect(
      needsTrackResolution({ ...resolved, resolvedAt: undefined }, now),
    ).toBe(true);
  });

  it('maps with bounded concurrency and preserves order', async () => {
    let active = 0;
    let peak = 0;
    const results = await mapWithConcurrency(
      [1, 2, 3, 4, 5],
      2,
      async value => {
        active += 1;
        peak = Math.max(peak, active);
        await Promise.resolve();
        active -= 1;
        return value * 10;
      },
    );
    expect(results).toEqual([10, 20, 30, 40, 50]);
    expect(peak).toBeLessThanOrEqual(2);
  });
});
