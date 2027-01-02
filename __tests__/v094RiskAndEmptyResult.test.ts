import { readFileSync } from 'fs';
import { runInNewContext } from 'vm';
import { BUILTIN_YUUNE_SOURCES } from '../src/core/plugins/builtinSources';
import {
  classifySearchOutcome,
  describeSourceFailure,
} from '../src/features/search/searchSession';

const biliBuiltin = BUILTIN_YUUNE_SOURCES.find(item => item.id === 'yuune.bilibili')!;
const rawPlugin = readFileSync('plugins/yuune-bilibili-source.js', 'utf-8');

/**
 * 在隔离沙箱里真实执行内置 B站音源源码，注入可控 HTTP 响应。
 * 用立即回调的 setTimeout 消除风控退避等待，只验证行为语义。
 */
function loadBiliSearch(handler: (url: string) => { status: number; text: string }) {
  let registered: any = null;
  const sandbox: Record<string, any> = {
    window: {
      yuune: {
        defineSource: (source: any) => {
          registered = source;
        },
        http: (url: string) => Promise.resolve(handler(url)),
        store: {
          getItem: () => null,
          setItem: () => undefined,
          removeItem: () => undefined,
        },
      },
    },
    setTimeout: (fn: () => void) => {
      fn();
      return 0;
    },
    clearTimeout: () => undefined,
    console: { warn: () => undefined, log: () => undefined, error: () => undefined },
    Date,
    Math,
    JSON,
    Promise,
    Error,
    RegExp,
    String,
    Number,
    Object,
    Array,
    parseInt,
    parseFloat,
    encodeURIComponent,
    decodeURIComponent,
    TextEncoder,
    TextDecoder,
  };
  runInNewContext(biliBuiltin.source, sandbox, { timeout: 5000 });
  return registered;
}

function httpReply(code: number, message: string, result: unknown[] = []) {
  return (_url: string) => {
    const text = JSON.stringify({ code, message, data: { result } });
    return { status: 200, text };
  };
}

describe('v0.94 软限流与真·空结果区分', () => {
  it('宿主搜索失败分类能识别 B站风控文案（不再误判为插件异常）', () => {
    const risk = describeSourceFailure('B站接口暂时繁忙，已自动重试，请稍后再试');
    expect(risk.kind).toBe('rateLimited');
    expect(risk.message).toContain('风控');
    expect(describeSourceFailure('请求被拦截').kind).toBe('rateLimited');
    expect(describeSourceFailure('触发限流').kind).toBe('rateLimited');
    expect(describeSourceFailure('plugin script crashed').kind).toBe('source');
  });

  it('整体搜索结果：风控归 allFailed，真正空结果归 noResult', () => {
    const failed = classifySearchOutcome(
      [{ error: 'B站接口暂时繁忙，已自动重试，请稍后再试', tracks: [] }],
      0,
    );
    expect(failed.kind).toBe('allFailed');
    const empty = classifySearchOutcome([{ error: null, tracks: [] }], 0);
    expect(empty.kind).toBe('noResult');
  });

  it('内置音源源码与插件目录保持同步，且包含非零业务码校验', () => {
    for (const marker of [
      'function isRiskResponse(res)',
      "String(bizCode) !== '0'",
      "bizErr.code = 'BIZ_ERROR'",
      '风控|请求被拦截|触发限流|访问过于频繁|too many requests',
    ]) {
      expect(biliBuiltin.source).toContain(marker);
      expect(rawPlugin).toContain(marker);
    }
  });

  it('HTTP 200 + code 0 + 空 result：确认真·空结果，返回空数组', async () => {
    const src = loadBiliSearch(httpReply(0, '0', []));
    const tracks = await src.search('不存在的冷门曲目XYZ', 1, 'music');
    expect(Array.isArray(tracks)).toBe(true);
    expect(tracks).toHaveLength(0);
  });

  it('HTTP 200 + 非零业务码：抛业务异常，不再误报为空结果', async () => {
    const src = loadBiliSearch(httpReply(-500, 'internal server error'));
    await expect(src.search('晴天', 1, 'music')).rejects.toThrow(/code -500/);
  });

  it('HTTP 200 + 负风控码：归一为风控错误并给出稍后重试文案', async () => {
    const src = loadBiliSearch(httpReply(-412, '请求被拦截'));
    await expect(src.search('晴天', 1, 'music')).rejects.toThrow(/暂时繁忙/);
  });

  it('HTTP 200 + 新风控文案（未列入已知码）：仍按软限流识别', async () => {
    const src = loadBiliSearch(httpReply(-7999, '请求被拦截'));
    await expect(src.search('晴天', 1, 'music')).rejects.toThrow(/暂时繁忙/);
  });
});
