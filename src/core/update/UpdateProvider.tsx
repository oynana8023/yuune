import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  getAppVersion,
  subscribeUpdateProgress,
  cleanupUpdateApks,
  downloadUpdateApk,
  getUpdateApkStatus,
  installUpdateApk,
  type UpdateProgressEvent,
  type UpdateVariant,
} from '../../native/bridge';
import { loadJSON, saveJSON, STORAGE_KEYS } from '../storage';
import { APP_VERSION } from '../version';
import {
  DEFAULT_UPDATE_STATE,
  applyCheckResult,
  parseLatestRelease,
  shouldCheckForUpdate,
  shouldShowUpdateBadge,
  UPDATE_API_URL,
  type ReleaseInfo,
  type UpdateState,
} from './updateCheck';

export type { UpdateVariant } from '../../native/bridge';

const DOWNLOAD_PAGE_URL =
  'https://a9531e3e679ab1439.app.workbuddy.host/?sharecode=ELQVZ65W4U';

/** 应用内更新包阶段：未开始 / 后台下载中 / 下载完成待安装 */
export type UpdateApkPhase = 'downloading' | 'ready';

export interface UpdateApkProgress {
  version: string;
  variant: UpdateVariant;
  received: number;
  total: number;
  phase: UpdateApkPhase;
}

interface UpdateContextValue {
  currentVersion: string;
  availableUpdate: ReleaseInfo | null;
  checking: boolean;
  lastCheckAt: number;
  /** 手动或定时检查；force=true 时忽略 7 天间隔 */
  checkNow: (force?: boolean) => Promise<ReleaseInfo | null>;
  /** 忽略当前新版本，红点消失，7 天后再提示 */
  ignoreUpdate: () => void;
  /** 应用内更新包状态：null 表示当前没有进行中/就绪的包 */
  apk: UpdateApkProgress | null;
  /** 按用户选择的版本（完整版 / 精简版）开始或续传下载更新包 */
  startDownload: (
    release: ReleaseInfo,
    variant?: UpdateVariant,
  ) => Promise<void>;
  /** 拉起系统安装器；返回是否需要先去授权；签名不一致时返回 signatureMismatch */
  installApk: () => Promise<
    'installing' | 'permission' | 'signatureMismatch' | 'failed'
  >;
}

const UpdateContext = createContext<UpdateContextValue | null>(null);

function normalizeState(raw: unknown): UpdateState {
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_UPDATE_STATE;
  }
  const value = raw as Partial<UpdateState>;
  const cached = value.cachedRelease;
  if (
    !cached ||
    typeof cached !== 'object' ||
    typeof cached.version !== 'string' ||
    typeof cached.url !== 'string'
  ) {
    return {
      lastCheckAt:
        typeof value.lastCheckAt === 'number' && value.lastCheckAt > 0
          ? value.lastCheckAt
          : 0,
      ignoredVersion:
        typeof value.ignoredVersion === 'string' ? value.ignoredVersion : null,
      ignoredAt:
        typeof value.ignoredAt === 'number' && value.ignoredAt > 0
          ? value.ignoredAt
          : null,
      cachedRelease: null,
    };
  }
  const asSize = (input: unknown): number | null =>
    typeof input === 'number' && Number.isFinite(input) && input > 0
      ? input
      : null;
  return {
    lastCheckAt:
      typeof value.lastCheckAt === 'number' && value.lastCheckAt > 0
        ? value.lastCheckAt
        : 0,
    ignoredVersion:
      typeof value.ignoredVersion === 'string' ? value.ignoredVersion : null,
    ignoredAt:
      typeof value.ignoredAt === 'number' && value.ignoredAt > 0
        ? value.ignoredAt
        : null,
      cachedRelease: {
        version: cached.version,
        url: cached.url,
        notes: String(cached.notes ?? ''),
        apkUrl:
          typeof cached.apkUrl === 'string' && cached.apkUrl
            ? cached.apkUrl
            : null,
        liteApkUrl:
          typeof cached.liteApkUrl === 'string' && cached.liteApkUrl
            ? cached.liteApkUrl
            : null,
        apkSize: asSize(cached.apkSize),
        liteApkSize: asSize(cached.liteApkSize),
        apkSha256:
          typeof cached.apkSha256 === 'string' && /^[a-f0-9]{64}$/i.test(cached.apkSha256)
            ? cached.apkSha256.toLowerCase()
            : null,
        liteApkSha256:
          typeof cached.liteApkSha256 === 'string' && /^[a-f0-9]{64}$/i.test(cached.liteApkSha256)
            ? cached.liteApkSha256.toLowerCase()
            : null,
      },
  };
}

