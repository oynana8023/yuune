/** 静默检测间隔：7 天；忽略某版本后同样 7 天内不再出现红点 */
export const UPDATE_CHECK_INTERVAL_DAYS = 7;
export const UPDATE_API_URL =
  'https://api.github.com/repos/oynana8023/yuune/releases/latest';

export interface ReleaseAsset {
  url: string;
  /** 资产字节数；GitHub API 未提供时为 null */
  size: number | null;
}

export interface ReleaseInfo {
  version: string;
  url: string;
  notes: string;
  /** 应用内更新用的完整版 APK 直链；Release 未附 APK 时为 null */
  apkUrl: string | null;
  /** 精简版 APK 直链；Release 未附精简版时为 null */
  liteApkUrl: string | null;
  /** 完整版 / 精简版 APK 大小（字节），用于版本选择弹层展示 */
  apkSize: number | null;
  liteApkSize: number | null;
  /** 完整版 / 精简版 APK 的 SHA-256 摘要（Release 说明中的 `sha256(full)=…` 行），用于下载完整性校验 */
  apkSha256: string | null;
  liteApkSha256: string | null;
}

/**
 * 从 Release 说明解析 APK 摘要行，形如：
 *   sha256(full)=3f2a…（或「完整版 SHA-256: 3f2a…」）
 *   sha256(lite)=9c1b…（或「精简版 SHA-256: 9c1b…」）
 * 大小写不敏感；解析失败或格式非法时返回 null，此时跳过摘要校验
 * （安装前的签名证书指纹校验仍然无条件执行）。
 */
export function parseApkSha256(
  notes: string,
  variant: 'full' | 'lite',
): string | null {
  const hexPattern = '[a-fA-F0-9]{64}';
  // 每条正则的最后一个捕获组固定是摘要本身
  const patterns = [
    `sha256\\s*\\(\\s*${variant}\\s*\\)\\s*[=:]\\s*(${hexPattern})`,
    variant === 'full'
      ? `(?:完整版|完整包)\\s*SHA-?256\\s*[=:]\\s*(${hexPattern})`
      : `(?:精简版|精简包|lite)\\s*SHA-?256\\s*[=:]\\s*(${hexPattern})`,
  ];
  for (const pattern of patterns) {
    const match = new RegExp(pattern, 'i').exec(notes);
    const hex = match?.[1]?.toLowerCase();
    if (hex) {
      return hex;
    }
  }
  return null;
}

export interface ApkAssetVariants {
  full: ReleaseAsset | null;
  lite: ReleaseAsset | null;
}

interface RawAsset extends ReleaseAsset {
  name: string;
}

function collectApkAssets(assets: unknown): RawAsset[] {
  if (!Array.isArray(assets)) {
    return [];
  }
  const list: RawAsset[] = [];
  for (const item of assets) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const raw = item as Record<string, unknown>;
    const name = String(raw.name ?? '').trim();
    const url = String(raw.browser_download_url ?? raw.url ?? '').trim();
    if (!name.toLowerCase().endsWith('.apk') || !url) {
      continue;
    }
    const rawSize = Number(raw.size);
    list.push({
      name,
      url,
      size: Number.isFinite(rawSize) && rawSize > 0 ? rawSize : null,
    });
  }
  return list;
}

/**
 * 从 Release 资产里同时挑出完整版与精简版 APK。
 * 完整版优先精确匹配 yuune-v{version}-local.apk，其次任意不带 lite 的 APK；
 * 精简版优先精确匹配 yuune-v{version}-local-lite.apk，其次任意带 lite 的 APK。
 */
export function pickApkAssetVariants(
  assets: unknown,
  version: string,
): ApkAssetVariants {
  const list = collectApkAssets(assets);
  if (list.length === 0) {
    return { full: null, lite: null };
  }
  const normalized = version.trim().replace(/^v/i, '').toLowerCase();
  const findExact = (suffix: string) =>
    list.find(asset => {
      const name = asset.name.toLowerCase();
      return (
        name === `yuune-v${normalized}-local${suffix}.apk` ||
        name === `yuune-${normalized}-local${suffix}.apk`
      );
    });
  const full =
    findExact('') ??
    list.find(asset => !asset.name.toLowerCase().includes('lite')) ??
    null;
  const lite =
    findExact('-lite') ??
    list.find(asset => asset.name.toLowerCase().includes('lite')) ??
    null;
  return {
    full: full ? { url: full.url, size: full.size } : null,
    lite: lite ? { url: lite.url, size: lite.size } : null,
  };
}

/**
 * 兼容旧调用：只取完整版 APK 直链。
 * 优先精确匹配 yuune-v{version}-local.apk，其次任意不带 lite 的 APK 资产。
 */
export function pickApkAssetUrl(
  assets: unknown,
  version: string,
): string | null {
  return pickApkAssetVariants(assets, version).full?.url ?? null;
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
  const variants = pickApkAssetVariants(raw.assets, version);
  const directApk = url.toLowerCase().endsWith('.apk') ? url : null;
  const apkUrl = variants.full?.url ?? directApk;
  return {
    version,
    url,
    notes,
    apkUrl,
    liteApkUrl: variants.lite?.url ?? null,
    apkSize: variants.full?.size ?? null,
    liteApkSize: variants.lite?.size ?? null,
    apkSha256: parseApkSha256(notes, 'full'),
    liteApkSha256: parseApkSha256(notes, 'lite'),
  };
}
