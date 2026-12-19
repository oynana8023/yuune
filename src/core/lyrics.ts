import type { LyricLine } from './types';

const TIME_TAG_RE = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;

function parseFraction(fraction: string | undefined): number {
  if (!fraction) {
    return 0;
  }
  if (fraction.length === 1) {
    return Number(fraction) * 100;
  }
  if (fraction.length === 2) {
    return Number(fraction) * 10;
  }
  return Number(fraction.slice(0, 3));
}

/** 解析 LRC 文本，返回按时间升序排列的歌词行；无时间轴时返回空数组。 */
export function parseLrc(lrc: string): LyricLine[] {
  if (!lrc) {
    return [];
  }
  const lines: LyricLine[] = [];
  const rawLines = lrc.replace(/\r\n?/g, '\n').split('\n');
  let offset = 0;

  for (const rawLine of rawLines) {
    const offsetMatch = /^\[offset:([+-]?\d+)\]$/i.exec(rawLine.trim());
    if (offsetMatch) {
      offset = Number(offsetMatch[1]) || 0;
      continue;
    }
    const times: number[] = [];
    TIME_TAG_RE.lastIndex = 0;
    let match: RegExpExecArray | null = TIME_TAG_RE.exec(rawLine);
    while (match) {
      const minutes = Number(match[1]) || 0;
      const seconds = Number(match[2]) || 0;
      const ms = minutes * 60000 + seconds * 1000 + parseFraction(match[3]);
      times.push(ms);
      match = TIME_TAG_RE.exec(rawLine);
    }
    if (times.length === 0) {
      continue;
    }
    const text = rawLine.replace(TIME_TAG_RE, '').trim();
    if (!text) {
      continue;
    }
    for (const time of times) {
      lines.push({ time, text });
    }
  }

  lines.sort((a, b) => a.time - b.time);
  const adjusted = offset
    ? lines.map(line => ({ ...line, time: Math.max(0, line.time + offset) }))
    : lines;
  return adjusted;
}

/** 返回当前位置对应的歌词行下标，找不到时返回 -1。 */
export function findActiveLineIndex(
  lines: LyricLine[],
  positionMs: number,
): number {
  if (lines.length === 0) {
    return -1;
  }
  let low = 0;
  let high = lines.length - 1;
  let result = -1;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    if (lines[mid].time <= positionMs) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return result;
}

export function formatTime(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) {
    return '0:00';
  }
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

export function formatDurationLabel(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return '--:--';
  }
  return formatTime(ms);
}
