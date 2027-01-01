/**
 * v0.82.0 契约测试：网易云兜底改为仅手动触发
 *
 * 背景：网易云公开接口有频率风控，v0.81 把它挂进了自动搜索/自动匹配/自动取词，
 * 批量匹配几百首歌时会自动连续请求网易云，很容易触发风控。
 * v0.82 起网易云音源标记为 manualOnly：
 *  - 自动搜索 / 待匹配 / 本地匹配 / 搜索页：完全不参与；
 *  - 自动取词：不参与（仅它自己音源出的歌可直接取词）；
 *  - 只在换源 / 重新匹配面板由用户手动点击时触发一轮搜索。
 */
import { describe, expect, it } from '@jest/globals';

const { readFileSync } = require('fs') as typeof import('fs');

const read = (path: string): string => readFileSync(path, 'utf8');

const builtinSources = read('src/core/plugins/builtinSources.ts');
const pluginProvider = read('src/core/plugins/PluginProvider.tsx');
const pluginRuntime = read('src/core/plugins/pluginRuntime.ts');
const trackMenu = read('src/features/track/TrackMenuProvider.tsx');
const playerProvider = read('src/core/player/PlayerProvider.tsx');
const neteaseSource = read('plugins/yuune-netease-source.js');

describe('v0.82 手动兜底：内置音源元数据', () => {
  it('BuiltinYuuneSource 接口声明 manualOnly 字段', () => {
    expect(builtinSources).toContain('manualOnly: boolean;');
  });

  it('网易云音源标记为手动兜底（manualOnly: true）', () => {
    const start = builtinSources.indexOf('id: "yuune.netease"');
    expect(start).toBeGreaterThan(0);
    const block = builtinSources.slice(start, start + 400);
    expect(block).toContain('manualOnly: true');
  });

  it('B站 / 酷我仍是自动音源（manualOnly: false）', () => {
    for (const id of ['yuune.bilibili', 'yuune.kuwo']) {
      const start = builtinSources.indexOf(`id: "${id}"`);
      expect(start).toBeGreaterThan(0);
      const block = builtinSources.slice(start, start + 400);
      expect(block).toContain('manualOnly: false');
    }
  });

  it('网易云音源合规契约不被破坏：outer 直链 + Range 预检 + 不破解', () => {
    expect(neteaseSource).toContain('song/media/outer/url');
    expect(neteaseSource).toContain('Range');
    expect(neteaseSource).not.toMatch(/weapi|\/eapi\/|encrypt|md5/i);
  });
});

describe('v0.82 手动兜底：插件运行时类型与同步', () => {
  it('InstalledPlugin 增加 manualOnly 字段并说明用途', () => {
    expect(pluginRuntime).toContain('manualOnly?: boolean;');
    expect(pluginRuntime).toContain('不参与自动搜索');
  });

  it('内置音源同步时写入 manualOnly，并在策略变化时重新同步', () => {
    expect(pluginProvider).toContain('manualOnly: builtin.manualOnly');
    expect(pluginProvider).toContain('existing.manualOnly === builtin.manualOnly');
  });

  it('持久化恢复时保留 manualOnly 标记', () => {
    expect(pluginProvider).toContain('manualOnly: value.manualOnly === true');
  });
});

describe('v0.82 手动兜底：自动流程排除手动音源', () => {
  it('searchPlugins 默认排除 manualOnly 音源', () => {
    expect(pluginProvider).toContain('item.manualOnly !== true');
  });

  it('searchPlugins 支持 manualOnly 模式：只搜手动兜底音源', () => {
    expect(pluginProvider).toContain('manualOnlyMode');
    expect(pluginProvider).toContain('item.manualOnly === true');
  });

  it('自动取词跳过手动音源（仅保留它自己音源出的歌）', () => {
    const start = pluginProvider.indexOf('fetchLyricsCore');
    expect(start).toBeGreaterThan(0);
    const block = pluginProvider.slice(start, start + 4000);
    expect(block).toContain('item.manualOnly !== true ||');
    expect(block).toContain('track.pluginId === item.manifest.id');
  });

  it('提供手动兜底搜索入口与音源名称', () => {
    expect(pluginProvider).toContain('findManualFallbackCandidates');
    expect(pluginProvider).toContain('manualFallbackName');
    expect(pluginProvider).toContain('{ manualOnly: true }');
  });

  it('手动兜底只走手动音源模式（默认第一页，无自动重试）', () => {
    const start = pluginProvider.indexOf('const findManualFallbackCandidates');
    expect(start).toBeGreaterThan(0);
    const block = pluginProvider.slice(start, start + 1800);
    expect(block).toContain('{ manualOnly: true }');
    // 翻页页码由调用方显式传入（手动「加载更多结果」），兜底内部无自动循环
    expect(block).not.toContain('for (');
  });
});

describe('v0.82 手动兜底：换源面板手动入口', () => {
  it('重新匹配/换源面板提供手动兜底按钮', () => {
    expect(trackMenu).toContain('loadManualFallback');
    expect(trackMenu).toContain('手动兜底');
    expect(trackMenu).toContain('findManualFallbackCandidates');
  });

  it('按钮文案明确说明仅手动触发、不自动连续请求', () => {
    expect(trackMenu).toContain('仅手动触发');
    expect(trackMenu).toContain('manualFallbackName');
  });
});

describe('v0.82 手动兜底：自动恢复流程不得调用手动兜底', () => {
  it('播放失败自动换源（PlayerProvider）不出现手动兜底调用', () => {
    expect(playerProvider).not.toContain('findManualFallbackCandidates');
    expect(playerProvider).not.toContain('manualFallbackName');
  });
});
