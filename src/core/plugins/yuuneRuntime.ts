import { yuuneInvoke, yuuneLoad } from '../../native/bridge';
import type { Track } from '../types';
import { parseDurationValue } from './pluginRuntime';
import { normalizeMusicFreeHeaders } from './musicFreeRuntime';
import type {
  InstalledPlugin,
  PluginCapability,
  PluginManifest,
} from './pluginRuntime';

/** 予音原生音源协议 YSP v1 · 环境信息 */
const YSP_ENV = JSON.stringify({
  appVersion: '0.40.0',
  os: 'android',
  lang: 'zh-CN',
  language: 'zh-CN',
});

/** 解析播放地址时依次尝试的音质档位 */
export const YSP_QUALITIES = [
  'standard',
  'high',
  'low',
  'super',
  '320k',
  '128k',
  'flac',
];

const loadedPluginIds = new Set<string>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function toText(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return '';
}

function pickFirstText(...values: unknown[]): string {
  for (const value of values) {
    const text = toText(value).trim();
    if (text) {
      return text;
    }
  }
  return '';
}

function normalizeCover(value: unknown): string {
  const raw = isRecord(value)
    ? pickFirstText(value.url, value.src)
    : toText(value).trim();
  if (!raw) {
    return '';
  }
  return raw.startsWith('//') ? `https:${raw}` : raw;
}

function flattenRaw(item: Record<string, unknown>): Record<string, string> {
  const raw: Record<string, string> = {};
  for (const [key, value] of Object.entries(item)) {
    if (
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      raw[key] = String(value);
    } else if (value && typeof value === 'object') {
      try {
        const serialized = JSON.stringify(value);
        if (serialized && serialized.length <= 4000) {
          raw[key] = serialized;
        }
      } catch {
        // 循环引用等异常结构直接跳过
      }
    }
  }
  return raw;
}

/** 识别 YSP v1 音源源码 */
export function looksLikeYuuneSource(text: string): boolean {
  return /yuune\s*\.\s*defineSource|YSP\/1/i.test(text);
}

function normalizeManifest(input: unknown): PluginManifest {
  if (!isRecord(input)) {
    throw new Error('予音音源没有返回有效的元信息');
  }
  const id = toText(input.id).trim();
  const name = toText(input.name).trim();
  const version = toText(input.version).trim() || '1.0.0';
  if (!id || !name) {
    throw new Error('不是有效的予音音源：缺少 id 或 name');
  }
  const capabilities: PluginCapability[] = [];
  for (const key of ['search', 'resolve', 'lyrics'] as const) {
    if (Array.isArray(input.capabilities) && input.capabilities.includes(key)) {
      capabilities.push(key);
    }
  }
  if (capabilities.length === 0) {
    throw new Error('予音音源未实现任何能力');
  }
  return {
    id,
    name,
    version,
    author: toText(input.author).trim() || undefined,
    description: toText(input.description).trim() || undefined,
    capabilities,
  };
}

