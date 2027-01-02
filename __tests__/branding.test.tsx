import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Image, StyleSheet, Text } from 'react-native';

const mockStorageGet = jest.fn(async (..._args: unknown[]): Promise<string | null> => null);
const mockShowNotice = jest.fn();

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock('../src/native/bridge', () => ({
  storageGet: (...args: unknown[]) => mockStorageGet(...args),
  storageSet: jest.fn(async () => {}),
  storageRemove: jest.fn(async () => {}),
  getAppVersion: jest.fn(async () => ({ versionName: '0.46.0', versionCode: 46 })),
  checkOverlayPermission: jest.fn(async () => true),
  requestOverlayPermission: jest.fn(async () => true),
  playerSetDesktopLyric: jest.fn(async () => true),
  pickBrandLogo: jest.fn(),
  applyBrandLogo: jest.fn(async () => true),
  pinBrandShortcut: jest.fn(async () => true),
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
    showNotice: mockShowNotice,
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

import { SettingsProvider, useSettings } from '../src/core/settings/SettingsProvider';
import { SettingsScreen } from '../src/features/settings/SettingsScreen';
import { pickBrandLogo, pinBrandShortcut } from '../src/native/bridge';

declare const require: (name: string) => any;
const logoLight = require('../src/assets/branding/logo-light.webp');
const logoDark = require('../src/assets/branding/logo-dark.webp');
const logoSakura = require('../src/assets/branding/logo-sakura.webp');
const logoMidnight = require('../src/assets/branding/logo-midnight.webp');
const pickBrandLogoMock = pickBrandLogo as unknown as jest.Mock;
const pinBrandShortcutMock = pinBrandShortcut as unknown as jest.Mock;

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
  return tree.root.find(
    item =>
      item.props.accessibilityLabel === label &&
      typeof item.props.onPress === 'function',
  );
}

function findLogoImage(
  tree: ReactTestRenderer.ReactTestRenderer,
  size: number,
): ReactTestRenderer.ReactTestInstance {
  return tree.root.find(node => {
    if (node.type !== Image) {
      return false;
    }
    const style = StyleSheet.flatten(node.props.style) as
      | { width?: number }
      | undefined;
    return style?.width === size;
  });
}

function BrandingProbe() {
  const { settings, loaded } = useSettings();
  return (
    <Text>
      {loaded
        ? `${settings.branding.logo}|${settings.branding.customLogoPath ?? 'none'}`
        : 'loading'}
    </Text>
  );
}

async function renderProbe() {
  let tree: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <SettingsProvider>
        <BrandingProbe />
      </SettingsProvider>,
    );
    await flush();
  });
  return tree!;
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
  // 设置页分组默认折叠：先展开「应用 Logo」分组再操作
  await ReactTestRenderer.act(async () => {
    press(tree!, '应用 Logo').props.onPress();
    await flush();
  });
  return tree!;
}

async function unmount(tree: ReactTestRenderer.ReactTestRenderer) {
  await ReactTestRenderer.act(async () => {
    tree.unmount();
    await flush();
  });
}

