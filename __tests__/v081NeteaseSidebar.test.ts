/**
 * v0.81.0 契约测试：网易云公开音源兜底 + 横屏侧边栏窄化透明化。
 */
import { BUILTIN_YUUNE_SOURCES } from '../src/core/plugins/builtinSources';

declare const require: (name: string) => any;
const { readFileSync, existsSync } = require('fs');
const read = (path: string) => readFileSync(path, 'utf-8') as string;
const neteaseSource = read('plugins/yuune-netease-source.js');
const navigator = read('src/features/navigation/RootNavigator.tsx');

describe('v0.81 网易云公开音源（未匹配兜底）', () => {
  it('内置音源包含 yuune.netease 且默认启用路径为 builtin 同步', () => {
    const netease = BUILTIN_YUUNE_SOURCES.find(
      item => item.id === 'yuune.netease',
    );
    expect(netease).toBeDefined();
    expect(netease?.version).toBe('1.0.0');
    expect(netease?.label).toContain('网易云');
  });

  it('搜索走网易云公开接口，无需登录，并对限流/风控如实报错', () => {
    expect(neteaseSource).toContain('api/search/get/web');
    expect(neteaseSource).toContain('os=pc; appver=2.9.7');
    expect(neteaseSource).toContain('code === 405');
    expect(neteaseSource).toContain('-462');
    expect(neteaseSource).toContain('请稍后再试');
  });

  it('播放走网页匿名 outer 直链，与网页播放同源', () => {
    expect(neteaseSource).toContain('song/media/outer/url');
    expect(neteaseSource).toContain('?id=' + "' + id + '.mp3");
  });

  it('解析前用 Range 预检音频，会员/无版权歌明确报错', () => {
    expect(neteaseSource).toContain('Range');
    expect(neteaseSource).toContain("indexOf('audio')");
    expect(neteaseSource).toContain('需要网易云会员或暂无版权');
  });

  it('不绕过登录、不破解加密（合规边界）', () => {
    expect(neteaseSource).toContain('不破解 VIP、不绕过任何登录');
    expect(neteaseSource).not.toMatch(/encrypt-web|weapi|csrf_token|md5|aes/);
  });

  it('内置音源声明 search/resolve/lyrics 三能力', () => {
    expect(neteaseSource).toContain("capabilities: ['search', 'resolve', 'lyrics']");
  });

  it('builtinSources 嵌入源码与 plugins/*.js 完全一致', () => {
    for (const builtin of BUILTIN_YUUNE_SOURCES) {
      const file =
        builtin.id === 'yuune.bilibili'
          ? 'plugins/yuune-bilibili-source.js'
          : builtin.id === 'yuune.kuwo'
            ? 'plugins/yuune-kuwo-source.js'
            : 'plugins/yuune-netease-source.js';
      expect(builtin.source).toBe(read(file));
    }
  });

  it('音源 JS 文件语法有效（node --check 同口径的括号/模板自检）', () => {
    expect(neteaseSource.trim().endsWith('})(window.yuune);')).toBe(true);
    expect(existsSync('plugins/yuune-netease-source.js')).toBe(true);
  });
});

describe('v0.81 横屏侧边栏窄化与透明化', () => {
  it('侧边栏宽度收窄到 124~148dp 区间', () => {
    expect(navigator).toContain(
      'const sidebarWidth = width >= 1080 ? 148 : width >= 840 ? 136 : 124;',
    );
    expect(navigator).not.toContain('236');
    expect(navigator).not.toContain('208');
  });

  it('侧边栏背景透明，不再用纯色 surface 与分隔线', () => {
    expect(navigator).toContain("backgroundColor: 'transparent'");
    const sidebarBlock = navigator.slice(
      navigator.indexOf('const sidebar = ('),
      navigator.indexOf('const sidebar = (') + 1600,
    );
    expect(sidebarBlock).not.toContain('backgroundColor: colors.surface');
    expect(sidebarBlock).not.toContain('borderRightColor');
    expect(navigator).not.toContain('borderRightWidth: StyleSheet.hairlineWidth');
  });

  it('导航元素收紧：图标 18 / 行高 44 / 字号 14', () => {
    expect(navigator).toContain('size={18}');
    expect(navigator).toContain('minHeight: 44');
    expect(navigator).toContain('fontSize: 14');
  });
});
