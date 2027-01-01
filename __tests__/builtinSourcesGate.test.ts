import { DEFAULT_SETTINGS } from '../src/core/settings/SettingsProvider';

declare const require: (name: string) => any;
const { readFileSync } = require('fs');
const read = (path: string) => readFileSync(path, 'utf-8') as string;

describe('内置测试音源默认关闭与免责声明', () => {
  it('新用户默认没有内置音源，需显式确认免责声明', () => {
    expect(DEFAULT_SETTINGS.testing.builtinSourcesEnabled).toBe(false);
    expect(DEFAULT_SETTINGS.testing.disclaimerAcceptedAt).toBeNull();
    const provider = read('src/core/plugins/PluginProvider.tsx');
    expect(provider).toContain('settings.testing.builtinSourcesEnabled');
    expect(provider).toContain('installed.filter(item => !item.builtin)');
  });

  it('关于 APP 提供免责声明确认与测试音源开关', () => {
    const about = read('src/features/settings/AboutScreen.tsx');
    expect(about).toContain('内置测试音源');
    expect(about).toContain('免责声明');
    expect(about).toContain('我已知悉并同意免责声明');
    expect(about).toContain('disclaimerAcceptedAt: Date.now()');
    expect(about).toContain('在线更新');
  });

  it('设置页提供下载管理与带红点的关于 APP 入口', () => {
    const settings = read('src/features/settings/SettingsScreen.tsx');
    expect(settings).toContain("name: 'downloadManager'");
    expect(settings).toContain("name: 'about'");
    expect(settings).toContain('updateBadge');
  });
});
