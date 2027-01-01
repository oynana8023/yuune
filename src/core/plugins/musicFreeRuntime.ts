import { musicFreeInvoke, musicFreeLoad } from '../../native/bridge';
import type { Track } from '../types';
import { APP_VERSION } from '../version';
import {
  parseDurationValue,
  type InstalledPlugin,
  type MusicFreePluginMeta,
  type PluginCapability,
  type PluginManifest,
} from './pluginRuntime';
import { recoverSandboxCall } from './sandboxRecovery';

const ENV_JSON = JSON.stringify({
  appVersion: APP_VERSION,
  os: 'android',
  lang: 'zh-CN',
  language: 'zh-CN',
  userVariables: {},
});

const loadedPluginIds = new Set<string>();

/** 解析播放地址时依次尝试的音质档位，兼容不同 MusicFree 音源的命名习惯。 */
export const MUSICFREE_QUALITIES = [
  'standard',
  'high',
  'low',
  'super',
  '320k',
  '128k',
  'flac',
];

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

function normalizeArtist(value: unknown): string {
  if (Array.isArray(value)) {
    return value
      .map(item =>
        isRecord(item)
          ? pickFirstText(item.name, item.title)
          : toText(item).trim(),
      )
      .filter(Boolean)
      .join(' / ');
  }
  if (isRecord(value)) {
    return pickFirstText(value.name, value.title);
  }
  return toText(value).trim();
}

