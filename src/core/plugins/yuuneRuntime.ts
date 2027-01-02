import { yuuneInvoke, yuuneLoad } from '../../native/bridge';
import type { Track } from '../types';
import {
  describeItem,
  describeTrack,
  logError,
  logInfo,
  logWarn,
  summarizeUrl,
} from '../diagnostics/logger';
import { parseDurationValue } from './pluginRuntime';
import { sourceKindOf } from '../matching';
import { recoverSandboxCall } from './sandboxRecovery';
import { normalizeMusicFreeHeaders } from './musicFreeRuntime';
import { APP_VERSION } from '../version';
import type {
  InstalledPlugin,
  PluginCapability,
  PluginManifest,
} from './pluginRuntime';

/** 予音原生音源协议 YSP v1 · 环境信息 */
const YSP_ENV = JSON.stringify({
  appVersion: APP_VERSION,
  os: 'android',
  lang: 'zh-CN',
  language: 'zh-CN',
});

/** 音源侧风控/限流类错误：出现后应立即中止换档位重试。 */
const YSP_RISK_ERROR_RE =
  /风控|冷却|\(41[0-9]\)|\(429\)|CIRCUIT|Rate.?Limit|暂时繁忙|稍后再试|请求被拦截|触发限流/i;

/**
 * 确定性业务失败：会员 / 版权 / 下架等，换音质档位重试也不会改变结果。
 * 命中时立即停止档位循环并把原始报错透传给用户，而不是吞成「未解析到可播放地址」；
 * 同时避免对同一首 VIP 歌连续发多次预检请求放大风控。
 */
export const YSP_FATAL_ERROR_RE =
  /会员|版权|下架|不存在|已失效|缺少有效|未声明|不支持解析|无法识别/i;

