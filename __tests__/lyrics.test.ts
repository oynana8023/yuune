import {
  findActiveLineIndex,
  formatDurationLabel,
  formatTime,
  parseLrc,
} from '../src/core/lyrics';

describe('parseLrc', () => {
  it('parses timestamped lines and sorts them', () => {
    const lines = parseLrc(
      '[00:12.50]第二句\n[00:03.00]第一句\n[00:20.00][00:40.00]副歌',
    );
    expect(lines.map(line => line.text)).toEqual([
      '第一句',
      '第二句',
      '副歌',
      '副歌',
    ]);
    expect(lines.map(line => line.time)).toEqual([3000, 12500, 20000, 40000]);
  });

  it('supports offset metadata and ignores invalid lines', () => {
    const lines = parseLrc('[offset:500]\n[00:01.00]你好\nno timestamp');
    expect(lines).toEqual([{ time: 1500, text: '你好' }]);
  });

  it('returns empty array for plain text or empty input', () => {
    expect(parseLrc('')).toEqual([]);
    expect(parseLrc('只有歌词没有时间轴')).toEqual([]);
  });
});

describe('findActiveLineIndex', () => {
  const lines = parseLrc('[00:01.00]a\n[00:05.00]b\n[00:09.00]c');

  it('finds the latest line at or before the position', () => {
    expect(findActiveLineIndex(lines, 0)).toBe(-1);
    expect(findActiveLineIndex(lines, 1000)).toBe(0);
    expect(findActiveLineIndex(lines, 6000)).toBe(1);
    expect(findActiveLineIndex(lines, 99999)).toBe(2);
  });

  it('returns -1 when there are no lines', () => {
    expect(findActiveLineIndex([], 5000)).toBe(-1);
  });
});

describe('time formatting', () => {
  it('formats milliseconds as m:ss', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(61000)).toBe('1:01');
    expect(formatTime(-5)).toBe('0:00');
  });

  it('formats unknown durations with fallback', () => {
    expect(formatDurationLabel(0)).toBe('--:--');
    expect(formatDurationLabel(125000)).toBe('2:05');
  });
});