function normalizeEntityName(value: unknown): string {
  if (isRecord(value)) {
    return pickFirstText(value.name, value.title);
  }
  return toText(value).trim();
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

export function pickMusicFreeSearchType(
  meta: MusicFreePluginMeta | undefined,
): string {
  const supported = meta?.supportedSearchType ?? [];
  if (supported.length === 0 || supported.includes('music')) {
    return 'music';
  }
  return supported[0];
}

/** 兼容插件返回数组、{ data: [] }、{ data: { list: [] } } 等常见结构。 */
export function extractMusicFreeSearchList(result: unknown): unknown[] {
  const collect = (value: unknown, depth: number): unknown[] | null => {
    if (Array.isArray(value)) {
      return value;
    }
    if (!isRecord(value) || depth > 4) {
      return null;
    }
    const keys = [
      'data',
      'list',
      'music',
      'songs',
      'result',
      'results',
      'tracks',
      'items',
      'records',
      'rows',
      'playlist',
      'audios',
    ];
    for (const key of keys) {
      if (value[key] !== undefined) {
        const nested = collect(value[key], depth + 1);
        if (nested && nested.length > 0) {
          return nested;
        }
      }
    }
    for (const nestedValue of Object.values(value)) {
      if (Array.isArray(nestedValue) && nestedValue.length > 0) {
        return nestedValue;
      }
    }
    return null;
  };
  return collect(result, 0) ?? [];
}

/** 将插件返回的 headers 归一化为纯字符串字典（兼容对象与键值对数组）。 */
export function normalizeMusicFreeHeaders(
  value: unknown,
): Record<string, string> | undefined {
  if (!value) {
    return undefined;
  }
  const result: Record<string, string> = {};
  const add = (key: unknown, item: unknown) => {
    if (typeof key !== 'string' || !key.trim()) {
      return;
    }
    if (typeof item === 'string' && item) {
      result[key.trim()] = item;
    } else if (typeof item === 'number' || typeof item === 'boolean') {
      result[key.trim()] = String(item);
    } else if (Array.isArray(item)) {
      const joined = item
        .filter(part => typeof part === 'string' || typeof part === 'number')
        .map(part => String(part))
        .join(', ');
      if (joined) {
        result[key.trim()] = joined;
      }
    }
  };
  if (Array.isArray(value)) {
    for (const pair of value) {
      if (Array.isArray(pair) && pair.length >= 2) {
        add(pair[0], pair[1]);
      }
    }
  } else if (isRecord(value)) {
    for (const [key, item] of Object.entries(value)) {
      add(key, item);
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

/** 兼容 getMediaSource 返回字符串、{ url, cover, headers } 或 { data: { url } }。 */
export function extractMusicFreeSource(result: unknown): {
  url: string;
  cover: string;
  headers?: Record<string, string>;
} {
  if (typeof result === 'string') {
    return { url: result.trim(), cover: '' };
  }
  if (!isRecord(result)) {
    return { url: '', cover: '' };
  }
  const url = pickFirstText(
    result.url,
    result.playUrl,
    result.src,
    result.audioUrl,
  );
  const cover = normalizeCover(
    result.cover ?? result.artwork ?? result.pic ?? result.img,
  );
  let headers = normalizeMusicFreeHeaders(result.headers ?? result.header);
  if (!url && isRecord(result.data)) {
    const nested = extractMusicFreeSource(result.data);
    return {
      url: nested.url,
      cover: cover || nested.cover,
      ...(nested.headers ?? headers
        ? { headers: nested.headers ?? headers }
        : {}),
    };
  }
  return { url, cover, ...(headers ? { headers } : {}) };
}

function hashSource(source: string): string {
  let hash = 2166136261;
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function looksLikeMusicFreeSource(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) {
    return false;
  }
  if (trimmed.startsWith('{')) {
    try {
      JSON.parse(trimmed);
      return false;
    } catch {
      // 可能是对象字面量形式的 JS，继续按脚本判断
    }
  }
  return /module\s*\.\s*exports|exports\s*\.|__musicfree|getMediaSource|getLyric|getAlbumInfo|platform\s*[:=]/i.test(
    trimmed,
  );
}

export function musicFreePluginIdForSource(source: string): string {
  return `mf-${hashSource(source.trim())}`;
}

function normalizeMeta(input: unknown): MusicFreePluginMeta {
  if (!isRecord(input)) {
    throw new Error('MusicFree 插件没有返回有效的元信息');
  }
  const platform = pickFirstText(input.platform, input.name, input.title);
  if (!platform) {
    throw new Error('不是有效的 MusicFree 插件：缺少 platform');
  }
  const methods = Array.isArray(input.methods)
    ? input.methods.filter((item): item is string => typeof item === 'string')
    : [];
  if (methods.length === 0) {
    throw new Error('MusicFree 插件没有实现任何可调用的方法');
  }
  const version = toText(input.version).trim() || '0.0.1';
  const primaryKey = Array.isArray(input.primaryKey)
    ? input.primaryKey.filter(
        (item): item is string => typeof item === 'string',
      )
    : [];
  const supportedSearchType = Array.isArray(input.supportedSearchType)
    ? input.supportedSearchType.filter(
        (item): item is string => typeof item === 'string',
      )
    : [];
  return {
    platform,
    version,
    author: toText(input.author).trim() || undefined,
    description: toText(input.description).trim() || undefined,
    srcUrl: toText(input.srcUrl).trim() || undefined,
    primaryKey,
    supportedSearchType,
    methods,
  };
}

export function buildMusicFreeManifest(
  meta: MusicFreePluginMeta,
  source: string,
): PluginManifest {
  const methods = new Set(meta.methods);
  const capabilities: PluginCapability[] = [];
  if (methods.has('search')) {
    capabilities.push('search');
  }
  if (methods.has('getMediaSource')) {
    capabilities.push('resolve');
  }
  if (methods.has('getLyric')) {
    capabilities.push('lyrics');
  }
  if (capabilities.length === 0) {
    throw new Error('该 MusicFree 插件未实现搜索、播放解析或歌词能力');
  }
  const searchTypes = meta.supportedSearchType?.length
    ? ` · 搜索类型 ${meta.supportedSearchType.join(' / ')}`
    : '';
  return {
    id: musicFreePluginIdForSource(source),
    name: meta.platform,
    version: meta.version,
    author: meta.author,
    description:
      meta.description ||
      `MusicFree 兼容音源，运行于隔离沙箱，仅开放网络请求能力${searchTypes}`,
    capabilities,
  };
}

export async function loadMusicFreePlugin(source: string): Promise<{
  manifest: PluginManifest;
  meta: MusicFreePluginMeta;
}> {
  const trimmed = source.trim();
  if (!trimmed) {
    throw new Error('插件内容为空');
  }
  const pluginId = musicFreePluginIdForSource(trimmed);
  const raw = await musicFreeLoad(pluginId, trimmed, ENV_JSON);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('MusicFree 插件元信息格式不正确');
  }
  const meta = normalizeMeta(parsed);
  const manifest = buildMusicFreeManifest(meta, trimmed);
  loadedPluginIds.add(pluginId);
  return { manifest, meta };
}

async function ensureLoaded(
  plugin: InstalledPlugin,
): Promise<MusicFreePluginMeta> {
  const source = plugin.musicFreeSource;
  const meta = plugin.musicFreeMeta;
  if (!source || !meta) {
    throw new Error('MusicFree 插件数据不完整，请重新安装');
  }
  if (!loadedPluginIds.has(plugin.manifest.id)) {
    const raw = await musicFreeLoad(plugin.manifest.id, source, ENV_JSON);
    try {
      normalizeMeta(JSON.parse(raw));
    } catch {
      throw new Error('MusicFree 插件重新加载失败，请重新安装');
    }
    loadedPluginIds.add(plugin.manifest.id);
  }
  return meta;
}

async function invokeMusicFree(
  plugin: InstalledPlugin,
  method: string,
  args: unknown[],
): Promise<unknown> {
  await ensureLoaded(plugin);
  return recoverSandboxCall(
    async () => {
      const raw = await musicFreeInvoke(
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
    },
    async () => {
      // 沙箱重建后旧 WebView 里的插件定义已丢失，清标记重新加载
      loadedPluginIds.delete(plugin.manifest.id);
      await ensureLoaded(plugin);
    },
  );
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

export function mapMusicFreeTrack(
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
  const artist =
    normalizeArtist(item.artist ?? item.singer ?? item.artists) || '未知歌手';
  const album = normalizeEntityName(item.album ?? item.albumName);
  const artwork =
    normalizeCover(
      item.artwork ??
        item.cover ??
        item.pic ??
        item.img ??
        item.picUrl ??
        item.coverUrl,
    ) || undefined;
  const directUrl = pickFirstText(
    item.url,
    item.playUrl,
    item.src,
    item.audioUrl,
  );
  const duration = parseDurationValue(item.duration ?? item.interval);
  const headers = normalizeMusicFreeHeaders(item.headers ?? item.header);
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
    artworkUri: artwork,
    pluginId: manifest.id,
    raw: flattenRaw(item),
    pluginRaw,
  };
}

export async function searchMusicFreePlugin(
  plugin: InstalledPlugin,
  keyword: string,
  page = 1,
): Promise<Track[]> {
  const safePage = Math.max(1, Math.round(page));
  const result = await invokeMusicFree(plugin, 'search', [
    keyword,
    safePage,
    pickMusicFreeSearchType(plugin.musicFreeMeta),
  ]);
  const list = extractMusicFreeSearchList(result);
  const tracks: Track[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const track = mapMusicFreeTrack(plugin.manifest, item);
    if (track && !seen.has(track.id)) {
      seen.add(track.id);
      tracks.push(track);
    }
  }
  return tracks;
}

export function musicFreeItemFromTrack(track: Track): Record<string, unknown> {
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
  const item: Record<string, unknown> = {
    ...(track.raw ?? {}),
  };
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
  if (track.uri) {
    item.url = track.uri;
  }
  return item;
}

export async function resolveMusicFreeTrack(
  plugin: InstalledPlugin,
  track: Track,
): Promise<Track> {
  if (!plugin.musicFreeMeta?.methods.includes('getMediaSource')) {
    throw new Error('该 MusicFree 插件不支持解析播放地址');
  }
  const item = musicFreeItemFromTrack(track);
  let url = '';
  let cover = '';
  let headers: Record<string, string> | undefined;
  for (const quality of MUSICFREE_QUALITIES) {
    try {
      const result = await invokeMusicFree(plugin, 'getMediaSource', [
        item,
        quality,
      ]);
      const extracted = extractMusicFreeSource(result);
      if (/^https?:\/\//i.test(extracted.url)) {
        url = extracted.url;
        cover = extracted.cover;
        headers = extracted.headers ?? headers;
        break;
      }
    } catch {
      // 部分音源不支持当前音质档位，继续尝试下一档
    }
  }
  if (!/^https?:\/\//i.test(url)) {
    throw new Error('未解析到可播放地址');
  }
  return {
    ...track,
    uri: url,
    headers: headers ?? track.headers,
    artworkUri: cover || track.artworkUri,
  };
}

export function extractMusicFreeLyric(result: unknown): string {
  if (typeof result === 'string') {
    return result;
  }
  if (isRecord(result)) {
    const keys = ['rawLrc', 'lrc', 'lyric', 'lyrics', 'text'];
    for (const key of keys) {
      const value = result[key];
      if (typeof value === 'string' && value.trim()) {
        return value;
      }
      if (isRecord(value)) {
        const nested = extractMusicFreeLyric(value);
        if (nested.trim()) {
          return nested;
        }
      }
    }
    if (isRecord(result.data)) {
      return extractMusicFreeLyric(result.data);
    }
  }
  return '';
}

export async function fetchMusicFreeLyrics(
  plugin: InstalledPlugin,
  track: Track,
): Promise<string> {
  if (!plugin.musicFreeMeta?.methods.includes('getLyric')) {
    return '';
  }
  const result = await invokeMusicFree(plugin, 'getLyric', [
    musicFreeItemFromTrack(track),
  ]);
  return extractMusicFreeLyric(result);
}
