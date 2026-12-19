import {
  LAYOUT_LABELS,
  nextLayout,
  nextRepeatMode,
  REPEAT_LABELS,
  resolveNextIndex,
  resolvePreviousIndex,
  uniqTracks,
} from '../src/core/player/queue';

describe('repeat and layout cycles', () => {
  it('cycles repeat modes', () => {
    expect(nextRepeatMode('off')).toBe('all');
    expect(nextRepeatMode('all')).toBe('one');
    expect(nextRepeatMode('one')).toBe('off');
    expect(REPEAT_LABELS.one).toBe('单曲循环');
  });

  it('cycles the three player layouts', () => {
    expect(nextLayout('minimal')).toBe('cover');
    expect(nextLayout('cover')).toBe('theater');
    expect(nextLayout('theater')).toBe('minimal');
    expect(Object.keys(LAYOUT_LABELS)).toHaveLength(3);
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
