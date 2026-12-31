import { APP_VERSION } from '../src/core/version';

const readFileSync = require('fs').readFileSync as (
  path: string,
  encoding: string,
) => string;

describe('版本号一致性', () => {
  it('JS 应用版本与 package.json / android build.gradle 同步', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf-8'));
    expect(APP_VERSION).toBe(pkg.version);
    const gradle = readFileSync('android/app/build.gradle', 'utf-8');
    expect(gradle).toContain(
      `versionName project.hasProperty('liteBuild') ? "${APP_VERSION}-lite" : "${APP_VERSION}"`,
    );
    const code = Number(APP_VERSION.split('.')[1]);
    expect(gradle).toContain(`versionCode ${code}`);
  });

  it('音源环境不再写死旧版本号', () => {
    const ysp = readFileSync('src/core/plugins/yuuneRuntime.ts', 'utf-8');
    const mf = readFileSync('src/core/plugins/musicFreeRuntime.ts', 'utf-8');
    expect(ysp).toContain('appVersion: APP_VERSION');
    expect(mf).toContain('appVersion: APP_VERSION');
    expect(ysp).not.toContain('0.43.0');
    expect(mf).not.toContain('0.43.0');
  });
});
