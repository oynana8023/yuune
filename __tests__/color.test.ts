import {
  contrastRatio,
  ensureAccentForMode,
  hexToRgb,
  mixHex,
  normalizeHex,
  pickOnColor,
  rgbToHex,
  seedAccent,
  withAlpha,
} from '../src/design/color';

describe('color utilities', () => {
  it('normalizes hex strings', () => {
    expect(normalizeHex('#abc')).toBe('#AABBCC');
    expect(normalizeHex('ff8b5e')).toBe('#FF8B5E');
    expect(normalizeHex('not-a-color')).toBeNull();
  });

  it('converts between hex and rgb', () => {
    expect(hexToRgb('#FF8000')).toEqual({ r: 255, g: 128, b: 0 });
    expect(rgbToHex({ r: 255, g: 128, b: 0 })).toBe('#FF8000');
  });

  it('mixes colors and builds rgba strings', () => {
    expect(mixHex('#000000', '#FFFFFF', 0.5)).toBe('#808080');
    expect(withAlpha('#FF0000', 0.16)).toBe('rgba(255, 0, 0, 0.16)');
  });

  it('keeps accent readable in both modes', () => {
    expect(ensureAccentForMode('#0A0A0A', 'dark')).not.toBe('#0A0A0A');
    expect(ensureAccentForMode('#FFFFFF', 'light')).not.toBe('#FFFFFF');
    expect(ensureAccentForMode('#FF8B5E', 'light')).toBe('#FF8B5E');
    expect(ensureAccentForMode('invalid', 'dark')).toBe('#FF9E77');
  });

  it('picks on-color with sufficient contrast', () => {
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 0);
    expect(pickOnColor('#FFFFFF')).toBe('#201B17');
    expect(pickOnColor('#111111')).toBe('#FFFFFF');
  });

  it('generates deterministic seed accents', () => {
    expect(seedAccent('track-1', 'light')).toBe(seedAccent('track-1', 'light'));
    expect(seedAccent('track-1', 'light')).toMatch(/^#[0-9A-F]{6}$/);
    expect(seedAccent('track-1', 'dark')).toMatch(/^#[0-9A-F]{6}$/);
  });
});
