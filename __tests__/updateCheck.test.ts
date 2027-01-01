import {
  DEFAULT_UPDATE_STATE,
  compareVersions,
  isIgnoredRecently,
  isNewerVersion,
  parseLatestRelease,
  shouldCheckForUpdate,
  shouldShowUpdateBadge,
} from '../src/core/update/updateCheck';

const DAY = 24 * 60 * 60 * 1000;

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
    const release = {
      version: '0.69.0',
      url: 'https://example.com/release',
      notes: '',
    };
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
    });
    expect(parseLatestRelease({}, 'https://fallback.example')).toBeNull();
  });
});
