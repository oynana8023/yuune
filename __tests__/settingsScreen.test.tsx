import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text } from 'react-native';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock('../src/native/bridge', () => ({
  storageGet: jest.fn(async () => null),
  storageSet: jest.fn(async () => {}),
  storageRemove: jest.fn(async () => {}),
  getAppVersion: jest.fn(async () => ({ versionName: '0.48.0', versionCode: 48 })),
  checkOverlayPermission: jest.fn(async () => true),
  requestOverlayPermission: jest.fn(async () => true),
  playerSetDesktopLyric: jest.fn(async () => true),
  pinBrandShortcut: jest.fn(async () => true),
  applyBrandLogo: jest.fn(async () => true),
  pickBrandLogo: jest.fn(async () => null),
}));

jest.mock('../src/design/theme', () => ({
  useTheme: () => ({
    mode: 'light',
    reducedMotion: true,
    colors: {
      background: '#ffffff',
      surface: '#ffffff',
      surfaceAlt: '#f2f2f2',
      border: '#dddddd',
      text: '#111111',
      textMuted: '#777777',
      accent: '#3355ff',
      accentSoft: '#eef',
      onAccent: '#ffffff',
      danger: '#cc2222',
      shadow: '#000000',
    },
  }),
}));

jest.mock('../src/design/backdrop/cardTint', () => ({
  useCardTint: () => ({
    decor: '#3355ff',
    decorAlt: '#66aaff',
    washOpacity: 0.1,
    wash: '#f4f7ff',
    ink: '#2244cc',
    inkSoft: '#e6ecff',
  }),
}));

jest.mock('../src/design/components/AmbientBackdrop', () => ({
  AmbientBackdrop: () => null,
}));
jest.mock('../src/design/components/CardDecor', () => ({
  CardDecor: () => null,
}));
jest.mock('../src/design/components/BrandLogo', () => ({
  BrandLogo: () => null,
  brandLogoFileUri: (path: string) => `file://${path}`,
}));

jest.mock('../src/features/navigation/NavigationProvider', () => ({
  useNavigation: () => ({ pop: jest.fn(), push: jest.fn() }),
}));
jest.mock('../src/core/library/LibraryProvider', () => ({
  useLibrary: () => ({ resetUserData: jest.fn(async () => {}) }),
}));
jest.mock('../src/core/plugins/PluginProvider', () => ({
  usePlugins: () => ({ resetPlugins: jest.fn() }),
}));
jest.mock('../src/core/player/PlayerProvider', () => ({
  usePlayer: () => ({
    resetPlayer: jest.fn(async () => {}),
    showNotice: jest.fn(),
  }),
}));
jest.mock('../src/core/download/DownloadProvider', () => ({
  useDownloads: () => ({ downloads: [] }),
}));
jest.mock('../src/core/update/UpdateProvider', () => ({
  useUpdate: () => ({ availableUpdate: null }),
}));
jest.mock('../src/core/lyrics/lyricBindings', () => ({
  clearLyricBindings: jest.fn(async () => {}),
}));
jest.mock('../src/features/search/searchSession', () => ({
  clearSearchCache: jest.fn(),
}));

import { SettingsProvider } from '../src/core/settings/SettingsProvider';
import { SettingsScreen } from '../src/features/settings/SettingsScreen';
import { LyricAppearanceSheet } from '../src/features/player/LyricAppearanceSheet';
import { resetLyricOffsetCacheForTest } from '../src/core/lyrics/lyricOffsets';
declare const __dirname: string;
declare const require: (name: string) => any;
const { readFileSync } = require('fs');
const { join } = require('path');

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise<void>(resolve => setTimeout(resolve, 0));
}

function textsOf(tree: ReactTestRenderer.ReactTestRenderer): string[] {
  const set = new Set<string>();
  tree.root.findAllByType(Text).forEach(node => {
    const children = node.props.children;
    const text = Array.isArray(children) ? children.join('') : String(children ?? '');
    if (text.trim()) {
      set.add(text.trim());
    }
  });
  return Array.from(set);
}

function press(tree: ReactTestRenderer.ReactTestRenderer, label: string) {
  const node = tree.root.find(
    item => item.props.accessibilityLabel === label && typeof item.props.onPress === 'function',
  );
  return node;
}

async function renderSettings() {
  let tree: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <SettingsProvider>
        <SettingsScreen />
      </SettingsProvider>,
    );
    await flush();
  });
  return tree!;
}

async function renderAppearanceSheet() {
  let tree: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <SettingsProvider>
        <LyricAppearanceSheet visible trackId="track-1" onClose={() => {}} />
      </SettingsProvider>,
    );
    await flush();
  });
  return tree!;
}

