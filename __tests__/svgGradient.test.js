const { readFileSync } = require('fs');
const { join } = require('path');

describe('安卓 SVG 渐变兼容', () => {
  it('卡片与底栏的 stopColor 不使用 rgba()', () => {
    const root = join(__dirname, '..');
    for (const file of [
      'src/design/components/CardDecor.tsx',
      'src/features/navigation/LiquidDock.tsx',
    ]) {
      const source = readFileSync(join(root, file), 'utf8');
      expect(source).not.toMatch(/stopColor=\{withAlpha\(/);
    }
  });
});
