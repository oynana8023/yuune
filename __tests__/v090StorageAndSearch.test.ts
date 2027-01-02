import {
  loadJSON,
  migrateStoredValue,
  onStorageWriteFailure,
  saveJSON,
  STORAGE_KEYS,
  STORAGE_SCHEMA_VERSION,
} from '../src/core/storage';
import {
  classifySearchOutcome,
  describeSourceFailure,
} from '../src/features/search/searchSession';

/* 存储层 v2 信封：写入带版本、读取兼容 v1 裸数据、写失败通知 UI */

const mockGet = jest.fn(async (key: string) => mockStore.get(key) ?? null);
const mockSet = jest.fn(async (key: string, value: string) => {
  if (mockFailSet) {
    throw new Error('disk full');
  }
  mockStore.set(key, value);
  return true;
});
const mockStore = new Map<string, string>();
let mockFailSet = false;

jest.mock('../src/native/bridge', () => ({
  storageGet: (key: string) => mockGet(key),
  storageSet: (key: string, value: string) => mockSet(key, value),
  storageRemove: jest.fn(async (key: string) => {
    mockStore.delete(key);
    return true;
  }),
}));

beforeEach(() => {
  mockStore.clear();
  mockFailSet = false;
  mockGet.mockClear();
  mockSet.mockClear();
});

describe('v0.90.0 存储信封与写失败通知', () => {
  it('saveJSON 统一写入 { v, data } 信封，loadJSON 读回内层数据', async () => {
    await saveJSON(STORAGE_KEYS.settings, { appearance: { themeMode: 'dark' } });
    const raw = mockStore.get(STORAGE_KEYS.settings) as string;
    const parsed = JSON.parse(raw) as { v: number; data: unknown };
    expect(parsed.v).toBe(STORAGE_SCHEMA_VERSION);
    expect(parsed.data).toEqual({ appearance: { themeMode: 'dark' } });

    const back = await loadJSON<{ appearance: { themeMode: string } } | null>(
      STORAGE_KEYS.settings,
      null,
    );
    expect(back).toEqual({ appearance: { themeMode: 'dark' } });
  });

  it('兼容历史 v1 裸 JSON：直接读出业务数据，不需要迁移脚本', async () => {
    mockStore.set(
      STORAGE_KEYS.settings,
      JSON.stringify({ appearance: { themeMode: 'light' } }),
    );
    const back = await loadJSON<{ appearance: { themeMode: string } } | null>(
      STORAGE_KEYS.settings,
      null,
    );
    expect(back).toEqual({ appearance: { themeMode: 'light' } });
  });

  it('写失败时触发通知回调，磁盘恢复后再次写入成功', async () => {
    const failures: string[] = [];
    const off = onStorageWriteFailure(key => failures.push(key));
    mockFailSet = true;
    const ok = await saveJSON(STORAGE_KEYS.library, { tracks: [] });
    expect(ok).toBe(false);
    expect(failures).toEqual([STORAGE_KEYS.library]);
    off();
    mockFailSet = false;
    const ok2 = await saveJSON(STORAGE_KEYS.library, { tracks: [1] });
    expect(ok2).toBe(true);
  });

  it('未登记迁移的 key 原样通过迁移管道', () => {
    const raw = { a: 1 };
    expect(migrateStoredValue(STORAGE_KEYS.stats, raw)).toBe(raw);
  });
});

/* 搜索失败分类：区分「真的没有结果」与「音源全部失败」 */

describe('v0.90.0 搜索失败分类', () => {
  it('网络类报错归类为 network 并给出可操作提示', () => {
    const result = describeSourceFailure('connection timeout after 15000ms');
    expect(result.kind).toBe('network');
    expect(result.message).toContain('网络');
  });

  it('风控 / 限流类报错归类为 rateLimited', () => {
    expect(describeSourceFailure('HTTP 412').kind).toBe('rateLimited');
    expect(describeSourceFailure('too many requests').kind).toBe('rateLimited');
  });

  it('插件自身异常归类为 source，短报错原文透出', () => {
    const result = describeSourceFailure('plugin script crashed');
    expect(result.kind).toBe('source');
    expect(result.message).toContain('plugin script crashed');
  });

  it('全部音源失败时不再误报「没有找到相关音乐」', () => {
    const outcome = classifySearchOutcome(
      [
        { error: 'timeout', tracks: [] },
        { error: 'HTTP 412', tracks: [] },
      ],
      0,
    );
    expect(outcome.kind).toBe('allFailed');
    expect(outcome.message).toContain('所有音源');
  });

  it('有成功源但无结果时提示换关键词；有结果时为 ok', () => {
    const noResult = classifySearchOutcome(
      [{ error: null, tracks: [] }],
      0,
    );
    expect(noResult.kind).toBe('noResult');
    expect(noResult.message).toContain('没有找到相关音乐');

    const ok = classifySearchOutcome([{ error: null, tracks: [{}] }], 0);
    expect(ok.kind).toBe('ok');
  });
});