const RETRY_DELAYS_MS = [5000, 15000, 30000];

export function UpdateProvider({ children }: { children: React.ReactNode }) {
  const [currentVersion, setCurrentVersion] = useState(APP_VERSION);
  const [state, setState] = useState<UpdateState>(DEFAULT_UPDATE_STATE);
  const [checking, setChecking] = useState(false);
  const [apk, setApk] = useState<UpdateApkProgress | null>(null);
  const stateRef = useRef<UpdateState>(DEFAULT_UPDATE_STATE);
  const versionRef = useRef(APP_VERSION);
  const startedRef = useRef<Set<string>>(new Set());
  const retryCountRef = useRef<Map<string, number>>(new Map());
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resumeRef = useRef<(() => void) | null>(null);
  const bootstrappedRef = useRef(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [stored, nativeVersion] = await Promise.all([
        loadJSON<unknown>(STORAGE_KEYS.updates, DEFAULT_UPDATE_STATE),
        getAppVersion(),
      ]);
      if (!alive) {
        return;
      }
      const version = nativeVersion.versionName || APP_VERSION;
      versionRef.current = version;
      setCurrentVersion(version);
      const next = normalizeState(stored);
      stateRef.current = next;
      setState(next);
      setLoaded(true);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const commit = useCallback((updater: (prev: UpdateState) => UpdateState) => {
    setState(prev => {
      const next = updater(prev);
      stateRef.current = next;
      void saveJSON(STORAGE_KEYS.updates, next);
      return next;
    });
  }, []);

  const checkNow = useCallback(
    async (force = false): Promise<ReleaseInfo | null> => {
      const now = Date.now();
      if (!force && !shouldCheckForUpdate(now, stateRef.current.lastCheckAt)) {
        return stateRef.current.cachedRelease;
      }
      setChecking(true);
      let fetched: ReleaseInfo | null = null;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 6000);
        try {
          const response = await fetch(UPDATE_API_URL, {
            method: 'GET',
            headers: { Accept: 'application/vnd.github+json' },
            signal: controller.signal,
          });
          if (response.ok) {
            fetched = parseLatestRelease(
              await response.json(),
              DOWNLOAD_PAGE_URL,
            );
          }
        } finally {
          clearTimeout(timer);
        }
      } catch {
        // 网络失败 / 超时：fetched 保持 null，applyCheckResult 会原样保留缓存
      } finally {
        setChecking(false);
      }
      const prev = stateRef.current;
      const next = applyCheckResult(prev, fetched, versionRef.current, now, force);
      if (next !== prev) {
        commit(() => next);
      }
      return next.cachedRelease;
    },
    [commit],
  );

  /**
   * 应用内后台下载（含续传）。只有用户明确选定版本后才会开始新下载；
   * 启动时的恢复逻辑也只续传已经存在的半成品，不会擅自下载完整包。
   */
  const startDownload = useCallback(
    async (release: ReleaseInfo, variant: UpdateVariant = 'full') => {
      const url = variant === 'lite' ? release.liteApkUrl : release.apkUrl;
      if (!url) {
        return;
      }
      const key = `${release.version}:${variant}`;
      if (startedRef.current.has(key)) {
        return;
      }
      startedRef.current.add(key);
      setApk({
        version: release.version,
        variant,
        received: 0,
        total: 0,
        phase: 'downloading',
      });
      // 传入 Release 说明中的 SHA-256：原生层下载完成后先验摘要，
      // 不匹配直接丢弃成品与半成品并报错，防止传输途中被替换
      const sha256 =
        (variant === 'lite' ? release.liteApkSha256 : release.apkSha256) ??
        '';
      const result = await downloadUpdateApk(
        url,
        release.version,
        variant,
        sha256,
      );
      if (result) {
        retryCountRef.current.delete(key);
        setApk({
          version: release.version,
          variant,
          received: result.size,
          total: result.size,
          phase: 'ready',
        });
      } else {
        startedRef.current.delete(key);
        // 下载在发出进度事件前就失败时不能把界面留在「下载中」不动，清掉让用户可以重试
        setApk(current =>
          current &&
          current.version === release.version &&
          current.variant === variant
            ? null
            : current,
        );
      }
    },
    [],
  );

  // 下载进度事件：网络波动中断时保留半成品，错误自动重试后放弃
  useEffect(() => {
    const sub = subscribeUpdateProgress((event: UpdateProgressEvent) => {
      const variant: UpdateVariant =
        event.variant === 'lite' ? 'lite' : 'full';
      const key = `${event.version}:${variant}`;
      if (event.phase === 'error') {
        startedRef.current.delete(key);
        const count = retryCountRef.current.get(key) ?? 0;
        if (count < RETRY_DELAYS_MS.length) {
          retryCountRef.current.set(key, count + 1);
          if (retryTimerRef.current) {
            clearTimeout(retryTimerRef.current);
          }
          retryTimerRef.current = setTimeout(() => {
            const release = stateRef.current.cachedRelease;
            const url =
              variant === 'lite' ? release?.liteApkUrl : release?.apkUrl;
            if (
              release &&
              release.version === event.version &&
              url &&
              shouldShowUpdateBadge(
                release,
                versionRef.current,
                stateRef.current,
              )
            ) {
              void startDownload(release, variant);
            }
          }, RETRY_DELAYS_MS[count]);
        }
        setApk(current =>
          current &&
          current.version === event.version &&
          current.variant === variant
            ? null
            : current,
        );
        return;
      }
      setApk({
        version: event.version,
        variant,
        received: event.received,
        total: event.total,
        phase: event.phase === 'done' ? 'ready' : 'downloading',
      });
    });
    return () => {
      sub.remove();
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
      }
    };
  }, [startDownload]);

  // 启动链路：清理已安装/过期安装包 → 只恢复已有半成品或已下载完成的包，不自动下载新包
  resumeRef.current = () => {
    const current = versionRef.current;
    const release = stateRef.current.cachedRelease;
    // 用户已忽略的版本不再后台偷跑流量下载
    if (
      !release ||
      !shouldShowUpdateBadge(release, current, stateRef.current)
    ) {
      return;
    }
    void (async () => {
      const order: UpdateVariant[] = current.includes('lite')
        ? ['lite', 'full']
        : ['full', 'lite'];
      for (const variant of order) {
        const status = await getUpdateApkStatus(release.version, variant);
        if (status?.complete) {
          setApk({
            version: release.version,
            variant,
            received: status.completeSize,
            total: status.completeSize,
            phase: 'ready',
          });
          return;
        }
      }
      for (const variant of order) {
        const url = variant === 'lite' ? release.liteApkUrl : release.apkUrl;
        if (!url) {
          continue;
        }
        const status = await getUpdateApkStatus(release.version, variant);
        if (status && status.partialSize > 0) {
          // 上一次下载的半成品还在：接着下，不重来
          setApk({
            version: release.version,
            variant,
            received: status.partialSize,
            total: 0,
            phase: 'downloading',
          });
          await startDownload(release, variant);
          return;
        }
      }
    })();
  };

  useEffect(() => {
    if (!loaded || bootstrappedRef.current) {
      return;
    }
    bootstrappedRef.current = true;
    void cleanupUpdateApks(versionRef.current);
    resumeRef.current?.();
  }, [loaded]);

  const ignoreUpdate = useCallback(() => {
    commit(prev => ({
      ...prev,
      ignoredVersion: prev.cachedRelease?.version ?? prev.ignoredVersion,
      ignoredAt: Date.now(),
    }));
  }, [commit]);

  const installApk = useCallback(async () => {
    // 下载尚未完成时不给安装入口任何机会（半成品文件装不上还会报错）
    if (!apk || apk.phase !== 'ready') {
      return 'failed';
    }
    return installUpdateApk(apk.version, apk.variant);
  }, [apk]);

  const availableUpdate = useMemo(
    () =>
      shouldShowUpdateBadge(state.cachedRelease, currentVersion, state)
        ? state.cachedRelease
        : null,
    [state, currentVersion],
  );

  const value = useMemo<UpdateContextValue>(
    () => ({
      currentVersion,
      availableUpdate,
      checking,
      lastCheckAt: state.lastCheckAt,
      checkNow,
      ignoreUpdate,
      apk,
      startDownload,
      installApk,
    }),
    [
      currentVersion,
      availableUpdate,
      checking,
      state.lastCheckAt,
      checkNow,
      ignoreUpdate,
      apk,
      startDownload,
      installApk,
    ],
  );

  return (
    <UpdateContext.Provider value={value}>
      {children}
    </UpdateContext.Provider>
  );
}

export function useUpdate(): UpdateContextValue {
  const context = useContext(UpdateContext);
  if (!context) {
    throw new Error('useUpdate 必须在 UpdateProvider 内使用');
  }
  return context;
}
