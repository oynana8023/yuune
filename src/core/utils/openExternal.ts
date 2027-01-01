import { Linking } from 'react-native';

/**
 * 打开外部链接（浏览器 / 应用市场等）。
 * 系统里没有可处理该链接的组件时 `Linking.openURL` 会 reject，
 * 这里统一吞掉异常并返回是否成功，调用方据此决定是否提示用户。
 */
export async function openExternalUrl(url: string): Promise<boolean> {
  const target = (url ?? '').trim();
  if (!target) {
    return false;
  }
  try {
    await Linking.openURL(target);
    return true;
  } catch {
    return false;
  }
}
