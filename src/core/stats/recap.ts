import type { PlayEvent } from '../types';

export interface RankedItem {
  key: string;
  title: string;
  subtitle: string;
  count: number;
}

export interface DailyCount {
  label: string;
  count: number;
}

export interface RecapSummary {
  totalPlays: number;
  totalMinutes: number;
  topTracks: RankedItem[];
  topArtists: RankedItem[];
  daily: DailyCount[];
  recent: PlayEvent[];
}

export const MAX_HISTORY = 300;

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

function startOfDay(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

export function buildRecap(
  history: PlayEvent[],
  now: number = Date.now(),
  days = 7,
): RecapSummary {
  const totalPlays = history.length;
  const totalMs = history.reduce(
    (sum, item) => sum + Math.max(0, item.listenedMs ?? 0),
    0,
  );

  const trackMap = new Map<string, RankedItem>();
  const artistMap = new Map<string, number>();

  for (const event of history) {
    const existing = trackMap.get(event.trackId);
    if (existing) {
      existing.count += 1;
    } else {
      trackMap.set(event.trackId, {
        key: event.trackId,
        title: event.title,
        subtitle: event.artist,
        count: 1,
      });
    }
    artistMap.set(event.artist, (artistMap.get(event.artist) ?? 0) + 1);
  }

  const topTracks = Array.from(trackMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const topArtists = Array.from(artistMap.entries())
    .map(([artist, count]) => ({
      key: artist,
      title: artist,
      subtitle: `${count} 次播放`,
      count,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const today = startOfDay(now);
  const buckets = new Map<number, number>();
  for (let i = days - 1; i >= 0; i -= 1) {
    buckets.set(today - i * 86400000, 0);
  }
  for (const event of history) {
    const day = startOfDay(event.playedAt);
    if (buckets.has(day)) {
      buckets.set(day, (buckets.get(day) ?? 0) + 1);
    }
  }
  const daily: DailyCount[] = Array.from(buckets.entries()).map(
    ([day, count]) => ({
      label: WEEKDAYS[new Date(day).getDay()],
      count,
    }),
  );

  return {
    totalPlays,
    totalMinutes: Math.round(totalMs / 60000),
    topTracks,
    topArtists,
    daily,
    recent: history.slice(0, 30),
  };
}
