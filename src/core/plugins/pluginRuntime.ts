import type { Track } from '../types';

export type PluginCapability = 'search' | 'resolve' | 'lyrics' | 'collection';

export interface PluginHttpSpec {
  url: string;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
}

export interface PluginSearchSpec extends PluginHttpSpec {
  listPath: string;
  map: {
    id: string;
    title: string;
    artist?: string;
    album?: string;
    cover?: string;
    duration?: string;
    url?: string;
  };
}

export interface PluginResolveSpec extends PluginHttpSpec {
  map: {
    url: string;
    cover?: string;
  };
}

export interface PluginLyricsSpec extends PluginHttpSpec {
  map: {
    lrc: string;
  };
}

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  author?: string;
  description?: string;
  capabilities: PluginCapability[];
  search?: PluginSearchSpec;
  resolve?: PluginResolveSpec;
  lyrics?: PluginLyricsSpec;
}

export type PluginEngine = 'yuune' | 'declarative' | 'musicfree';

export interface MusicFreePluginMeta {
  platform: string;
  version: string;
  author?: string;
  description?: string;
  srcUrl?: string;
  primaryKey?: string[];
  supportedSearchType?: string[];
  methods: string[];
}

export interface InstalledPlugin {
  manifest: PluginManifest;
  enabled: boolean;
  installedAt: number;
  source?: string;
  engine?: PluginEngine;
  /** 是否为随 App 内置的第一方音源 */
  builtin?: boolean;
  /**
   * 手动兜底音源（如网易云公开音源）：
   * 不参与自动搜索 / 自动匹配 / 自动取词，只在用户手动触发兜底时调用，
   * 避免批量自动请求第三方接口触发风控。
   */
  manualOnly?: boolean;
  yuuneSource?: string;
  musicFreeSource?: string;
  musicFreeMeta?: MusicFreePluginMeta;
}

export interface FetchResponseLike {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

export type FetchLike = (
  input: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  },
) => Promise<FetchResponseLike>;

const defaultFetch: FetchLike = (input, init) => fetch(input, init);
const DEFAULT_REQUEST_TIMEOUT_MS = 15000;

/** 为第三方音源请求加超时，避免网络异常时搜索 / 解析一直挂起。 */
export function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  message = '请求超时，请检查网络',
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(message));
    }, timeoutMs);
    promise.then(
      value => {
        clearTimeout(timer);
        resolve(value);
      },
      error => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export const CAPABILITY_LABELS: Record<PluginCapability, string> = {
  search: '搜索',
  resolve: '解析播放',
  lyrics: '歌词',
  collection: '合集浏览',
};

const CAPABILITIES: PluginCapability[] = ['search', 'resolve', 'lyrics'];

export function interpolate(
  template: string,
  context: Record<string, string>,
): string {
  return template.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_match, key: string) => {
    return context[key] ?? '';
  });
}

export function getByPath(data: unknown, path: string): unknown {
  if (!path || path === '$') {
    return data;
  }
  const segments = path
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(Boolean);
  let current: unknown = data;
  for (const segment of segments) {
    if (current === null || current === undefined) {
      return undefined;
    }
    if (Array.isArray(current)) {
      current = current[Number(segment)];
    } else if (typeof current === 'object') {
      current = (current as Record<string, unknown>)[segment];
    } else {
      return undefined;
    }
  }
  return current;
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

export function parseDurationValue(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value > 10000 ? value : value * 1000;
  }
  const text = toText(value).trim();
  if (!text) {
    return 0;
  }
  const colonMatch = /^(?:(\d{1,3}):)?(\d{1,3}):(\d{1,2})$/.exec(text);
  if (colonMatch) {
    const hours = Number(colonMatch[1] ?? 0);
    const minutes = Number(colonMatch[2]);
    const seconds = Number(colonMatch[3]);
    return (hours * 3600 + minutes * 60 + seconds) * 1000;
  }
  const numeric = Number(text);
  if (Number.isFinite(numeric) && numeric > 0) {
    return numeric > 10000 ? numeric : numeric * 1000;
  }
  return 0;
}

function flattenRaw(item: unknown): Record<string, string> {
  const raw: Record<string, string> = {};
  if (item && typeof item === 'object' && !Array.isArray(item)) {
    for (const [key, value] of Object.entries(
      item as Record<string, unknown>,
    )) {
      if (
        typeof value === 'string' ||
        typeof value === 'number' ||
        typeof value === 'boolean'
      ) {
        raw[key] = String(value);
      }
    }
  }
  return raw;
}

