import {
  computeImmersiveLyrics,
  computeKineticTilt,
  computeLyricWindowHeight,
  computePortraitLyricViewport,
  computeStageLyricMetrics,
  fitLyricLineFont,
  KINETIC_PROJECT_RATIO,
  LYRIC_GOLDEN,
  LYRIC_TILT_DEG,
  LYRIC_TILT_PERSPECTIVE,
  LYRIC_TILT_SCALE,
  lyricDistanceOpacity,
  lyricDistanceScale,
  lyricLineGap,
  lyricLineHeightFactor,
  STAGE_LYRIC_BASE,
  stageLyricBase,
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

  it('倾斜后的投影宽恰为黄金比例，视觉中心被补偿拉回正中', () => {
    for (const available of [560, 800, 1080, 1400]) {
      const tilt = computeKineticTilt(available);
      expect(tilt.perspective).toBe(LYRIC_TILT_PERSPECTIVE);
      expect(tilt.projectedWidth).toBeCloseTo(available * LYRIC_GOLDEN, 0);
      expect(tilt.contentWidth).toBeLessThan(available);
      // 投影左右对称：左右各留 (1 - .618)/2 的呼吸距
      const margin = (available - tilt.projectedWidth) / 2;
      expect(margin).toBeCloseTo(available * 0.191, 0);
      // 补偿方向向左且幅度为正
      expect(tilt.offsetX).toBeLessThan(0);
    }
  });

  it('透视距离足够大时近端放大被限制在黄金比例余量内，字不出界', () => {
    // 手机横屏沉浸：可用宽约 800
    const tilt = computeKineticTilt(800);
    const a = Math.tan((LYRIC_TILT_DEG * Math.PI) / 180) / LYRIC_TILT_PERSPECTIVE;
    const half = tilt.contentWidth / 2;
    // 补偿后近端（右）最远点距容器中心不超过黄金比例半宽，绝不出界
    const near = half / (1 - a * half); // 近端（右）最远点
    expect(near + tilt.offsetX).toBeLessThanOrEqual((800 * 0.618) / 2 + 1);
    // 近端放大被明显抑制（v0.46 的 perspective 900 会放大到 1.67 倍）
    expect(near / half).toBeLessThan(1.3);
    // 远端压缩有限，左右不会失衡到难看
    const far = half / (1 + a * half);
    expect(near / far).toBeLessThan(1.6);
  });

  it('竖屏窄宽度下同样居中且不越界', () => {
    const tilt = computeKineticTilt(360);
    expect(tilt.contentWidth).toBeGreaterThan(160);
    expect(tilt.projectedWidth).toBeCloseTo(360 * LYRIC_GOLDEN, 0);
    expect(tilt.offsetX).toBeLessThan(0);
  });

  it('行数按视口高度自适应填满上下空间，不再固定 5 / 7 行', () => {
    const low = computeImmersiveLyrics({ width: 800, height: 240 });
    expect(low.lineCount).toBe(3);
    const mid = computeImmersiveLyrics({ width: 800, height: 380 });
    expect(mid.lineCount).toBeGreaterThan(3);
    const tall = computeImmersiveLyrics({ width: 800, height: 760 });
    expect(tall.lineCount).toBeGreaterThan(mid.lineCount);
    // 行数自适应后字号仍是统一基准，不会因为填满空间而变化
    expect(mid.fontSize).toBe(stageLyricBase(true, true, 1));
    expect(tall.fontSize).toBe(stageLyricBase(false, true, 1));
  });

  it('自适应行数下窗口加呼吸区仍不超过视口', () => {
    for (const height of [240, 380, 760]) {
      const metrics = computeImmersiveLyrics({ width: 800, height });
      expect(metrics.fontSize).toBeGreaterThanOrEqual(16);
      const total =
        computeLyricWindowHeight(metrics.fontSize, metrics.lineCount) +
        metrics.breathing * 2;
      expect(total).toBeLessThanOrEqual(height + 0.01);
    }
  });

  it('手机横屏 380dp 高的当前行字号与普通模式同源，不再突然放大', () => {
    const metrics = computeImmersiveLyrics({ width: 800, height: 380 });
    expect(metrics.fontSize).toBe(stageLyricBase(true, true, 1));
    expect(metrics.fontSize).toBeLessThanOrEqual(38);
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

  it('宽屏文本块封顶 760dp，矮屏窗口加呼吸区不超视口', () => {
    const small = computeImmersiveLyrics({ width: 640, height: 280 });
    const total =
      computeLyricWindowHeight(small.fontSize, small.lineCount) +
      small.breathing * 2;
    expect(total).toBeLessThanOrEqual(280.01);
    const wide = computeImmersiveLyrics({ width: 1600, height: 700 });
    expect(wide.blockWidth).toBe(760);
    const phone = computeImmersiveLyrics({ width: 800, height: 380 });
    expect(phone.blockWidth).toBeCloseTo(800 * 0.94, 6);
  });

  it('圆盘倾斜块目标投影占比提高到 0.96，充分利用可用宽', () => {
    for (const available of [260, 336, 560, 800]) {
      const tilt = computeKineticTilt(available, KINETIC_PROJECT_RATIO);
      expect(tilt.projectedWidth).toBeCloseTo(available * KINETIC_PROJECT_RATIO, 0);
      expect(tilt.offsetX).toBeLessThan(0);
      const margin = (available - tilt.projectedWidth) / 2;
      expect(margin).toBeLessThan(available * 0.03);
    }
  });

  it('四套舞台共用同一字号基准，沉浸模式仅受控提升 12%', () => {
    expect(stageLyricBase(false, false, 1)).toBe(STAGE_LYRIC_BASE);
    expect(stageLyricBase(false, true, 1)).toBe(29);
    expect(stageLyricBase(false, false, 1.5)).toBe(38);
    expect(stageLyricBase(false, true, 1.5)).toBe(38);
  });

  it('单行自适应优先压字号，11 字歌词在圆盘沉浸宽度内单行显示', () => {
    const tilt = computeKineticTilt(336, KINETIC_PROJECT_RATIO);
    const fontSize = fitLyricLineFont(
      '仿佛我只须轻轻地闭上眼',
      stageLyricBase(false, true, 1),
      tilt.contentWidth,
    );
    expect(fontSize).toBeGreaterThanOrEqual(22);
    expect(fontSize * 11).toBeLessThanOrEqual(tilt.contentWidth);
  });

  it('统一窗口度量保证任意模式总高度不超过视口', () => {
    for (const height of [220, 380, 480]) {
      for (const immersive of [false, true]) {
        const metrics = computeStageLyricMetrics({
          width: 336,
          height,
          lyricScale: 1.5,
          compact: height < 520,
          immersive,
        });
        expect(metrics.totalHeight).toBeLessThanOrEqual(height + 0.01);
        expect(computeLyricWindowHeight(metrics.fontSize, metrics.lineCount)).toBeCloseTo(
          metrics.totalHeight,
          6,
        );
      }
    }
  });

  it('竖屏视口预留顶栏、歌名与播控高度，沉浸模式歌名隐藏时窗口更大', () => {
    const normal = computePortraitLyricViewport({
      screenHeight: 800,
      insetTop: 24,
      insetBottom: 16,
      hasHeader: true,
      immersive: false,
    });
    const immersive = computePortraitLyricViewport({
      screenHeight: 800,
      insetTop: 24,
      insetBottom: 16,
      hasHeader: true,
      immersive: true,
    });
    expect(normal.height).toBeGreaterThan(200);
    expect(immersive.height).toBeGreaterThan(200);
    expect(normal.topReserve + normal.height + normal.bottomReserve).toBe(800);
    const headerless = computePortraitLyricViewport({
      screenHeight: 800,
      insetTop: 24,
      insetBottom: 16,
      hasHeader: false,
      immersive: true,
    });
    expect(headerless.height).toBeGreaterThan(normal.height);
    const chromeHidden = computePortraitLyricViewport({
      screenHeight: 800,
      insetTop: 24,
      insetBottom: 16,
      hasHeader: false,
      immersive: true,
      chromeHidden: true,
    });
    // 控件隐藏后歌词铺满全屏，只留安全区加小呼吸距
    expect(chromeHidden.height).toBeGreaterThan(headerless.height);
    expect(chromeHidden.topReserve).toBe(24 + 14);
    expect(chromeHidden.bottomReserve).toBe(16 + 14);
  });
});
