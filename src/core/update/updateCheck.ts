/** 静默检测间隔：7 天；忽略某版本后同样 7 天内不再出现红点 */
export const UPDATE_CHECK_INTERVAL_DAYS = 7;
export const UPDATE_API_URL =
  'https://api.github.com/repos/oynana8023/yuune/releases/latest';

export interface ReleaseInfo {
  version: string;
  url: string;
  notes: string;
  /** 应用内更新用的完整版 APK 直链；Release 未附 APK 时为 null */
  apkUrl: string | null;
}

/**
 * 从 Release 资产里挑出应用内更新可用的完整版 APK 直链。
 * 优先精确匹配 yuune-v{version}-local.apk，其次任意不带 lite 的 APK 资产。
 */
export function pickApkAssetUrl(
  assets: unknown,
  version: string,
): string | null {
  if (!Array.isArray(assets)) {
    return null;
  }
  const normalized = version.trim().replace(/^v/i, '');
  interface Asset {
    name: string;
    url: string;
  }
  const list: Asset[] = [];
  for (const item of assets) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const raw = item as Record<string, unknown>;
    const name = String(raw.name ?? '').trim();
    const url = String(raw.browser_download_url ?? raw.url ?? '').trim();
    if (name.toLowerCase().endsWith('.apk') && url) {
      list.push({ name, url });
    }
  }
  if (list.length === 0) {
    return null;
  }
  const exact = list.find(
    asset =>
      asset.name.toLowerCase() ===
        `yuune-v${normalized}-local.apk`.toLowerCase() ||
      asset.name.toLowerCase() === `yuune-${normalized}-local.apk`.toLowerCase(),
  );
  if (exact) {
    return exact.url;
  }
  const full = list.find(asset => !asset.name.toLowerCase().includes('lite'));
  return full ? full.url : null;
}

export interface UpdateState {
  lastCheckAt: number;
  ignoredVersion: string | null;
  ignoredAt: number | null;
  cachedRelease: ReleaseInfo | null;
}

export const DEFAULT_UPDATE_STATE: UpdateState = {
  lastCheckAt: 0,
  ignoredVersion: null,
  ignoredAt: null,
  cachedRelease: null,
};

/** 语义化版本比较：a 比 b 新返回正数，相等返回 0，更旧返回负数 */
export function compareVersions(a: string, b: string): number {
  const parse = (value: string) =>
    value
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map(part => {
        const num = Number.parseInt(part, 10);
        return Number.isFinite(num) ? num : 0;
      });
  const left = parse(a);
  const right = parse(b);
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) {
      return diff > 0 ? 1 : -1;
    }
  }
  return 0;
}

export function isNewerVersion(candidate: string, current: string): boolean {
  if (!candidate.trim() || !current.trim()) {
    return false;
  }
  return compareVersions(candidate, current) > 0;
}

export function shouldCheckForUpdate(
  now: number,
  lastCheckAt: number,
  intervalDays = UPDATE_CHECK_INTERVAL_DAYS,
): boolean {
  if (!Number.isFinite(lastCheckAt) || lastCheckAt <= 0) {
    return true;
  }
  return now - lastCheckAt >= intervalDays * 24 * 60 * 60 * 1000;
}

export function isIgnoredRecently(
  version: string,
  state: UpdateState,
  now: number,
  intervalDays = UPDATE_CHECK_INTERVAL_DAYS,
): boolean {
  if (state.ignoredVersion !== version || !state.ignoredAt) {
    return false;
  }
  return now - state.ignoredAt < intervalDays * 24 * 60 * 60 * 1000;
}

/** 是否应在设置/关于页显示更新红点：不弹窗，仅角标 */
export function shouldShowUpdateBadge(
  release: ReleaseInfo | null,
  currentVersion: string,
  state: UpdateState,
  now = Date.now(),
): boolean {
  if (!release || !isNewerVersion(release.version, currentVersion)) {
    return false;
  }
  return !isIgnoredRecently(release.version, state, now);
}

/**
 * 合并一次检测结果到持久化状态：
 * - 请求失败（fetched 为 null）时原样返回旧状态：不清空已缓存的新版本，
 *   也不推进 lastCheckAt，下一次启动/操作还能立刻重试；
 * - 请求成功但没有更新的版本时清掉旧缓存（该版本已安装或已撤下）；
 * - 服务端返回的版本比本地缓存还旧（CDN 缓存滞后）时保留本地更新的那个；
 * - 用户主动点「立即检查更新」（force=true）查到同一版本时解除「忽略」，
 *   否则界面会一边提示发现新版本一边把更新入口藏起来。
 */
export function applyCheckResult(
  prev: UpdateState,
  fetched: ReleaseInfo | null,
  currentVersion: string,
  now: number,
  force = false,
): UpdateState {
  if (!fetched) {
    return prev;
  }
  const fetchedRelease = isNewerVersion(fetched.version, currentVersion)
    ? fetched
    : null;
  // 请求成功但服务端最新版本已不高于当前版本：说明已升级 / 版本被撤下，清掉旧缓存
  if (!fetchedRelease) {
    return {
      lastCheckAt: now,
      cachedRelease: null,
      ignoredVersion: prev.ignoredVersion,
      ignoredAt: prev.ignoredAt,
    };
  }
  const prevRelease =
    prev.cachedRelease &&
    isNewerVersion(prev.cachedRelease.version, currentVersion)
      ? prev.cachedRelease
      : null;
  const cachedRelease =
    prevRelease && isNewerVersion(prevRelease.version, fetchedRelease.version)
      ? prevRelease
      : fetchedRelease;
  const clearIgnore =
    force &&
    Boolean(cachedRelease) &&
    prev.ignoredVersion === cachedRelease?.version;
  return {
    lastCheckAt: now,
    cachedRelease,
    ignoredVersion: clearIgnore ? null : prev.ignoredVersion,
    ignoredAt: clearIgnore ? null : prev.ignoredAt,
  };
}

/** 兼容 GitHub Releases API 与自定义 JSON 结构 */
export function parseLatestRelease(
  payload: unknown,
  fallbackUrl: string,
): ReleaseInfo | null {
  if (!payload || typeof payload !== 'object') {
    return null;
  }
  const raw = payload as Record<string, unknown>;
  const version = String(raw.tag_name ?? raw.version ?? '').trim();
  if (!version) {
    return null;
  }
  const url =
    String(raw.html_url ?? raw.url ?? '').trim() || fallbackUrl;
  const notes = String(raw.body ?? raw.notes ?? '').trim();
  const apkUrl =
    pickApkAssetUrl(raw.assets, version) ||
    (url.toLowerCase().endsWith('.apk') ? url : null);
  return { version, url, notes, apkUrl };
}
