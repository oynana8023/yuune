/**
 * v0.83.0 契约测试：解析失败时透传音源真实报错，不再吞成「未解析到可播放地址」
 *
 * 背景：用户对网易云兜底搜到的 VIP 歌（如「愿君如星如月」季彦霖，fee=1）点播放，
 * 看到的是泛化文案「未解析到可播放地址」，无法分辨是不是要登录 / VIP。
 * 根因：音源抛出的确定性业务报错「这首歌需要网易云会员或暂无版权」不匹配风控正则，
 * 运行时把它当「该音质档位不支持」连试全部档位（每档都重新预检，同一首 VIP 歌
 * 连发多次请求放大风控），最后把真实原因吞成泛化文案。
 * 修复：确定性业务报错立即停止档位循环并透传原文案；全档位同一报错时也如实透传。
 */
import { describe, expect, it } from '@jest/globals';

const { readFileSync } = require('fs') as typeof import('fs');

const read = (path: string): string => readFileSync(path, 'utf8');

const runtime = read('src/core/plugins/yuuneRuntime.ts');

describe('v0.83 解析报错透传：确定性失败判定', () => {
  it('导出 YSP_FATAL_ERROR_RE，并说明用途', () => {
    expect(runtime).toContain('export const YSP_FATAL_ERROR_RE');
    expect(runtime).toContain('确定性业务失败');
  });

  it('命中网易云会员/版权报错', () => {
    const { YSP_FATAL_ERROR_RE } = require('../src/core/plugins/yuuneRuntime') as {
      YSP_FATAL_ERROR_RE: RegExp;
    };
    expect(YSP_FATAL_ERROR_RE.test('这首歌需要网易云会员或暂无版权（网页端也无法匿名播放）')).toBe(true);
    expect(YSP_FATAL_ERROR_RE.test('网易云音源缺少有效的歌曲 id')).toBe(true);
    expect(YSP_FATAL_ERROR_RE.test('该歌曲已下架')).toBe(true);
  });

  it('不误伤风控/限流/网络类可重试报错', () => {
    const { YSP_FATAL_ERROR_RE } = require('../src/core/plugins/yuuneRuntime') as {
      YSP_FATAL_ERROR_RE: RegExp;
    };
    expect(YSP_FATAL_ERROR_RE.test('网易云搜索被限流 (405)，请稍后再试')).toBe(false);
    expect(YSP_FATAL_ERROR_RE.test('网易云触发风控验证 (-462)，请稍后再试')).toBe(false);
    expect(YSP_FATAL_ERROR_RE.test('网易云直链预检失败：网络异常')).toBe(false);
    expect(YSP_FATAL_ERROR_RE.test('音源触发冷却，请稍后再试 (429)')).toBe(false);
  });

  it('resolveYuuneTrack 在确定性失败时立即停止档位循环并透传', () => {
    const start = runtime.indexOf('export async function resolveYuuneTrack');
    const block = runtime.slice(start, start + 8000);
    expect(block).toContain('fatalMessage');
    expect(block).toContain('YSP_FATAL_ERROR_RE.test(message)');
    // fatal 分支带 break，不再继续下一档位（不重复发预检请求）
    expect(block).toMatch(/YSP_FATAL_ERROR_RE\.test\(message\)\s*\)\s*\{\s*fatalMessage = message;\s*break;/);
  });
});

describe('v0.83 解析报错透传：兜底文案', () => {
  it('全档位同一报错时如实透传，不泛化', () => {
    const start = runtime.indexOf('export async function resolveYuuneTrack');
    const block = runtime.slice(start, start + 8000);
    expect(block).toContain('distinct');
    expect(block).toContain('!/^(返回|未解析)/.test(distinct[0])');
    expect(block).toContain('throw new Error(distinct[0])');
  });

  it('结构化失败描述与多因失败仍归入「未解析到可播放地址」', () => {
    const start = runtime.indexOf('export async function resolveYuuneTrack');
    const block = runtime.slice(start, start + 8000);
    expect(block).toContain("throw new Error('未解析到可播放地址')");
  });

  it('风控报错优先透传（原有契约不回退）', () => {
    const start = runtime.indexOf('export async function resolveYuuneTrack');
    const block = runtime.slice(start, start + 8000);
    expect(block.indexOf('if (riskMessage)')).toBeGreaterThan(-1);
    expect(block.indexOf('if (riskMessage)')).toBeLessThan(block.indexOf('if (fatalMessage)'));
  });
});