function trackBaseContext(track: Track): Record<string, string> {
  const fallbackId = track.pluginId
    ? track.id.replace(`plugin:${track.pluginId}:`, '')
    : track.id;
  return {
    ...(track.raw ?? {}),
    id: (track.raw && track.raw.id) || fallbackId,
    title: track.title,
    artist: track.artist,
    album: track.album,
    url: track.uri,
    pluginId: track.pluginId ?? '',
  };
}

async function requestJson(
  spec: PluginHttpSpec,
  context: Record<string, string>,
  fetchImpl: FetchLike,
): Promise<unknown> {
  const url = interpolate(spec.url, context);
  const method = spec.method === 'POST' ? 'POST' : 'GET';
  const headers: Record<string, string> = {};
  if (spec.headers) {
    for (const [key, value] of Object.entries(spec.headers)) {
      headers[key] = interpolate(value, context);
    }
  }
  const init: {
    method: string;
    headers: Record<string, string>;
    body?: string;
  } = { method, headers };
  if (method === 'POST' && spec.body) {
    init.body = interpolate(spec.body, context);
    const hasContentType = Object.keys(headers).some(
      key => key.toLowerCase() === 'content-type',
    );
    if (!hasContentType) {
      headers['Content-Type'] = 'application/json';
    }
  }
  const response = await withTimeout(fetchImpl(url, init));
  if (!response.ok) {
    throw new Error(`接口请求失败（${response.status}）`);
  }
  return withTimeout(response.json());
}

export async function searchWithPlugin(
  manifest: PluginManifest,
  keyword: string,
  fetchImpl: FetchLike = defaultFetch,
): Promise<Track[]> {
  const spec = manifest.search;
  if (!manifest.capabilities.includes('search') || !spec) {
    throw new Error('该插件不支持搜索');
  }
  const context: Record<string, string> = {
    keyword,
    encodedKeyword: encodeURIComponent(keyword),
  };
  const data = await requestJson(spec, context, fetchImpl);
  const list = getByPath(data, spec.listPath);
  if (!Array.isArray(list)) {
    return [];
  }
  const tracks: Track[] = [];
  for (const item of list) {
    const id = toText(getByPath(item, spec.map.id));
    const title = toText(getByPath(item, spec.map.title));
    if (!id || !title) {
      continue;
    }
    const raw = flattenRaw(item);
    const directUrl = spec.map.url ? toText(getByPath(item, spec.map.url)) : '';
    tracks.push({
      id: `plugin:${manifest.id}:${id}`,
      source: 'plugin',
      title,
      artist: spec.map.artist
        ? toText(getByPath(item, spec.map.artist)) || '未知歌手'
        : '未知歌手',
      album: spec.map.album ? toText(getByPath(item, spec.map.album)) : '',
      duration: spec.map.duration
        ? parseDurationValue(getByPath(item, spec.map.duration))
        : 0,
      uri: directUrl,
      artworkUri: spec.map.cover
        ? toText(getByPath(item, spec.map.cover)) || undefined
        : undefined,
      pluginId: manifest.id,
      raw,
    });
  }
  return tracks;
}

export async function resolveWithPlugin(
  manifest: PluginManifest,
  track: Track,
  fetchImpl: FetchLike = defaultFetch,
): Promise<Track> {
  if (track.source !== 'plugin') {
    return track;
  }
  const spec = manifest.resolve;
  if (!manifest.capabilities.includes('resolve') || !spec) {
    if (/^https?:\/\//i.test(track.uri) || track.uri.startsWith('content://')) {
      return track;
    }
    throw new Error('该插件不支持解析播放地址');
  }
  const context = trackBaseContext(track);
  const data = await requestJson(spec, context, fetchImpl);
  const url = toText(getByPath(data, spec.map.url));
  if (!url) {
    throw new Error('未解析到可播放地址');
  }
  const cover = spec.map.cover ? toText(getByPath(data, spec.map.cover)) : '';
  return {
    ...track,
    uri: url,
    artworkUri: cover || track.artworkUri,
  };
}

