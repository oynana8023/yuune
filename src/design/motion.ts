function isTestEnvironment(): boolean {
  const runtime = globalThis as unknown as {
    process?: { env?: { NODE_ENV?: string } };
  };
  return runtime.process?.env?.NODE_ENV === 'test';
}

/** 是否允许播放循环装饰动画：尊重减弱动效，测试环境保持静止。 */
export function motionEnabled(reducedMotion: boolean): boolean {
  return !reducedMotion && !isTestEnvironment();
}
