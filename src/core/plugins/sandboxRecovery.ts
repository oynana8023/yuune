/**
 * 音源沙箱（不可见 WebView）被系统回收 / 渲染进程崩溃后会被原生层销毁重建。
 * 重建后的新 WebView 里没有任何已加载的音源定义，此时 JS 侧仍以为音源已加载，
 * 调用会直接失败。这里统一识别「沙箱丢失」类错误，清掉已加载标记、重新加载后重试一次。
 */

const SANDBOX_LOST_RE =
  /尚未加载|未注册|未加载|not loaded|沙箱已?失效|插件沙箱|音源沙箱|正在重建|沙箱不可用|沙箱进程|运行时已关闭|E_MF_SANDBOX/i;

export function isSandboxLostError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : String((error as { message?: unknown } | null)?.message ?? '');
  return SANDBOX_LOST_RE.test(message);
}

/**
 * 执行一次沙箱调用；命中「沙箱丢失」类错误时先执行 reload（清标记 + 重新加载音源），
 * 再重试一次。其它错误原样抛出，避免把真正的业务错误（风控 / 无版权）也重试一遍。
 */
export async function recoverSandboxCall<T>(
  invoke: () => Promise<T>,
  reload: () => Promise<void>,
): Promise<T> {
  try {
    return await invoke();
  } catch (error) {
    if (!isSandboxLostError(error)) {
      throw error;
    }
    await reload();
    return invoke();
  }
}