export async function fetchLyricsWithPlugin(
  manifest: PluginManifest,
  track: Track,
  fetchImpl: FetchLike = defaultFetch,
): Promise<string> {
  const spec = manifest.lyrics;
  if (!manifest.capabilities.includes('lyrics') || !spec) {
    return '';
  }
  const context = trackBaseContext(track);
  const data = await requestJson(spec, context, fetchImpl);
  return toText(getByPath(data, spec.map.lrc));
}

const ID_RE = /^[a-z0-9][a-z0-9._-]{1,47}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function validateHttpSpec(
  spec: unknown,
  label: string,
): asserts spec is PluginHttpSpec {
  if (!isRecord(spec) || typeof spec.url !== 'string' || !spec.url.trim()) {
    throw new Error(`${label} 缺少有效的 url`);
  }
  if (
    spec.headers !== undefined &&
    (!isRecord(spec.headers) ||
      Object.values(spec.headers).some(item => typeof item !== 'string'))
  ) {
    throw new Error(`${label} 的 headers 格式不正确`);
  }
  if (
    spec.method !== undefined &&
    String(spec.method) !== 'GET' &&
    String(spec.method) !== 'POST'
  ) {
    throw new Error(`${label} 的 method 仅支持 GET 或 POST`);
  }
}

function validateFieldMap(
  map: unknown,
  label: string,
  required: string[],
): void {
  if (!isRecord(map)) {
    throw new Error(`${label} 缺少 map 字段映射`);
  }
  for (const key of required) {
    if (typeof map[key] !== 'string' || !(map[key] as string).trim()) {
      throw new Error(`${label} 的 map 缺少 ${key}`);
    }
  }
}

export function validateManifest(input: unknown): PluginManifest {
  if (!isRecord(input)) {
    throw new Error('插件清单必须是一个对象');
  }
  const id = input.id;
  const name = input.name;
  const version = input.version;
  if (typeof id !== 'string' || !ID_RE.test(id)) {
    throw new Error('插件 id 需为 2-48 位字母、数字或 . _ -');
  }
  if (typeof name !== 'string' || !name.trim()) {
    throw new Error('插件缺少名称');
  }
  if (typeof version !== 'string' || !version.trim()) {
    throw new Error('插件缺少版本号');
  }
  if (!Array.isArray(input.capabilities) || input.capabilities.length === 0) {
    throw new Error('插件需要至少声明一项能力');
  }
  const capabilities: PluginCapability[] = [];
  for (const item of input.capabilities) {
    if (
      typeof item !== 'string' ||
      !CAPABILITIES.includes(item as PluginCapability)
    ) {
      throw new Error(`不支持的能力：${String(item)}`);
    }
    if (!capabilities.includes(item as PluginCapability)) {
      capabilities.push(item as PluginCapability);
    }
  }

  const manifest: PluginManifest = {
    id,
    name: name.trim(),
    version: version.trim(),
    capabilities,
    author: typeof input.author === 'string' ? input.author.trim() : undefined,
    description:
      typeof input.description === 'string'
        ? input.description.trim()
        : undefined,
  };

  if (capabilities.includes('search')) {
    validateHttpSpec(input.search, '搜索能力');
    const search = input.search as unknown as Record<string, unknown>;
    if (typeof search.listPath !== 'string') {
      throw new Error('搜索能力缺少 listPath');
    }
    validateFieldMap(search.map, '搜索能力', ['id', 'title']);
    manifest.search = search as unknown as PluginSearchSpec;
  }

  if (capabilities.includes('resolve')) {
    validateHttpSpec(input.resolve, '解析能力');
    const resolve = input.resolve as unknown as Record<string, unknown>;
    validateFieldMap(resolve.map, '解析能力', ['url']);
    manifest.resolve = resolve as unknown as PluginResolveSpec;
  }

  if (capabilities.includes('lyrics')) {
    validateHttpSpec(input.lyrics, '歌词能力');
    const lyrics = input.lyrics as unknown as Record<string, unknown>;
    validateFieldMap(lyrics.map, '歌词能力', ['lrc']);
    manifest.lyrics = lyrics as unknown as PluginLyricsSpec;
  }

  return manifest;
}

export function parsePluginManifestText(text: string): PluginManifest {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('插件内容不是合法的 JSON');
  }
  return validateManifest(parsed);
}

export function pluginSupports(
  manifest: PluginManifest,
  capability: PluginCapability,
): boolean {
  return manifest.capabilities.includes(capability);
}