export async function loadYuuneSource(source: string): Promise<{
  manifest: PluginManifest;
}> {
  const trimmed = source.trim();
  if (!trimmed) {
    throw new Error('音源内容为空');
  }
  const probe = /yuune\.defineSource\(\s*\{\s*id\s*:\s*['"]([^'"]+)['"]/.exec(
    trimmed,
  );
  const pluginId = probe ? probe[1] : `yuune-${trimmed.length}`;
  const raw = await yuuneLoad(pluginId, trimmed, YSP_ENV);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('予音音源元信息格式不正确');
  }
  const manifest = normalizeManifest(parsed);
  loadedPluginIds.add(manifest.id);
  return { manifest };
}

async function ensureLoaded(plugin: InstalledPlugin): Promise<void> {
  if (loadedPluginIds.has(plugin.manifest.id)) {
    return;
  }
  const source = plugin.yuuneSource;
  if (!source) {
    throw new Error('予音音源数据不完整，请重新安装');
  }
  const raw = await yuuneLoad(plugin.manifest.id, source, YSP_ENV);
  try {
    normalizeManifest(JSON.parse(raw));
  } catch {
    throw new Error('予音音源重新加载失败，请重新安装');
  }
  loadedPluginIds.add(plugin.manifest.id);
}

async function invokeYuune(
  plugin: InstalledPlugin,
  method: string,
  args: unknown[],
): Promise<unknown> {
  await ensureLoaded(plugin);
  const raw = await yuuneInvoke(
    plugin.manifest.id,
    method,
    JSON.stringify(args),
  );
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

export function mapYuuneTrack(
  manifest: PluginManifest,
  item: unknown,
): Track | null {
  if (!isRecord(item)) {
    return null;
  }
  const title = toText(item.title) || toText(item.name);
  if (!title.trim()) {
    return null;
  }
  const rawId =
    toText(item.id) || toText(item.songId) || toText(item.musicId) || title;
  const artist = toText(item.artist) || '未知歌手';
  const album = toText(item.album);
  const artwork = normalizeCover(
    item.artwork ?? item.cover ?? item.pic ?? item.img,
  );
  const directUrl = pickFirstText(item.url, item.playUrl, item.src);
  const duration = parseDurationValue(item.duration);
  const headers = normalizeMusicFreeHeaders(item.headers);
  let pluginRaw: string | undefined;
  try {
    pluginRaw = JSON.stringify(item);
  } catch {
    pluginRaw = undefined;
  }
  return {
    id: `plugin:${manifest.id}:${rawId}`,
    source: 'plugin',
    title: title.trim(),
    artist: artist.trim() || '未知歌手',
    album: album.trim(),
    duration,
    uri: /^https?:\/\//i.test(directUrl) ? directUrl : '',
    headers,
    artworkUri: artwork || undefined,
    pluginId: manifest.id,
    raw: flattenRaw(item),
    pluginRaw,
  };
}

export function yuuneItemFromTrack(track: Track): Record<string, unknown> {
  if (track.pluginRaw) {
    try {
      const parsed = JSON.parse(track.pluginRaw) as unknown;
      if (isRecord(parsed)) {
        return parsed;
      }
    } catch {
      // 回退到基础字段
    }
  }
  const item: Record<string, unknown> = { ...(track.raw ?? {}) };
  if (!item.id) {
    item.id = track.pluginId
      ? track.id.replace(`plugin:${track.pluginId}:`, '')
      : track.id;
  }
  item.title = track.title;
  item.artist = track.artist;
  item.album = track.album;
  if (track.artworkUri) {
    item.artwork = track.artworkUri;
  }
  if (track.duration) {
    item.duration = track.duration;
  }
  return item;
}

export async function searchYuunePlugin(
  plugin: InstalledPlugin,
  keyword: string,
): Promise<Track[]> {
  const result = await invokeYuune(plugin, 'search', [keyword, 1, 'music']);
  const list = Array.isArray(result)
    ? result
    : isRecord(result)
      ? extractList(result)
      : [];
  const tracks: Track[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const track = mapYuuneTrack(plugin.manifest, item);
    if (track && !seen.has(track.id)) {
      seen.add(track.id);
      tracks.push(track);
    }
  }
  return tracks;
}

function extractList(value: Record<string, unknown>): unknown[] {
  for (const key of ['data', 'list', 'tracks', 'results', 'items']) {
    const nested = value[key];
    if (Array.isArray(nested)) {
      return nested;
    }
  }
  return [];
}

export async function resolveYuuneTrack(
  plugin: InstalledPlugin,
  track: Track,
): Promise<Track> {
  if (!plugin.manifest.capabilities.includes('resolve')) {
    throw new Error('该音源不支持解析播放地址');
  }
  const item = yuuneItemFromTrack(track);
  let url = '';
  let headers: Record<string, string> | undefined;
  for (const quality of YSP_QUALITIES) {
    try {
      const result = await invokeYuune(plugin, 'resolve', [item, quality]);
      if (typeof result === 'string') {
        if (/^https?:\/\//i.test(result.trim())) {
          url = result.trim();
          break;
        }
      } else if (isRecord(result)) {
        const candidate = pickFirstText(
          result.url,
          result.playUrl,
          result.src,
          result.audioUrl,
        );
        if (/^https?:\/\//i.test(candidate)) {
          url = candidate;
          headers = normalizeMusicFreeHeaders(result.headers);
          break;
        }
      }
    } catch {
      // 部分音源不支持当前音质档位，继续尝试下一档
    }
  }
  if (!url) {
    throw new Error('未解析到可播放地址');
  }
  return {
    ...track,
    uri: url,
    headers: headers ?? track.headers,
  };
}

export async function fetchYuuneLyrics(
  plugin: InstalledPlugin,
  track: Track,
): Promise<string> {
  if (!plugin.manifest.capabilities.includes('lyrics')) {
    return '';
  }
  const result = await invokeYuune(plugin, 'lyrics', [yuuneItemFromTrack(track)]);
  if (typeof result === 'string') {
    return result;
  }
  if (isRecord(result)) {
    return pickFirstText(result.lyric, result.rawLrc, result.lrc, result.lyrics);
  }
  return '';
}