describe('应用 Logo 设置与展示', () => {
  beforeEach(() => {
    mockStorageGet.mockReset();
    mockStorageGet.mockResolvedValue(null);
    pickBrandLogoMock.mockReset();
  });

  it('默认使用暮蓝，非法或缺少图片的自定义选择会回退到默认', async () => {
    let tree = await renderProbe();
    expect(textsOf(tree)).toContain('midnight|none');
    await unmount(tree);

    mockStorageGet.mockResolvedValueOnce(
      JSON.stringify({ branding: { logo: 'custom', customLogoPath: null } }),
    );
    tree = await renderProbe();
    expect(textsOf(tree)).toContain('midnight|none');
    await unmount(tree);

    mockStorageGet.mockResolvedValueOnce(
      JSON.stringify({ branding: { logo: 'dark', customLogoPath: '/tmp/old.png' } }),
    );
    tree = await renderProbe();
    expect(textsOf(tree)).toContain('dark|/tmp/old.png');
    await unmount(tree);
  });

  it('设置页可在两版内置 Logo 间切换，应用内 Logo 同步变化', async () => {
    const tree = await renderSettings();
    expect(textsOf(tree)).toContain('应用 Logo');
    expect(press(tree, '暮蓝').props.accessibilityState).toEqual({
      selected: true,
    });
    expect(findLogoImage(tree, 22).props.source).toEqual(logoMidnight);

    await ReactTestRenderer.act(async () => {
      press(tree, '暗夜白猫').props.onPress();
      await flush();
    });
    expect(press(tree, '暗夜白猫').props.accessibilityState).toEqual({
      selected: true,
    });
    expect(findLogoImage(tree, 22).props.source).toEqual(logoDark);

    await ReactTestRenderer.act(async () => {
      press(tree, '白底黑猫').props.onPress();
      await flush();
    });
    expect(findLogoImage(tree, 22).props.source).toEqual(logoLight);
    await unmount(tree);
  });

  it('六套内置图标都能切换（桌面图标随之切换），应用内 Logo 同步变化', async () => {
    const tree = await renderSettings();
    ['白底黑猫', '暗夜白猫', '樱粉', '薄荷', '暖金', '暮蓝', '自定义'].forEach(
      label => {
        expect(press(tree, label)).toBeTruthy();
      },
    );

    await ReactTestRenderer.act(async () => {
      press(tree, '樱粉').props.onPress();
      await flush();
    });
    expect(press(tree, '樱粉').props.accessibilityState).toEqual({
      selected: true,
    });
    expect(findLogoImage(tree, 22).props.source).toEqual(logoSakura);

    await ReactTestRenderer.act(async () => {
      press(tree, '暮蓝').props.onPress();
      await flush();
    });
    expect(findLogoImage(tree, 22).props.source).toEqual(logoMidnight);
    await unmount(tree);
  });

  it('自定义 Logo 可一键添加到桌面（固定快捷方式），不支持时给出提示', async () => {
    mockShowNotice.mockReset();
    pinBrandShortcutMock.mockReset();
    pinBrandShortcutMock.mockResolvedValue(true);
    const tree = await renderSettings();
    pickBrandLogoMock.mockResolvedValueOnce('/data/app/files/brand/custom-logo.png');

    await ReactTestRenderer.act(async () => {
      press(tree, '自定义').props.onPress();
      await flush();
    });
    expect(textsOf(tree)).toContain('添加到桌面');
    // 选中自定义后会自动请求一次固定桌面快捷方式
    expect(pinBrandShortcutMock).toHaveBeenCalledTimes(1);

    // 之后也可以随时点「添加到桌面」再次请求
    pinBrandShortcutMock.mockClear();
    await ReactTestRenderer.act(async () => {
      press(tree, '添加到桌面').props.onPress();
      await flush();
    });
    expect(pinBrandShortcutMock).toHaveBeenCalledTimes(1);
    expect(mockShowNotice).toHaveBeenLastCalledWith('请在桌面确认添加');

    pinBrandShortcutMock.mockResolvedValueOnce(false);
    await ReactTestRenderer.act(async () => {
      press(tree, '添加到桌面').props.onPress();
      await flush();
    });
    expect(mockShowNotice).toHaveBeenLastCalledWith('当前桌面不支持添加图标');
    await unmount(tree);
  });

  it('选择自定义会拉起图片选择并应用，支持再次更换与取消保持', async () => {
    const tree = await renderSettings();
    pickBrandLogoMock.mockResolvedValueOnce('/data/app/files/brand/custom-logo.png');

    await ReactTestRenderer.act(async () => {
      press(tree, '自定义').props.onPress();
      await flush();
    });
    expect(pickBrandLogoMock).toHaveBeenCalledTimes(1);
    expect(press(tree, '自定义').props.accessibilityState).toEqual({
      selected: true,
    });
    expect(textsOf(tree)).toContain('更换 Logo 图片');
    expect(findLogoImage(tree, 22).props.source).toEqual({
      uri: 'file:///data/app/files/brand/custom-logo.png',
    });
    expect(findLogoImage(tree, 44).props.source).toEqual({
      uri: 'file:///data/app/files/brand/custom-logo.png',
    });

    // 取消选择：保持当前自定义 Logo 不变
    pickBrandLogoMock.mockResolvedValueOnce(null);
    await ReactTestRenderer.act(async () => {
      press(tree, '更换 Logo 图片').props.onPress();
      await flush();
    });
    expect(findLogoImage(tree, 22).props.source).toEqual({
      uri: 'file:///data/app/files/brand/custom-logo.png',
    });

    // 更换为新图片
    pickBrandLogoMock.mockResolvedValueOnce('/data/app/files/brand/custom-logo-2.png');
    await ReactTestRenderer.act(async () => {
      press(tree, '更换 Logo 图片').props.onPress();
      await flush();
    });
    expect(pickBrandLogoMock).toHaveBeenCalledTimes(3);
    expect(findLogoImage(tree, 22).props.source).toEqual({
      uri: 'file:///data/app/files/brand/custom-logo-2.png',
    });

    // 切回内置后，重新选择自定义会直接复用已保存的图片，不再弹选择器
    await ReactTestRenderer.act(async () => {
      press(tree, '白底黑猫').props.onPress();
      await flush();
    });
    await ReactTestRenderer.act(async () => {
      press(tree, '自定义').props.onPress();
      await flush();
    });
    expect(pickBrandLogoMock).toHaveBeenCalledTimes(3);
    expect(findLogoImage(tree, 22).props.source).toEqual({
      uri: 'file:///data/app/files/brand/custom-logo-2.png',
    });
    await unmount(tree);
  });

  it('没有自定义图片时直接点自定义会先请求原图，取消则保持原选项', async () => {
    const tree = await renderSettings();
    pickBrandLogoMock.mockResolvedValueOnce(null);
    await ReactTestRenderer.act(async () => {
      press(tree, '自定义').props.onPress();
      await flush();
    });
    expect(pickBrandLogoMock).toHaveBeenCalledTimes(1);
    expect(press(tree, '暮蓝').props.accessibilityState).toEqual({
      selected: true,
    });
    expect(textsOf(tree)).not.toContain('更换 Logo 图片');
    await unmount(tree);
  });
});