describe('设置页信息架构', () => {
  it('默认全部收起只留标题+摘要，展开后设置项齐全', async () => {
    const tree = await renderSettings();

    // 首屏：四组都收起，只留标题与当前配置摘要，页面不被拉长
    const first = textsOf(tree).join('|');
    ['应用 Logo', '外观', '播放', '数据'].forEach(group => {
      expect(first).toContain(group);
    });
    expect(first).toContain('暮蓝');
    expect(first).toContain('飘雪 · 玻璃');
    expect(first).toContain('列表循环');
    expect(first).not.toContain('背景主题');
    expect(first).not.toContain('主题模式');
    expect(first).not.toContain('清空本地数据');

    // 逐组展开（手风琴：展开一组时自动收起上一组），收集所有设置项
    const allTexts: string[] = [...textsOf(tree)];
    for (const group of ['外观', '应用 Logo', '播放', '数据']) {
      await ReactTestRenderer.act(async () => {
        press(tree, group).props.onPress();
        await flush();
      });
      allTexts.push(...textsOf(tree));
    }
    const all = Array.from(new Set(allTexts)).join('|');

    [
      'Logo',
      '白底黑猫',
      '暗夜白猫',
      '自定义',
      '背景主题',
      '主题模式',
      '播放页布局',
      '横屏播放布局',
      '横屏歌名叠在封面上',
      '封面取色主题',
      '减弱动效',
      '默认播放模式',
      '随机播放',
      '桌面歌词',
      '清空本地数据',
    ].forEach(label => {
      expect(all).toContain(label);
    });

    // 舞台不再用「舞台 1/2/3/4」这种内部代号，改为有意义的名称
    ['清透', '封面', '玻璃', '圆盘'].forEach(label => {
      expect(all).toContain(label);
    });
    ['舞台 1', '舞台 2', '舞台 3', '舞台 4'].forEach(label => {
      expect(all).not.toContain(label);
    });

    // 歌词显示配置已迁到播放页「功能」面板，设置页不再出现
    [
      '歌词颜色',
      '歌词字号',
      '歌词延迟',
      '歌名字号',
      '背景朦胧',
      '恢复默认显示设置',
    ].forEach(label => {
      expect(all).not.toContain(label);
    });

    // 旧版辅助说明小字全部移除
    [
      '全局页面背景',
      '双栏：封面 + 歌词',
      '关闭后歌名与歌手显示在封面下方',
      '按钮与高亮跟随当前封面颜色',
      '关闭粒子与过渡动画',
      '以悬浮窗显示歌词，可拖动调整位置',
    ].forEach(hint => {
      expect(all).not.toContain(hint);
    });

    const source = readFileSync(
      join(__dirname, '../src/features/settings/SettingsScreen.tsx'),
      'utf8',
    );
    expect(source).not.toContain('fieldHint');
    await ReactTestRenderer.act(async () => {
      tree.unmount();
      await flush();
    });
  });

  it('歌词外观在播放页浮层里实时调节并恢复默认', async () => {
    const tree = await renderAppearanceSheet();

    await ReactTestRenderer.act(async () => {
      press(tree, '增大歌词字号').props.onPress();
      await flush();
    });
    expect(textsOf(tree).join('|')).toContain('110%');

    await ReactTestRenderer.act(async () => {
      press(tree, '歌词颜色 樱粉').props.onPress();
      await flush();
    });
    const swatch = press(tree, '歌词颜色 樱粉');
    expect(swatch.props.accessibilityState).toEqual({ selected: true });

    await ReactTestRenderer.act(async () => {
      press(tree, '歌词延后半秒').props.onPress();
      await flush();
    });
    expect(textsOf(tree).join('|')).toContain('+0.5s');

    await ReactTestRenderer.act(async () => {
      press(tree, '恢复默认显示设置').props.onPress();
      await flush();
    });
    const afterReset = textsOf(tree).join('|');
    expect(afterReset).toContain('100%');
    expect(afterReset).toContain('0.0s');
    expect(press(tree, '歌词颜色 自动').props.accessibilityState).toEqual({
      selected: true,
    });

    await ReactTestRenderer.act(async () => {
      tree.unmount();
      await flush();
    });
  });

  it('歌词延迟按曲目独立保存：切到下一首不继承上一首的偏移', async () => {
    resetLyricOffsetCacheForTest();
    const sheetFor = (trackId: string) => (
      <SettingsProvider>
        <LyricAppearanceSheet visible trackId={trackId} onClose={() => {}} />
      </SettingsProvider>
    );
    let tree: ReactTestRenderer.ReactTestRenderer | undefined;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(sheetFor('track-a'));
      await flush();
    });

    await ReactTestRenderer.act(async () => {
      press(tree!, '歌词延后半秒').props.onPress();
      await flush();
    });
    await ReactTestRenderer.act(async () => {
      press(tree!, '歌词延后半秒').props.onPress();
      await flush();
    });
    expect(textsOf(tree!).join('|')).toContain('+1.0s');

    // 切到另一首歌：展示该曲自己的偏移（0），不继承上一首的 +1.0s
    await ReactTestRenderer.act(async () => {
      tree!.update(sheetFor('track-b'));
      await flush();
    });
    expect(textsOf(tree!).join('|')).toContain('0.0s');
    expect(textsOf(tree!).join('|')).not.toContain('+1.0s');

    // 切回原曲，偏移仍在
    await ReactTestRenderer.act(async () => {
      tree!.update(sheetFor('track-a'));
      await flush();
    });
    expect(textsOf(tree!).join('|')).toContain('+1.0s');

    await ReactTestRenderer.act(async () => {
      tree!.unmount();
      await flush();
    });
    resetLyricOffsetCacheForTest();
  });

  it('歌词外观入口在播放页三个点里，设置页不再保留显示配置', () => {
    const player = readFileSync(
      join(__dirname, '../src/features/player/PlayerScreen.tsx'),
      'utf8',
    );
    // 功能面板提供入口，浮层挂载在播放页最上层
    expect(player).toContain('LyricAppearanceSheet');
    expect(player).toContain('歌词外观');

    const settings = readFileSync(
      join(__dirname, '../src/features/settings/SettingsScreen.tsx'),
      'utf8',
    );
    ['patchDisplay', 'resetDisplay', '恢复默认显示设置', '歌词颜色'].forEach(
      name => {
        expect(settings).not.toContain(name);
      },
    );
  });
});
