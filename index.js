/**
 * @format
 */

import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';
import { recordJsError } from './src/native/bridge';

/**
 * 全局 JS 异常捕获。
 *
 * 【关键】React Native 在正式版（release）里，未捕获的 JS 异常会让整个 App 崩掉，
 * 而崩溃现场只留在系统日志里，用户看不到、开发也难复现。
 * 这里在应用入口就装上处理器，把异常连同栈帧写进原生崩溃日志，
 * 用户下次在「我的 → 崩溃日志」里就能直接看到出错位置。
 *
 * 注意：这里只记录、不吞掉。异常仍会继续抛给 RN 默认处理器，
 * 保持“该崩还是崩”的语义，只是不再丢失现场。
 *
 * 说明：本文件是 .js（由 Babel 的 Flow 插件解析），因此这里只能写标准 JS，
 * 不能使用 TS 的类型断言语法（`as`），否则打包会直接报 SyntaxError。
 *
 * 另外这里用 `global` 而不是 `globalThis`：
 * globalThis 是 ES2020 才引入的，在较老的 Hermes 运行时上可能不存在；
 * 而 `global` 是 React Native / Hermes 一直提供的全局对象，
 * 兼容性更好，且不会触发 eslint 的 no-undef。
 */
const globalErrorUtils =
  typeof global !== 'undefined' && global.ErrorUtils ? global.ErrorUtils : undefined;

if (
  globalErrorUtils &&
  typeof globalErrorUtils.setGlobalHandler === 'function' &&
  typeof globalErrorUtils.getGlobalHandler === 'function'
) {
  const previousHandler = globalErrorUtils.getGlobalHandler();
  globalErrorUtils.setGlobalHandler(function (error, isFatal) {
    try {
      const err = error instanceof Error ? error : new Error(String(error));
      void recordJsError(
        (isFatal ? '[fatal] ' : '') + (err.message || ''),
        err.stack || String(error),
      );
    } catch (e) {
      // 记录失败不能影响异常继续上报
    }
    if (typeof previousHandler === 'function') {
      previousHandler(error, isFatal);
    }
  });
}

AppRegistry.registerComponent(appName, () => App);
