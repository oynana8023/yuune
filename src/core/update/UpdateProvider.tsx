import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { getAppVersion } from '../../native/bridge';
import { loadJSON, saveJSON, STORAGE_KEYS } from '../storage';
import { APP_VERSION } from '../version';
import {
  DEFAULT_UPDATE_STATE,
  isNewerVersion,
  parseLatestRelease,
  shouldCheckForUpdate,
  shouldShowUpdateBadge,
  UPDATE_API_URL,
  type ReleaseInfo,
  type UpdateState,
} from './updateCheck';

const DOWNLOAD_PAGE_URL =
  'https://a9531e3e679ab1439.app.workbuddy.host/?sharecode=ELQVZ65W4U';

interface UpdateContextValue {
  currentVersion: string;
  availableUpdate: ReleaseInfo | null;
  checking: boolean;
  lastCheckAt: number;
  /** 手动或定时检查；force=true 时忽略 7 天间隔 */
  checkNow: (force?: boolean) => Promise<ReleaseInfo | null>;
  /** 忽略当前新版本，红点消失，7 天后再提示 */
  ignoreUpdate: () => void;
}

const UpdateContext = createContext<UpdateContextValue | null>(null);

function normalizeState(raw: unknown): UpdateState {
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_UPDATE_STATE;
  }
  const value = raw as Partial<UpdateState>;
  const cached = value.cachedRelease;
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
    cachedRelease:
      cached &&
      typeof cached === 'object' &&
      typeof cached.version === 'string' &&
      typeof cached.url === 'string'
        ? {
            version: cached.version,
            url: cached.url,
            notes: String(cached.notes ?? ''),
          }
        : null,
  };
}

export function UpdateProvider({ children }: { children: React.ReactNode }) {
  const [currentVersion, setCurrentVersion] = useState(APP_VERSION);
  const [state, setState] = useState<UpdateState>(DEFAULT_UPDATE_STATE);
  const [checking, setChecking] = useState(false);
  const stateRef = useRef<UpdateState>(DEFAULT_UPDATE_STATE);
  const versionRef = useRef(APP_VERSION);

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
      let release: ReleaseInfo | null = null;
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
            release = parseLatestRelease(
              await response.json(),
              DOWNLOAD_PAGE_URL,
            );
          }
        } finally {
          clearTimeout(timer);
        }
      } catch {
        // 静默失败：不打扰用户，7 天后再试
      } finally {
        setChecking(false);
      }
      const finalRelease =
        release && isNewerVersion(release.version, versionRef.current)
          ? release
          : null;
      commit(prev => ({
        ...prev,
        lastCheckAt: now,
        cachedRelease: finalRelease,
      }));
      return finalRelease;
    },
    [commit],
  );

  // 进入 APP 后延迟 3 秒静默检测（3/7 天一次），绝不弹窗提醒
  useEffect(() => {
    const timer = setTimeout(() => {
      void checkNow(false);
    }, 3000);
    return () => clearTimeout(timer);
  }, [checkNow]);

  const ignoreUpdate = useCallback(() => {
    commit(prev => ({
      ...prev,
      ignoredVersion: prev.cachedRelease?.version ?? prev.ignoredVersion,
      ignoredAt: Date.now(),
    }));
  }, [commit]);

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
    }),
    [currentVersion, availableUpdate, checking, state.lastCheckAt, checkNow, ignoreUpdate],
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
