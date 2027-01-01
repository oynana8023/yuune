import type { Track } from '../types';
import { candidateExtra, scoreCandidate } from '../import/linkImport';
import { isDurationCompatible, isNoiseCandidate } from './relevanceFilter';

export interface LocalSearchProvider {
  searchLocal(keyword: string): Track[];
}

export interface PluginSearchProvider {
  pluginId: string;
  pluginName: string;
  search(keyword: string, page?: number): Promise<Track[]>;
}

export interface PluginSearchGroup {
  pluginId: string;
  pluginName: string;
  tracks: Track[];
  error?: string;
}

export interface UnifiedSearchResult {
  local: Track[];
  pluginGroups: PluginSearchGroup[];
}

/** 聚合本地曲库与所有已启用插件（具备搜索能力）的结果。 */
export async function searchEverything(
  keyword: string,
  localProvider: LocalSearchProvider | null,
  pluginProviders: PluginSearchProvider[],
  page = 1,
): Promise<UnifiedSearchResult> {
  const trimmed = keyword.trim();
  if (!trimmed) {
    return { local: [], pluginGroups: [] };
  }
  // 本地曲库只按关键词检索一次，翻页时由调用方传入 null 避免重复查本地
  const local = localProvider ? localProvider.searchLocal(trimmed) : [];
  const settled = await Promise.all(
    pluginProviders.map(async provider => {
      try {
        const tracks = await provider.search(trimmed, page);
        return {
          pluginId: provider.pluginId,
          pluginName: provider.pluginName,
          tracks,
        } as PluginSearchGroup;
      } catch (error) {
        return {
          pluginId: provider.pluginId,
          pluginName: provider.pluginName,
          tracks: [],
          error: error instanceof Error ? error.message : '搜索失败',
        } as PluginSearchGroup;
      }
    }),
  );
  return { local, pluginGroups: settled };
}

/** 手动换源 / 重新匹配的候选数量上限 */
const MAX_SOURCE_CANDIDATES = 30;

/**
 * 从多组插件结果里挑选最接近当前曲目的候选，用于同歌换源与待匹配曲目的「重新匹配音源」。
 * 不再要求标题逐字相等（B 站等 UGC 标题常带歌手名/修饰词），改为按匹配评分排序取前若干条，
 * 由用户在候选列表里自己挑。
 * 红线规则：先剔除有声书 / 播客 / 分集连载等噪音，再按统一时长红线剔除
 * 时长差过大的候选（全音源统一），然后评分排序，避免干扰项占满候选列表把真歌挤下去。
 */
export function pickSourceCandidates(
  groups: PluginSearchGroup[],
  track: Track,
): Track[] {
  const pool = groups
    .flatMap(group => group.tracks)
    .filter(item => item.id !== track.id)
    .filter(
      item =>
        !isNoiseCandidate({
          title: item.title,
          artist: item.artist,
          durationSec: item.duration > 0 ? item.duration : undefined,
        }) && isDurationCompatible(track.duration, item.duration),
    );
  if (pool.length === 0) {
    return [];
  }
  const query = {
    title: track.title,
    artist: track.artist,
    durationMs: track.duration > 0 ? track.duration : undefined,
  };
  const normalizedTitle = track.title.trim().toLowerCase();
  const scored = pool
    .map(item => {
      const result = scoreCandidate(query, {
        title: item.title,
        artist: item.artist,
        durationMs: item.duration > 0 ? item.duration : undefined,
        extra: candidateExtra(item),
      });
      const exactTitle = item.title.trim().toLowerCase() === normalizedTitle;
      return { item, result, exactTitle };
    })
    .filter(entry => entry.result.titleSim >= 0.5 || entry.exactTitle)
    .sort((a, b) => {
      if (b.result.score !== a.result.score) {
        return b.result.score - a.result.score;
      }
      return Number(b.exactTitle) - Number(a.exactTitle);
    });
  const picked = scored.slice(0, MAX_SOURCE_CANDIDATES).map(entry => entry.item);
  if (picked.length > 0) {
    return picked;
  }
  // 参考曲目没有时长元数据时，才退回原始结果兜底；
  // 有参考时长却一个都不沾边，宁可返回空也不塞时长明显不符的候选。
  return track.duration > 0 ? [] : pool.slice(0, 8);
}
