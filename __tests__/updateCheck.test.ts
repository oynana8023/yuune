import {
  DEFAULT_UPDATE_STATE,
  compareVersions,
  isIgnoredRecently,
  isNewerVersion,
  parseLatestRelease,
  pickApkAssetUrl,
  shouldCheckForUpdate,
  shouldShowUpdateBadge,
} from '../src/core/update/updateCheck';

const DAY = 24 * 60 * 60 * 1000;

const release = {
  version: '0.69.0',
  url: 'https://example.com/release',
  notes: '',
  apkUrl: null,
  liteApkUrl: null,
  apkSize: null,
  liteApkSize: null,
  apkSha256: null,
  liteApkSha256: null,
};

describe('在线更新静默检测与红点', () => {
  it('语义化版本比较兼容 v 前缀与 -lite 后缀', () => {
    expect(compareVersions('0.69.0', '0.68.0')).toBe(1);
    expect(compareVersions('0.68.0', '0.68.0')).toBe(0);
    expect(compareVersions('0.67.9', '0.68.0')).toBe(-1);
    expect(isNewerVersion('v0.69.0', '0.68.0-lite')).toBe(true);
    expect(isNewerVersion('0.68.0', '0.68.0-lite')).toBe(false);
  });

  it('每 7 天检测一次', () => {
    expect(shouldCheckForUpdate(1000, 0)).toBe(true);
    expect(shouldCheckForUpdate(1000 + 6 * DAY, 1000)).toBe(false);
    expect(shouldCheckForUpdate(1000 + 7 * DAY, 1000)).toBe(true);
  });

  it('忽略之后 7 天内红点不再出现，到期后重新出现', () => {
    const now = 10 * DAY;
    const ignored = {
      ...DEFAULT_UPDATE_STATE,
      cachedRelease: release,
      ignoredVersion: '0.69.0',
      ignoredAt: now,
    };
    expect(shouldShowUpdateBadge(release, '0.68.0', ignored, now)).toBe(false);
    expect(shouldShowUpdateBadge(release, '0.68.0', ignored, now + 6 * DAY)).toBe(false);
    expect(shouldShowUpdateBadge(release, '0.68.0', ignored, now + 7 * DAY)).toBe(true);
    expect(isIgnoredRecently('0.70.0', ignored, now)).toBe(false);
    expect(
      shouldShowUpdateBadge(release, '0.69.0', DEFAULT_UPDATE_STATE, now),
    ).toBe(false);
  });

  it('解析 GitHub Releases API 响应', () => {
    expect(
      parseLatestRelease(
        {
          tag_name: 'v0.69.0',
          html_url: 'https://github.com/oynana8023/yuune/releases/tag/v0.69.0',
          body: '更新说明',
        },
        'https://fallback.example',
      ),
    ).toEqual({
      version: 'v0.69.0',
      url: 'https://github.com/oynana8023/yuune/releases/tag/v0.69.0',
      notes: '更新说明',
      apkUrl: null,
      liteApkUrl: null,
      apkSize: null,
      liteApkSize: null,
      apkSha256: null,
      liteApkSha256: null,
    });
    expect(parseLatestRelease({}, 'https://fallback.example')).toBeNull();
  });

  it('从 Release 说明解析 APK SHA-256 摘要（应用内更新完整性校验）', () => {
    const digestFull = 'a'.repeat(64);
    const digestLite = 'b'.repeat(64);
    const notes = [
      '## 更新内容',
      '',
      `sha256(full)=${digestFull}`,
      `sha256(lite)=${digestLite}`,
    ].join('\n');
    const parsed = parseLatestRelease(
      { tag_name: 'v0.90.0', html_url: 'https://example.com/r', body: notes },
      'https://fallback.example',
    );
    expect(parsed?.apkSha256).toBe(digestFull);
    expect(parsed?.liteApkSha256).toBe(digestLite);

    // 中文别名格式也支持
    const cn = parseLatestRelease(
      {
        tag_name: 'v0.90.0',
        body: `完整版 SHA-256: ${'c'.repeat(64)}\n精简版 SHA-256: ${'d'.repeat(64)}`,
      },
      'https://fallback.example',
    );
    expect(cn?.apkSha256).toBe('c'.repeat(64));
    expect(cn?.liteApkSha256).toBe('d'.repeat(64));

    // 说明里没有摘要时不校验（安装前的签名证书校验仍然生效）
    const none = parseLatestRelease(
      { tag_name: 'v0.90.0', body: '普通说明' },
      'https://fallback.example',
    );
    expect(none?.apkSha256).toBeNull();
    expect(none?.liteApkSha256).toBeNull();
  });

  it('从 Release 资产中挑选应用内更新的完整版 APK 直链', () => {
    // 精确匹配完整版 APK
    expect(
      pickApkAssetUrl(
        [
          {
            name: 'yuune-v0.75.0-local-lite.apk',
            browser_download_url: 'https://example.com/yuune-v0.75.0-local-lite.apk',
          },
          {
            name: 'yuune-v0.75.0-local.apk',
            browser_download_url: 'https://example.com/yuune-v0.75.0-local.apk',
          },
        ],
        'v0.75.0',
      ),
    ).toBe('https://example.com/yuune-v0.75.0-local.apk');
    // 没有精确名时取不带 lite 的任意 APK
    expect(
      pickApkAssetUrl(
        [
          { name: 'yuune-lite.apk', browser_download_url: 'https://example.com/lite.apk' },
          { name: 'yuune-full.apk', browser_download_url: 'https://example.com/full.apk' },
        ],
        '0.76.0',
      ),
    ).toBe('https://example.com/full.apk');
    // 只有 lite 资产时不做应用内更新（避免 lite 覆盖完整版），回退到跳转更新
    expect(
      pickApkAssetUrl(
        [{ name: 'yuune-lite.apk', browser_download_url: 'https://example.com/lite.apk' }],
        '0.77.0',
      ),
    ).toBeNull();
    // 无 APK 资产返回 null，走原跳转兜底
    expect(pickApkAssetUrl([{ name: 'notes.md' }], '0.78.0')).toBeNull();
    expect(pickApkAssetUrl(null, '0.78.0')).toBeNull();
    // URL 直链本身是 APK 时解析结果直接可用
    expect(
      parseLatestRelease(
        {
          tag_name: 'v0.75.0',
          url: 'https://example.com/yuune-v0.75.0-local.apk',
        },
        'https://fallback.example',
      )?.apkUrl,
    ).toBe('https://example.com/yuune-v0.75.0-local.apk');
  });
});
