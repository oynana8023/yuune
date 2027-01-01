import type { Track } from '../types';
import { candidateExtra } from '../import/linkImport';
import {
  FALLBACK_SOURCE_CANDIDATES,
  MAX_SOURCE_CANDIDATES,
  evaluateCandidate,
  isNoiseCandidate,
  verdictRank,
  type CandidateEvaluation,
} from '../matching';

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

/**
 * 从多组插件结果里挑选最接近当前曲目的候选，用于同歌换源与待匹配曲目的「重新匹配音源」。
 * 判定沿用统一证据票：硬失败（噪音 / 歌名不沾边 / 曲库歌手不符 / 时长超 45 秒窗）直接排除；
 * 通过者按 verdict（auto 优先于 review）与排序分排先后，near-miss（5~45 秒）也保留在列表里
 * 供用户点选，但不参与自动播放。
 */
export function pickSourceCandidates(
  groups: PluginSearchGroup[],
  track: Track,
): Track[] {
  const items = groups.flatMap(group => group.tracks).filter(item => item.id !== track.id);
  if (items.length === 0) {
    return [];
  }
  const query = {
    title: track.title,
    artist: track.artist,
    durationMs: track.duration > 0 ? track.duration : undefined,
    // 查询曲目自身是 UGC 音源时 artist 是 UP 主名，不能拿它当歌手要求
    artistTrusted: track.sourceKind !== 'ugc',
  };
  const evaluated: { item: Track; evaluation: CandidateEvaluation }[] = [];
  for (const item of items) {
    const evaluation = evaluateCandidate(query, {
      title: item.title,
      sourceTitle: item.raw?.rawTitle,
      artist: item.artist,
      durationMs: item.duration > 0 ? item.duration : undefined,
      extra: candidateExtra(item),
      pluginId: item.pluginId,
      sourceKind: item.sourceKind,
    });
    if (evaluation.hardFails.length > 0) {
      continue;
    }
    // 红线内，或 5~45 秒 near-miss（同曲不同版本，标注后留给用户点选）
    evaluated.push({ item, evaluation });
  }
  evaluated.sort((a, b) => {
    const rank = verdictRank(b.evaluation.verdict) - verdictRank(a.evaluation.verdict);
    if (rank !== 0) {
      return rank;
    }
    return b.evaluation.score - a.evaluation.score;
  });
  const picked = evaluated.slice(0, MAX_SOURCE_CANDIDATES).map(entry => entry.item);
  if (picked.length > 0) {
    return picked;
  }
  // 参考曲目没有时长元数据时，才退回原始结果兜底；
  // 有参考时长却一个都不沾边，宁可返回空也不塞时长明显不符的候选。
  if (track.duration > 0) {
    return [];
  }
  return items
    .filter(item =>
      !isNoiseCandidate({
        title: [item.title, item.raw?.rawTitle].filter(Boolean).join(' '),
        artist: item.artist,
        durationSec: item.duration > 0 ? item.duration / 1000 : undefined,
      }),
    )
    .slice(0, FALLBACK_SOURCE_CANDIDATES);
}
