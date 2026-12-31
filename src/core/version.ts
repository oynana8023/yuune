/**
 * 应用版本号唯一来源。
 * 与 package.json 的 version、android/app/build.gradle 的 versionName 保持一致，
 * 由 __tests__/versionConsistency.test.ts 校验，避免多处写死后漂移。
 */
export const APP_VERSION = '0.64.0';
