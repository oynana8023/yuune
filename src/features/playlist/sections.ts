import { groupTracksByMatch } from '../../core/import/batchMatch';
import type { Track } from '../../core/types';

export type MatchFilter = 'all' | 'matched' | 'unmatched';

/** SectionList 要求的分组结构：必须使用 data 字段，否则 getItemCount 会崩溃。 */
export interface PlaylistSection {
  title: string;
  data: Track[];
}

/**
 * 构造歌单分组。保证每个 section 的 data 恒为数组且不产出空分组，
 * 以避免 SectionList 读取 section.data.length 时崩溃。
 */
export function buildPlaylistSections(
  tracks: Track[],
  filter: MatchFilter,
): PlaylistSection[] {
  const safeTracks = Array.isArray(tracks) ? tracks : [];
  const { matched, unmatched } = groupTracksByMatch(safeTracks);

  if (filter === 'matched') {
    return matched.length > 0
      ? [{ title: `已匹配 · ${matched.length} 首`, data: matched }]
      : [];
  }
  if (filter === 'unmatched') {
    return unmatched.length > 0
      ? [{ title: `未匹配 · ${unmatched.length} 首`, data: unmatched }]
      : [];
  }

  const sections: PlaylistSection[] = [];
  if (matched.length > 0) {
    sections.push({ title: `已匹配 · ${matched.length} 首`, data: matched });
  }
  if (unmatched.length > 0) {
    sections.push({ title: `未匹配 · ${unmatched.length} 首`, data: unmatched });
  }
  return sections;
}

export function getPlaylistSectionCount(
  tracks: Track[],
  filter: MatchFilter,
): number {
  return buildPlaylistSections(tracks, filter).reduce(
    (total, section) => total + section.data.length,
    0,
  );
}
