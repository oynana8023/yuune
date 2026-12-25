import { cardTint } from '../src/design/backdrop/cardTint';
import { contrastRatio, relativeLuminance } from '../src/design/color';

const THEMES = ['snow', 'meteor', 'maple', 'sakura', 'firefly', 'rain', 'none'];

describe('主题卡片配色', () => {
  for (const theme of THEMES) {
    for (const mode of ['light', 'dark'] as const) {
      it(`${theme} / ${mode} 主题强调色在洗底上保持可读`, () => {
        const tint = cardTint(theme, mode);
        expect(contrastRatio(tint.ink, tint.wash)).toBeGreaterThanOrEqual(4.5);
        if (mode === 'light') {
          // 浅色模式下洗底必须足够浅，保证默认深色正文可读
          expect(relativeLuminance(tint.wash)).toBeGreaterThan(0.7);
        } else {
          expect(relativeLuminance(tint.wash)).toBeLessThan(0.2);
        }
      });
    }
  }
});
