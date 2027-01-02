import { storageGet, storageRemove, storageSet } from '../native/bridge';

export const STORAGE_KEYS = {
  settings: 'yuune.settings.v1',
  library: 'yuune.library.v1',
  stats: 'yuune.stats.v1',
  plugins: 'yuune.plugins.v1',
  player: 'yuune.player.v1',
  metadata: 'yuune.metadata.v1',
  searchHistory: 'yuune.search.history.v1',
  lyricBindings: 'yuune.lyric.bindings.v1',
  lyricOffsets: 'yuune.lyric.offsets.v1',
  downloads: 'yuune.downloads.v1',
  updates: 'yuune.updates.v1',
} as const;

/** 当前存储信封版本：v1 为历史裸 JSON，v2 起统一为 { v, data } 信封。 */
export const STORAGE_SCHEMA_VERSION = 2;

type StorageKey = keyof typeof STORAGE_KEYS;

/**
 * 迁移注册表：按 key 登记从旧版本到新版本的迁移函数（按 from 顺序链式执行）。
 * v1 数据是裸 JSON，进入信封后未来结构变更只需在此追加一步迁移，
 * 不再各处手写「旧字段搬新字段」。
 *
 * 示例（未来版本）：
 *   [STORAGE_KEYS.settings]: [
 *     { from: 2, run: raw => { ...把旧结构改成新结构...; return 新结构 } },
 *   ],
 */
const MIGRATIONS: Partial<
  Record<StorageKey, { from: number; run: (raw: unknown) => unknown }[]>
> = {};

interface Envelope {
  v: number;
  data: unknown;
}

function isEnvelope(value: unknown): value is Envelope {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Envelope).v === 'number' &&
    'data' in (value as Record<string, unknown>)
  );
}

/** 按 key 跑已登记的迁移；无登记时原样返回。 */
export function migrateStoredValue(key: string, raw: unknown): unknown {
  const steps = MIGRATIONS[key as StorageKey];
  if (!steps || steps.length === 0) {
    return raw;
  }
  let current = raw;
  for (const step of steps) {
    current = step.run(current);
  }
  return current;
}

/* ---------------- 写失败通知 ---------------- */

type WriteFailureListener = (key: string) => void;
const writeFailureListeners = new Set<WriteFailureListener>();

/** 订阅持久化写失败（磁盘满 / IO 异常等），返回取消函数。 */
export function onStorageWriteFailure(
  listener: WriteFailureListener,
): () => void {
  writeFailureListeners.add(listener);
  return () => {
    writeFailureListeners.delete(listener);
  };
}

function emitWriteFailure(key: string): void {
  for (const listener of writeFailureListeners) {
    try {
      listener(key);
    } catch {
      // 监听器自身异常不影响存储层
    }
  }
}

/* ---------------- 读写 ---------------- */

export async function loadJSON<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await storageGet(key);
    if (!raw) {
      return fallback;
    }
    const parsed: unknown = JSON.parse(raw);
    // 信封数据取内层；v1 裸数据按原样进入迁移管道
    const value = isEnvelope(parsed)
      ? migrateStoredValue(key, parsed.data)
      : migrateStoredValue(key, parsed);
    return (value ?? fallback) as T;
  } catch {
    return fallback;
  }
}

export async function saveJSON(key: string, value: unknown): Promise<boolean> {
  try {
    const envelope: Envelope = { v: STORAGE_SCHEMA_VERSION, data: value };
    await storageSet(key, JSON.stringify(envelope));
    return true;
  } catch {
    // 序列化失败 / 磁盘写入失败时通知 UI 提示用户，同时放弃本次持久化
    emitWriteFailure(key);
    return false;
  }
}

export async function clearStoredData(): Promise<void> {
  await Promise.all(Object.values(STORAGE_KEYS).map(key => storageRemove(key)));
}
