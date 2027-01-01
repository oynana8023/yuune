/**
 * 原平台兜底播放：导入歌单里的曲目在应用内所有音源都找不到时，
 * 点击该曲目直接唤起导入来源的官方 App 播放原曲。
 *
 * 分级唤起链（原生层依次尝试，第一个能响应的即生效）：
 *   1. 平台直达播放 scheme（QQ 音乐 / 网易云音乐有公开的指定歌曲播放指令）
 *   2. 定向到官方 App 包名的原曲网页（App Links / intent-filter 接管，酷狗 / 酷我走这条）
 *   3. 通用 ACTION_VIEW 打开原曲网页（由系统选择器交给官方 App 或浏览器）
 *   4. 未安装官方 App 时打开网页版并提示去安装
 *
 * 注意：这里只做系统级跳转，不破解、不代理第三方平台的会员或版权限制；
 * 能不能完整播放由对应官方 App 与用户账号决定。
 */
import type { OriginPlatform, Track } from '../types';

export type { OriginPlatform } from '../types';

export interface OriginMeta {
  label: string;
  packageName: string;
  /** 应用商店详情页，未安装官方 App 时供用户安装 */
  marketUri: string;
}

export const ORIGIN_PLATFORMS: Record<OriginPlatform, OriginMeta> = {
  kugou: {
    label: '酷狗音乐',
    packageName: 'com.kugou.android',
    marketUri: 'https://sj.qq.com/appdetail/com.kugou.android',
  },
  qq: {
    label: 'QQ音乐',
    packageName: 'com.tencent.qqmusic',
    marketUri: 'https://sj.qq.com/appdetail/com.tencent.qqmusic',
  },
  netease: {
    label: '网易云音乐',
    packageName: 'com.netease.cloudmusic',
    marketUri: 'https://sj.qq.com/appdetail/com.netease.cloudmusic',
  },
  kuwo: {
    label: '酷我音乐',
    packageName: 'cn.kuwo.player',
    marketUri: 'https://sj.qq.com/appdetail/cn.kuwo.player',
  },
};

export interface OriginLaunch {
  platform: OriginPlatform;
  label: string;
  packageName: string;
  /** 直达播放的 URI scheme；没有公开可靠格式时留空 */
  deepLink?: string;
  /** 平台原曲网页地址（定向 App 与浏览器兜底共用） */
  webUrl: string;
  marketUri: string;
}

function buildLaunch(
  platform: OriginPlatform,
  id: string,
): OriginLaunch | null {
  const cleanId = String(id ?? '').trim();
  if (!cleanId) {
    return null;
  }
  const meta = ORIGIN_PLATFORMS[platform];
  if (platform === 'kugou') {
    return {
      platform,
      ...meta,
      webUrl: `https://www.kugou.com/song/#hash=${encodeURIComponent(cleanId)}`,
    };
  }
  if (platform === 'qq') {
    const payload = encodeURIComponent(
      JSON.stringify({ song: [{ songmid: cleanId }], action: 'play' }),
    );
    return {
      platform,
      ...meta,
      deepLink: `qqmusic://qq.com/media/playSonglist?p=${payload}`,
      webUrl: `https://y.qq.com/n/ryqq/songDetail/${encodeURIComponent(cleanId)}`,
    };
  }
  if (platform === 'netease') {
    return {
      platform,
      ...meta,
      deepLink: `orpheus://song/${encodeURIComponent(cleanId)}/?autoplay=1`,
      webUrl: `https://music.163.com/#/song?id=${encodeURIComponent(cleanId)}`,
    };
  }
  const rid = cleanId.replace(/^MUSIC_/i, '');
  return {
    platform,
    ...meta,
    webUrl: `https://www.kuwo.cn/play_detail/${encodeURIComponent(rid)}`,
  };
}

/**
 * 从历史数据里只存了 originalUri 的曲目反推平台与曲目 id，
 * 保证旧版导入的歌单升级后同样能一键回原平台播放。
 */
export function inferOriginFromUrl(
  url: string,
): { platform: OriginPlatform; id: string } | null {
  if (!url) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  if (host.endsWith('kugou.com')) {
    const id = parsed.searchParams.get('hash') ?? parsed.hash.match(/hash=([A-Za-z0-9]+)/)?.[1] ?? '';
    return id ? { platform: 'kugou', id } : null;
  }
  if (host === 'qq.com' || host.endsWith('.qq.com')) {
    const fromPath = parsed.pathname.match(/songDetail\/([A-Za-z0-9]+)/)?.[1] ?? '';
    const id = parsed.searchParams.get('songmid') ?? fromPath;
    return id ? { platform: 'qq', id } : null;
  }
  if (host === 'music.163.com' || host.endsWith('.music.163.com')) {
    const hashQuery = parsed.hash.includes('?')
      ? new URLSearchParams(parsed.hash.slice(parsed.hash.indexOf('?') + 1))
      : null;
    const id = parsed.searchParams.get('id') ?? hashQuery?.get('id') ?? '';
    return id ? { platform: 'netease', id } : null;
  }
  if (host === 'kuwo.cn' || host.endsWith('.kuwo.cn')) {
    const fromPath = parsed.pathname.match(/\/(?:play_detail|yinyue)\/(\d+)/)?.[1] ?? '';
    const id = parsed.searchParams.get('rid') ?? parsed.searchParams.get('mid') ?? fromPath;
    return id ? { platform: 'kuwo', id } : null;
  }
  return null;
}

/** 根据曲目来源信息生成一套原平台唤起参数；没有来源信息时返回 null。 */
export function buildOriginLaunch(track: Track): OriginLaunch | null {
  const platform = track.originPlatform;
  const id = track.originId;
  if (platform && ORIGIN_PLATFORMS[platform] && id) {
    return buildLaunch(platform, id);
  }
  // 旧版导入的歌单只有 originalUri，没有 originPlatform/originId；
  // 只在待匹配曲目上反推，避免把插件「解析前 uri」误当成原平台页面。
  if (track.source === 'pending') {
    const inferred = inferOriginFromUrl(track.originalUri ?? '');
    if (inferred) {
      return buildLaunch(inferred.platform, inferred.id);
    }
  }
  return null;
}

/** 曲目菜单里「用 XX 音乐播放」的按钮文案 */
export function originPlayLabel(track: Track): string | null {
  const launch = buildOriginLaunch(track);
  return launch ? `用${launch.label}播放` : null;
}
