import {
  BACKDROP_LANDSCAPE_ART,
  BACKDROP_LANDSCAPE_RATIO,
  landscapeArtLayout,
  landscapeDeviceTier,
} from '../src/design/backdrop/BackdropArt';

declare const require: (name: string) => any;
const { readFileSync, existsSync, readdirSync } = require('fs');
const read = (path: string) => readFileSync(path, 'utf-8') as string;
const artSource = read('src/design/backdrop/BackdropArt.ts');
const backdrop = read('src/design/components/AmbientBackdrop.tsx');

const THEMES = ['snow', 'sakura', 'maple', 'rain', 'firefly', 'meteor'];
const MODES = ['light', 'dark'];

describe('横屏专属背景插画（图生图重绘）', () => {
  it('6 主题 × 明暗共 12 张横版图全部存在且为 16:9 WebP', () => {
    const dir = 'src/assets/backdrop/landscape';
    const files = readdirSync(dir).filter((f: string) => f.endsWith('.webp'));
    expect(files).toHaveLength(12);
    for (const theme of THEMES) {
      for (const mode of MODES) {
        const file = `${dir}/${theme}_${mode}.webp`;
        expect(existsSync(file)).toBe(true);
        const buf: any = readFileSync(file);
        // WebP 容器：RIFF....WEBP
        expect(buf[0]).toBe(0x52); // R
        expect(buf[1]).toBe(0x49); // I
        expect(buf[2]).toBe(0x46); // F
        expect(buf[3]).toBe(0x46); // F
        expect(buf.toString('latin1', 8, 12)).toBe('WEBP');
        expect(buf.length).toBeGreaterThan(50 * 1024);
      }
    }
  });

  it('BACKDROP_LANDSCAPE_ART 覆盖全部主题明暗并指向 landscape 目录', () => {
    for (const theme of THEMES) {
      for (const mode of MODES) {
        expect(artSource).toContain(
          `require('../../assets/backdrop/landscape/${theme}_${mode}.webp')`,
        );
        expect(BACKDROP_LANDSCAPE_ART[theme as keyof typeof BACKDROP_LANDSCAPE_ART]).toBeDefined();
      }
    }
    expect(BACKDROP_LANDSCAPE_RATIO).toBeCloseTo(16 / 9, 6);
  });

  it('横屏渲染选用横版插画与自适应布局，竖屏保留原比例贴底', () => {
    expect(backdrop).toContain('BACKDROP_LANDSCAPE_ART[theme as ArtTheme]');
    expect(backdrop).toContain('landscapeArtLayout(width, height)');
    expect(backdrop).toContain('BACKDROP_ART[theme as ArtTheme]');
    expect(backdrop).toContain('BACKDROP_ART_RATIO');
    expect(backdrop).toContain('translateX: layout.offsetX');
    expect(backdrop).toContain('translateY: layout.offsetY');
  });
});

describe('横屏 5 档设备自适应', () => {
  it('按短边与宽高比区分小/中/大手机与小/大平板', () => {
    expect(landscapeDeviceTier(640, 360)).toBe('phone-small'); // 16:9 小手机
    expect(landscapeDeviceTier(740, 360)).toBe('phone-small'); // 20.5:9 小手机
    expect(landscapeDeviceTier(800, 390)).toBe('phone-medium'); // 20.5:9 中手机
    expect(landscapeDeviceTier(915, 412)).toBe('phone-large'); // 22:9 大手机
    expect(landscapeDeviceTier(1280, 720)).toBe('tablet-small'); // 16:9 小平板
    expect(landscapeDeviceTier(1024, 768)).toBe('tablet-small'); // 4:3 小平板
    expect(landscapeDeviceTier(1280, 800)).toBe('tablet-large'); // 16:10 大平板
    expect(landscapeDeviceTier(2048, 1536)).toBe('tablet-large'); // 4:3 大平板
    expect(landscapeDeviceTier(2732, 2048)).toBe('tablet-large'); // 大平板
  });

  it('任意横屏比例均 cover 铺满、保持 16:9 原比例且偏移不越界', () => {
    const cases: Array<[number, number]> = [
      [640, 360],
      [740, 360],
      [800, 360],
      [915, 412],
      [960, 540],
      [1024, 768],
      [1280, 800],
      [2048, 1536],
      [2732, 2048],
    ];
    for (const [w, h] of cases) {
      const l = landscapeArtLayout(w, h);
      expect(l.artWidth / l.artHeight).toBeCloseTo(16 / 9, 6);
      expect(l.artWidth).toBeGreaterThanOrEqual(w);
      expect(l.artHeight).toBeGreaterThanOrEqual(h);
      // 插画必须完全覆盖可见视口（无纯色边、无拉伸）
      expect(l.offsetX).toBeLessThanOrEqual(0);
      expect(l.offsetY).toBeLessThanOrEqual(0);
      expect(l.offsetX + w).toBeLessThanOrEqual(l.artWidth);
      expect(l.offsetY + h).toBeLessThanOrEqual(l.artHeight);
    }
  });

  it('16:9 原生画幅完整展示，超宽手机少裁天空、平板左右对称裁切', () => {
    const native = landscapeArtLayout(960, 540);
    expect(native.offsetX).toBeCloseTo(0, 6);
    expect(native.offsetY).toBeCloseTo(0, 6);

    const ultrawide = landscapeArtLayout(960, 412);
    expect(ultrawide.offsetX).toBeCloseTo(0, 6);
    expect(ultrawide.offsetY).toBeLessThan(0);
    expect(-ultrawide.offsetY).toBeLessThan(
      (ultrawide.artHeight - 412) * 0.4,
    ); // 保留上方天空

    const tablet = landscapeArtLayout(1024, 768);
    expect(tablet.offsetY).toBeCloseTo(0, 6);
    expect(tablet.offsetX).toBeCloseTo(-(tablet.artWidth - 1024) / 2, 6);
  });
});
