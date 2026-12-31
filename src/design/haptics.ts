import { nativeHaptic } from '../native/bridge';

export type HapticKind = 'light' | 'medium' | 'tick' | 'long';

function isTestEnvironment(): boolean {
  const runtime = globalThis as unknown as {
    process?: { env?: { NODE_ENV?: string } };
  };
  return runtime.process?.env?.NODE_ENV === 'test';
}

/**
 * 轻触感反馈的统一入口。
 *
 * 走系统 HapticFeedback（原生层 View.performHapticFeedback），
 * 不需要额外权限，也会遵循用户在系统里关闭触感反馈的选择。
 * 不阻塞交互：调用后不等待返回，失败静默忽略。
 *
 * 使用约定：
 * - light：轻按（分段选择、开关、返回）
 * - tick：切换 tab、切歌等离散操作
 * - medium：播放 / 暂停等主要操作
 */
export function haptic(kind: HapticKind = 'light'): void {
  if (isTestEnvironment()) {
    return;
  }
  try {
    void nativeHaptic(kind);
  } catch {
    // 触感不可用时不影响任何功能
  }
}
