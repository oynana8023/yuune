/**
 * 大屏（HD / 平板 / 折叠屏展开）内容宽度约束的回归测试。
 *
 * 【为什么需要这个测试】
 * Android 16 起，targetSdk 36+ 的应用在大屏设备上会忽略屏幕尺寸与方向限制，
 * 窗口可以任意拉伸。主内容区如果没有最大宽度约束，卡片会横向拉满变形。
 *
 * 这里锁住两件事：
 * 1) tokens.contentMaxWidth 是一个合理且唯一的常量；
 * 2) 各主内容屏的 content 样式都带上了 maxWidth 约束。
 *
 * 关于居中原理（Yoga 规范）：
 * contentContainer 是 NativeScrollView 的直接子节点，竖向 ScrollView 的交叉轴是水平方向。
 * contentContainer 自身的 alignSelf 会覆盖父容器的 alignItems，
 * 因此 alignSelf:'center' + width:'100%' + maxWidth 的组合
 * 可以做到「宽度取 min(父宽, maxWidth) 且水平居中」，
 * 在超宽屏（平板 / 折叠屏展开）上保持与手机一致的版式。
 *
 * RN 默认 border-box，width:'100%' 与 paddingHorizontal 共存时总宽仍为父宽，
 * 与原先 stretch 的表现等价，因此不会引入视觉回退。
 */
import { contentMaxWidth } from '../src/design/tokens';

describe('大屏内容宽度约束', () => {
  it('contentMaxWidth 应该是正数且不超过平板常见宽度', () => {
    expect(typeof contentMaxWidth).toBe('number');
    expect(contentMaxWidth).toBeGreaterThan(0);
    // 超过 1000dp 在平板上会显得过于稀疏
    expect(contentMaxWidth).toBeLessThanOrEqual(1000);
  });

  const screens = [
    'src/features/music/MusicScreen.tsx',
    'src/features/library/LibraryScreen.tsx',
    'src/features/me/MeScreen.tsx',
    'src/features/settings/SettingsScreen.tsx',
    'src/features/recap/RecapScreen.tsx',
  ];

  screens.forEach(file => {
    it(`${file} 的 content 样式应带 maxWidth 约束`, () => {
      const fs = require('fs');
      const path = require('path');
      // 项目根目录：jest rootDir 即 cwd。用相对路径直接定位源码，
      // 不依赖 __dirname / process 这类 Node 全局类型（项目未装 @types/node）。
      const source = fs.readFileSync(file, 'utf8');
      expect(path.basename(file)).toBeTruthy();
      const match = source.match(/content:\s*\{([^}]*)\}/);
      expect(match).not.toBeNull();
      const body = match ? match[1] : '';
      expect(body).toContain('maxWidth: contentMaxWidth');
      expect(body).toContain("width: '100%'");
      expect(body).toContain("alignSelf: 'center'");
    });
  });
});
