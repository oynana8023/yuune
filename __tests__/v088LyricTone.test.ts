import { contrastRatio, mixHex } from '../src/design/color';
import {
  ensureReadableColor,
  LYRIC_ACTIVE_CONTRAST,
  LYRIC_IDLE_CONTRAST,
  resolveLyricTone,
  stageLyricBackground,
} from '../src/features/player/lyricTone';

describe('v0.88 歌词自适应对比度', () => {
  const backgrounds = [
    '#F4D9E1', // 用户截图中的浅粉封面背景
    '#FFFFFF',
    '#FFF8D6',
    '#C0C0C0',
    '#808080',
    '#334455',
    '#101018',
    '#000000',
  ];

  it('圆盘舞台在任意封面背景色下当前行与非当前行都满足可读对比度', () => {
    for (const background of backgrounds) {
      const tone = resolveLyricTone({
        background,
        activeBase: '#6C1B2F',
        idleBase: '#C88D9C',
      });
      expect(tone.activeContrast).toBeGreaterThanOrEqual(LYRIC_ACTIVE_CONTRAST);
      expect(tone.idleContrast).toBeGreaterThanOrEqual(LYRIC_IDLE_CONTRAST);
      const idleBlended = mixHex(background, tone.idle, tone.idleOpacity);
      expect(contrastRatio(idleBlended, background)).toBeGreaterThanOrEqual(
        LYRIC_IDLE_CONTRAST,
      );
    }
  });

  it('浅粉封面下旧的浅粉 idle 色被校正，不再与背景融成一片', () => {
    const bg = '#F4D9E1';
    const tone = resolveLyricTone({
      background: bg,
      activeBase: '#6C1B2F',
      idleBase: '#C88D9C',
    });
    expect(contrastRatio('#C88D9C', bg)).toBeLessThan(LYRIC_IDLE_CONTRAST);
    expect(tone.idle).not.toBe('#C88D9C');
    expect(tone.idleContrast).toBeGreaterThanOrEqual(LYRIC_IDLE_CONTRAST);
    expect(tone.idleOpacity).toBeGreaterThanOrEqual(0.68);
  });

  it('用户手动选择白色歌词在浅色背景上同样自动校正', () => {
    const bg = '#F4D9E1';
    const tone = resolveLyricTone({
      background: bg,
      activeBase: '#6C1B2F',
      idleBase: '#C88D9C',
      userColor: '#FFFFFF',
    });
    expect(tone.active).not.toBe('#FFFFFF');
    expect(tone.activeContrast).toBeGreaterThanOrEqual(LYRIC_ACTIVE_CONTRAST);
    expect(tone.idleContrast).toBeGreaterThanOrEqual(LYRIC_IDLE_CONTRAST);
  });

  it('已达标的用户颜色保持原样，不做无谓改动', () => {
    const tone = resolveLyricTone({
      background: '#101018',
      activeBase: '#FFFFFF',
      idleBase: '#FFFFFF',
      userColor: '#FF9BB8',
    });
    expect(tone.active).toBe('#FF9BB8');
    expect(tone.idle).toBe('#FF9BB8');
  });

  it('ensureReadableColor 对中灰背景也能找到达标色', () => {
    for (const bg of backgrounds) {
      const color = ensureReadableColor('#C88D9C', bg, LYRIC_ACTIVE_CONTRAST);
      expect(contrastRatio(color, bg)).toBeGreaterThanOrEqual(
        LYRIC_ACTIVE_CONTRAST,
      );
    }
  });

  it('舞台背景近似色按明暗方向由封面主色推导', () => {
    const light = stageLyricBackground('#B97483', '#F7E4E9', 'light');
    const dark = stageLyricBackground('#B97483', '#1B1240', 'dark');
    expect(light).not.toBe('#B97483');
    expect(dark).not.toBe('#B97483');
    expect(contrastRatio(light, '#FFFFFF')).toBeLessThan(
      contrastRatio(dark, '#FFFFFF'),
    );
    expect(stageLyricBackground(null, '#F7E4E9', 'light')).toBe('#F7E4E9');
  });
});
