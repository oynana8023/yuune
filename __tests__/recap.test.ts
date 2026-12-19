import { MAX_HISTORY, buildRecap } from '../src/core/stats/recap';
import type { PlayEvent } from '../src/core/types';

function event(
  trackId: string,
  title: string,
  artist: string,
  playedAt: number,
  durationMs: number,
): PlayEvent {
  return {
    trackId,
    title,
    artist,
    album: '',
    playedAt,
    durationMs,
    listenedMs: durationMs,
  };
}

describe('buildRecap', () => {
  const now = new Date(2026, 11, 19, 12, 0, 0).getTime();
  const day = 86400000;

  const history: PlayEvent[] = [
    event('1', '晴天', '周杰伦', now, 270000),
    event('2', '稻香', '周杰伦', now - day, 220000),
    event('1', '晴天', '周杰伦', now - 2 * day, 270000),
    event('3', '夜曲', '其他', now - 10 * day, 180000),
  ];

  it('aggregates totals, top tracks and top artists', () => {
    const recap = buildRecap(history, now, 7);
    expect(recap.totalPlays).toBe(4);
    expect(recap.totalMinutes).toBe(16);
    expect(recap.topTracks[0]).toMatchObject({
      key: '1',
      title: '晴天',
      count: 2,
    });
    expect(recap.topArtists[0]).toMatchObject({
      title: '周杰伦',
      count: 3,
    });
    expect(recap.recent).toHaveLength(4);
  });

  it('buckets the last seven days with local weekday labels', () => {
    const recap = buildRecap(history, now, 7);
    expect(recap.daily).toHaveLength(7);
    expect(recap.daily.reduce((sum, item) => sum + item.count, 0)).toBe(3);
    expect(recap.daily[6].count).toBe(1);
    expect(recap.daily[5].count).toBe(1);
    expect(recap.daily[4].count).toBe(1);
    expect(recap.daily[0].count).toBe(0);
  });

  it('counts actual listened time instead of full track duration', () => {
    const shortListens: PlayEvent[] = [
      { ...event('1', '晴天', '周杰伦', now, 270000), listenedMs: 15000 },
      {
        ...event('2', '稻香', '周杰伦', now - 1000, 220000),
        listenedMs: 20000,
      },
      {
        trackId: '3',
        title: '旧记录',
        artist: '某歌手',
        album: '',
        playedAt: now - 2000,
        durationMs: 240000,
      },
    ];
    const recap = buildRecap(shortListens, now, 7);
    expect(recap.totalMinutes).toBe(1);
    expect(recap.totalPlays).toBe(3);
  });

  it('handles an empty history safely', () => {
    const recap = buildRecap([], now, 7);
    expect(recap.totalPlays).toBe(0);
    expect(recap.topTracks).toEqual([]);
    expect(recap.daily.every(item => item.count === 0)).toBe(true);
    expect(MAX_HISTORY).toBeGreaterThan(0);
  });
});
