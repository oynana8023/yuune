import {
  LYRIC_GOLDEN,
  LYRIC_TILT_DEG,
  LYRIC_TILT_SCALE,
  computeImmersiveLyrics,
  lyricDistanceOpacity,
  lyricDistanceScale,
  lyricLineGap,
  lyricLineHeightFactor,
} from '../src/features/player/lyricLayout';

describe('歌词黄金比例排版', () => {
  it('字号按 1 / .618 / .382 / .236 递减', () => {
    expect(lyricDistanceScale(0)).toBe(1);
    expect(lyricDistanceScale(1)).toBeCloseTo(LYRIC_GOLDEN, 6);
    expect(lyricDistanceScale(2)).toBeCloseTo(LYRIC_GOLDEN ** 2, 6);
    expect(lyricDistanceScale(3)).toBeCloseTo(LYRIC_GOLDEN ** 3, 6);
    expect(lyricDistanceScale(-1)).toBeCloseTo(lyricDistanceScale(1), 6);
  });

  it('行距与行高按黄金比例，透明度随距离衰减', () => {
    expect(lyricLineGap(30, 0)).toBeCloseTo(30 * 0.382, 6);
    expect(lyricLineGap(30, 1)).toBeCloseTo(30 * 0.382, 6);
    expect(lyricLineGap(30, 2)).toBeCloseTo(30 * 0.236, 6);
    expect(lyricLineHeightFactor(0)).toBe(1.28);
    expect(lyricLineHeightFactor(1)).toBe(1.45);
    expect(lyricLineHeightFactor(2)).toBe(1.5);
    expect(lyricDistanceOpacity(0)).toBe(1);
    expect(lyricDistanceOpacity(1)).toBeGreaterThan(lyricDistanceOpacity(2));
    expect(lyricDistanceOpacity(2)).toBeGreaterThan(lyricDistanceOpacity(3));
  });

  it('圆盘舞台整块向左倾斜 60°，并用 scaleX 反补偿投影压缩', () => {
    expect(LYRIC_TILT_DEG).toBe(60);
    expect(LYRIC_TILT_SCALE).toBeCloseTo(2, 6);
  });

  it('沉浸模式按高度给 3 / 5 / 7 行，整块不超出安全区', () => {
    const cases: [number, number, number][] = [
      [240, 3, 3.836],
      [380, 5, 5.454],
      [760, 7, 6.478],
    ];
    for (const [height, lineCount, blockFactor] of cases) {
      const metrics = computeImmersiveLyrics({ width: 800, height });
      expect(metrics.lineCount).toBe(lineCount);
      expect(metrics.fontSize).toBeGreaterThanOrEqual(16);
      const total = metrics.fontSize * blockFactor + metrics.breathing * 2;
      expect(total).toBeLessThanOrEqual(height + 0.01);
    }
  });

  it('手机横屏 380dp 高的当前行字号明显大于旧版约 30dp', () => {
    const metrics = computeImmersiveLyrics({ width: 800, height: 380 });
    expect(metrics.fontSize).toBeGreaterThan(40);
    expect(metrics.breathing).toBeGreaterThanOrEqual(14);
    expect(metrics.breathing).toBeLessThanOrEqual(40);
  });

  it('用户字号倍率生效，但不会把整块撑出安全区', () => {
    const normal = computeImmersiveLyrics({ width: 800, height: 380 });
    const big = computeImmersiveLyrics({
      width: 800,
      height: 380,
      lyricScale: 1.3,
    });
    expect(big.fontSize).toBeGreaterThanOrEqual(normal.fontSize);
    const total = big.fontSize * 5.454 + big.breathing * 2;
    expect(total).toBeLessThanOrEqual(380 + 0.01);
  });

  it('矮屏自动降为 3 行，宽屏文本块封顶 760dp', () => {
    const small = computeImmersiveLyrics({ width: 640, height: 280 });
    expect(small.lineCount).toBe(3);
    const wide = computeImmersiveLyrics({ width: 1600, height: 700 });
    expect(wide.blockWidth).toBe(760);
    const phone = computeImmersiveLyrics({ width: 800, height: 380 });
    expect(phone.blockWidth).toBeCloseTo((800 - 0) * 0.72, 6);
  });
});
