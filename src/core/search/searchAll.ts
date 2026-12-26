import type { Track } from '../types';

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

/** 从多组插件结果里挑选最接近当前曲目的候选，用于同歌换源。 */
export function pickSourceCandidates(
  groups: PluginSearchGroup[],
  track: Track,
): Track[] {
  const normalizedTitle = track.title.trim().toLowerCase();
  const normalizedArtist = track.artist.trim().toLowerCase();
  const candidates: Track[] = [];
  for (const group of groups) {
    for (const item of group.tracks) {
      const titleMatch = item.title.trim().toLowerCase() === normalizedTitle;
      const artistMatch =
        !normalizedArtist ||
        normalizedArtist === '未知歌手' ||
        item.artist.trim().toLowerCase().includes(normalizedArtist) ||
        normalizedArtist.includes(item.artist.trim().toLowerCase());
      if (titleMatch && artistMatch) {
        candidates.push(item);
      }
    }
  }
  if (candidates.length > 0) {
    return candidates;
  }
  return groups.flatMap(group => group.tracks).slice(0, 8);
}
