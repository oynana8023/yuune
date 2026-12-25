import { appendAppLog } from '../../native/bridge';
import type { Track } from '../types';

/**
 * 运行日志（播放失败 / 音源解析 / 网络请求）。
 *
 * 所有日志写入原生滚动文件，在「我的 → 运行日志」里可查看、一键复制。
 * 日志调用永远不抛错、不阻塞主流程，失败时静默忽略。
 */

export type LogLevel = 'I' | 'W' | 'E';

export function appLog(level: LogLevel, tag: string, message: string): void {
  try {
    void appendAppLog(level, tag, message).catch(() => {});
  } catch {
    // 日志失败不影响业务
  }
}

function errorText(error: unknown): string {
  if (error instanceof Error) {
    const stack = (error.stack || '')
      .split('\n')
      .slice(0, 4)
      .map(line => line.trim())
      .join(' <- ');
    return `${error.message || error.name}${stack ? ` | ${stack}` : ''}`;
  }
  if (typeof error === 'string') {
    return error;
  }
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

export function logInfo(tag: string, message: string): void {
  appLog('I', tag, message);
}

export function logWarn(tag: string, message: string): void {
  appLog('W', tag, message);
}

export function logError(tag: string, message: string, error?: unknown): void {
  const detail = error === undefined ? '' : ` :: ${errorText(error)}`;
  appLog('E', tag, `${message}${detail}`);
}

/** URL 只记录协议/主机/路径与查询串长度，避免把签名、令牌等敏感参数写进日志。 */
export function summarizeUrl(raw: string | undefined | null): string {
  if (!raw) {
    return '-';
  }
  const text = String(raw);
  const match = /^(https?):\/\/([^/?#]+)([^?#]*)/i.exec(text);
  if (!match) {
    return text.length > 120 ? `${text.slice(0, 120)}…` : text;
  }
  const queryIndex = text.indexOf('?');
  const queryLen = queryIndex >= 0 ? text.length - queryIndex - 1 : 0;
  const path = match[3] || '';
  const shortPath = path.length > 100 ? `${path.slice(0, 100)}…` : path;
  return `${match[1]}://${match[2]}${shortPath}${
    queryLen > 0 ? `?<${queryLen}chars>` : ''
  }`;
}

/** 统一描述一首歌，日志里能直接锁定"是哪首歌、来自哪个音源"。 */
export function describeTrack(track: Track | null | undefined): string {
  if (!track) {
    return '无曲目';
  }
  const parts = [
    `id=${track.id}`,
    `title=${track.title}`,
    `artist=${track.artist}`,
    `source=${track.source}`,
  ];
  if (track.pluginId) {
    parts.push(`plugin=${track.pluginId}`);
  }
  if (track.uri) {
    parts.push(`uri=${summarizeUrl(track.uri)}`);
  }
  if (track.resolved !== undefined) {
    parts.push(`resolved=${track.resolved}`);
  }
  if (track.headers && Object.keys(track.headers).length > 0) {
    parts.push(`headers=${Object.keys(track.headers).join(',')}`);
  }
  if (track.pluginRaw) {
    parts.push(`pluginRaw=${track.pluginRaw.length}B`);
  }
  return parts.join(' ');
}

/** 从音源返回的条目里提取关键标识（bvid / cid 等），方便排查解析失败。 */
export function describeItem(item: Record<string, unknown>): string {
  const keys = ['id', 'bvid', 'aid', 'cid', '_cid', 'songmid', 'hash'];
  const picked: string[] = [];
  for (const key of keys) {
    const value = item[key];
    if (value !== undefined && value !== null && value !== '') {
      picked.push(`${key}=${String(value).slice(0, 60)}`);
    }
  }
  return picked.join(' ');
}