/** 解析播放地址时依次尝试的音质档位 */
const YSP_QUALITIES = [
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
  for (const key of ['search', 'resolve', 'lyrics', 'collection'] as const) {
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
  let raw: string;
  try {
    raw = await yuuneLoad(pluginId, trimmed, YSP_ENV);
  } catch (error) {
    logError('YSP/load', `加载音源失败 pluginId=${pluginId} bytes=${trimmed.length}`, error);
    throw error;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    logError('YSP/load', `音源元信息不是合法 JSON pluginId=${pluginId} raw=${raw.slice(0, 120)}`);
    throw new Error('予音音源元信息格式不正确');
  }
  const manifest = normalizeManifest(parsed);
  loadedPluginIds.add(manifest.id);
  logInfo(
    'YSP/load',
    `已加载 ${manifest.id}@${manifest.version} capabilities=${manifest.capabilities.join(',')}`,
  );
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
  let raw: string;
  try {
    raw = await yuuneLoad(plugin.manifest.id, source, YSP_ENV);
  } catch (error) {
    logError('YSP/load', `重新加载 ${plugin.manifest.id} 失败`, error);
    throw error;
  }
  try {
    normalizeManifest(JSON.parse(raw));
  } catch (error) {
    logError('YSP/load', `重新加载 ${plugin.manifest.id} 返回元信息异常 raw=${raw.slice(0, 120)}`, error);
    throw new Error('予音音源重新加载失败，请重新安装');
  }
  loadedPluginIds.add(plugin.manifest.id);
}

async function invokeYuune(
  plugin: InstalledPlugin,
  method: string,
  args: unknown[],
): Promise<unknown> {
  const startedAt = Date.now();
  let raw: string;
  try {
    await ensureLoaded(plugin);
    raw = await recoverSandboxCall(
      () =>
        yuuneInvoke(plugin.manifest.id, method, JSON.stringify(args)),
      async () => {
        // 沙箱被重建 / 进程崩溃后旧音源定义丢失，清标记重新加载后重试
        logWarn(
          'YSP/invoke',
          `${plugin.manifest.id}.${method} 沙箱已重建，重新加载音源后重试`,
        );
        loadedPluginIds.delete(plugin.manifest.id);
        await ensureLoaded(plugin);
      },
    );
  } catch (error) {
    logError(
      'YSP/invoke',
      `调用 ${plugin.manifest.id}.${method} 失败 (${Date.now() - startedAt}ms)`,
      error,
    );
    throw error;
  }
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
    sourceTitle: toText(item.rawTitle).trim() || title.trim(),
    sourceKind: sourceKindOf(manifest.id),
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
    const rawId = track.pluginId
      ? track.id.replace(`plugin:${track.pluginId}:`, '')
      : track.id;
    const hashAt = rawId.indexOf('#');
    if (hashAt > 0) {
      item.id = rawId.slice(0, hashAt);
      if (!item.cid) {
        item.cid = rawId.slice(hashAt + 1);
      }
      if (!item.bvid && /^BV/i.test(rawId)) {
        item.bvid = rawId.slice(0, hashAt);
      }
    } else {
      item.id = rawId;
      if (!item.bvid && /^BV/i.test(rawId)) {
        item.bvid = rawId;
      }
    }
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
  page = 1,
): Promise<Track[]> {
  const startedAt = Date.now();
  const safePage = Math.max(1, Math.round(page));
  let result: unknown;
  try {
    result = await invokeYuune(plugin, 'search', [keyword, safePage, 'music']);
  } catch (error) {
    logError('YSP/search', `搜索失败 keyword=${keyword}`, error);
    throw error;
  }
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
  if (tracks.length === 0) {
    logWarn('YSP/search', `搜索无结果 keyword=${keyword} raw=${String(JSON.stringify(result)).slice(0, 160)}`);
  } else {
    logInfo(
      'YSP/search',
      `搜索 keyword=${keyword} page=${safePage} -> ${tracks.length} 首 (${Date.now() - startedAt}ms)`,
    );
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

/** 搜索结果是否为合集/长视频条目：点击应进入合集二级页，而不是直接播放第一首。 */
export function isCollectionTrack(track: Track): boolean {
  if (track.source !== 'plugin') {
    return false;
  }
  const flag = track.raw?._isCollection ?? track.raw?.isCollection;
  return flag === 'true' || flag === '1';
}

/** 从曲目里取合集视频的 bvid：优先 raw.bvid，其次从 id 解析。 */
export function collectionBvidFromTrack(track: Track): string {
  const fromRaw = toText(track.raw?.bvid).trim();
  if (fromRaw) {
    return fromRaw;
  }
  const rawId = track.pluginId
    ? track.id.replace(`plugin:${track.pluginId}:`, '')
    : track.id;
  const base = rawId.split('#')[0];
  return /^BV[0-9A-Za-z]+$/i.test(base) ? base : '';
}

/**
 * 合集二级页：向音源请求该视频的全部分P，映射成可播放曲目。
 * 分P条目本身不带歌手/封面，继承合集父条目的信息。
 */
export async function fetchYuuneCollection(
  plugin: InstalledPlugin,
  track: Track,
): Promise<Track[]> {
  if (!plugin.manifest.capabilities.includes('collection')) {
    throw new Error('当前音源不支持合集浏览');
  }
  const bvid = collectionBvidFromTrack(track);
  if (!bvid) {
    throw new Error('无法识别合集视频');
  }
  const startedAt = Date.now();
  const result = await invokeYuune(plugin, 'collection', [bvid]);
  const list = Array.isArray(result)
    ? result
    : isRecord(result)
      ? extractList(result)
      : [];
  const tracks: Track[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const mapped = mapYuuneTrack(plugin.manifest, item);
    if (!mapped || seen.has(mapped.id)) {
      continue;
    }
    seen.add(mapped.id);
    tracks.push({
      ...mapped,
      artist: mapped.artist === '未知歌手' ? track.artist : mapped.artist,
      album: track.album || track.title,
      artworkUri: mapped.artworkUri ?? track.artworkUri,
      headers: mapped.headers ?? track.headers,
    });
  }
  logInfo(
    'YSP/collection',
    `合集 bvid=${bvid} -> ${tracks.length} 首 (${Date.now() - startedAt}ms)`,
  );
  return tracks;
}

export async function resolveYuuneTrack(
  plugin: InstalledPlugin,
  track: Track,
): Promise<Track> {
  if (!plugin.manifest.capabilities.includes('resolve')) {
    logError('YSP/resolve', `音源 ${plugin.manifest.id} 未声明 resolve 能力 | ${describeTrack(track)}`);
    throw new Error('该音源不支持解析播放地址');
  }
  const startedAt = Date.now();
  const item = yuuneItemFromTrack(track);
  logInfo(
    'YSP/resolve',
    `开始解析 ${plugin.manifest.id} | ${describeTrack(track)} | item(${describeItem(item)})`,
  );
  let url = '';
  let headers: Record<string, string> | undefined;
  const failures: string[] = [];
  let riskMessage = '';
  let fatalMessage = '';
  for (const quality of YSP_QUALITIES) {
    try {
      const result = await invokeYuune(plugin, 'resolve', [item, quality]);
      if (typeof result === 'string') {
        if (/^https?:\/\//i.test(result.trim())) {
          url = result.trim();
          break;
        }
        failures.push(`${quality}: 返回字符串但非 http 地址(${result.slice(0, 40)})`);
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
        failures.push(`${quality}: 返回结果缺少 url (${JSON.stringify(result).slice(0, 120)})`);
      } else if (result == null) {
        failures.push(`${quality}: 返回空(null)`);
        // 音源明确返回空表示这首歌没有可用地址；继续换档位重试只会重复发请求放大风控
        break;
      } else {
        failures.push(`${quality}: 返回类型异常(${typeof result})`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failures.push(`${quality}: ${message}`);
      // 风控/限流不是「当前音质不支持」，继续换档位重试只会发射更多请求、加深风控，
      // 立刻停止剩余档位的尝试，把真实原因透传给上层。
      if (YSP_RISK_ERROR_RE.test(message)) {
        riskMessage = message;
        break;
      }
      // 会员/版权/下架等确定性失败：换档位结果不变，立即停止并透传真实原因
      if (YSP_FATAL_ERROR_RE.test(message)) {
        fatalMessage = message;
        break;
      }
    }
  }
  if (!url) {
    logError(
      'YSP/resolve',
      `解析失败耗时=${Date.now() - startedAt}ms | ${describeTrack(track)} | item(${describeItem(item)}) | 尝试=${failures.join(' ; ').slice(0, 500)}`,
    );
    const cleanReason = (message: string) =>
      message.replace(/^.*?::\s*/, '').replace(/\s*<-.*$/, '').trim();
    if (riskMessage) {
      throw new Error(cleanReason(riskMessage) || '音源触发风控，请稍后再试');
    }
    if (fatalMessage) {
      throw new Error(cleanReason(fatalMessage));
    }
    // 全部档位报同一个错（排除运行时自身的结构化失败描述）时，
    // 是音源透传的确定性原因，如实透传而不是泛化成「未解析到可播放地址」
    const distinct = Array.from(
      new Set(
        failures.map(failure => failure.replace(/^[a-z0-9]+\s*:\s*/i, '').trim()),
      ),
    );
    if (distinct.length === 1 && !/^(返回|未解析)/.test(distinct[0])) {
      throw new Error(distinct[0]);
    }
    throw new Error('未解析到可播放地址');
  }
  const resolvedHeaders = headers ?? track.headers;
  logInfo(
    'YSP/resolve',
    `解析成功耗时=${Date.now() - startedAt}ms url=${summarizeUrl(url)} headers=${
      resolvedHeaders ? Object.keys(resolvedHeaders).join(',') : 'none'
    } | ${describeTrack(track)}`,
  );
  return {
    ...track,
    uri: url,
    headers: resolvedHeaders,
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
