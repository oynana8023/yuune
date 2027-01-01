import {
  buildPlaylistSections,
  getPlaylistSectionCount,
} from '../src/features/playlist/sections';
import type { Track } from '../src/core/types';

declare const require: (name: string) => any;
const { readFileSync } = require('fs');
const read = (path: string) => readFileSync(path, 'utf-8') as string;

function makeTrack(id: string, source: Track['source']): Track {
  return {
    id,
    source,
    title: `歌曲 ${id}`,
    artist: '歌手',
    album: '专辑',
    duration: 200000,
    uri: source === 'pending' ? '' : 'https://cdn.example.com/a.mp3',
  };
}

describe('歌单 SectionList 分组构造', () => {
  const tracks = [
    makeTrack('m1', 'plugin'),
    makeTrack('u1', 'pending'),
    makeTrack('m2', 'local'),
    makeTrack('u2', 'pending'),
  ];

  it('每个分组都提供 data 数组，避免 getItemCount 读取 undefined.length', () => {
    for (const filter of ['all', 'matched', 'unmatched'] as const) {
      const sections = buildPlaylistSections(tracks, filter);
      expect(sections.length).toBeGreaterThan(0);
      for (const section of sections) {
        expect(Array.isArray(section.data)).toBe(true);
        expect(section.data.length).toBeGreaterThan(0);
        expect(typeof section.title).toBe('string');
      }
      expect(getPlaylistSectionCount(tracks, filter)).toBe(
        sections.reduce((sum, section) => sum + section.data.length, 0),
      );
    }
  });

  it('全部模式按已匹配/未匹配分组，筛选模式只返回对应分组', () => {
    const all = buildPlaylistSections(tracks, 'all');
    expect(all.map(s => s.title)).toEqual([
      '已匹配 · 2 首',
      '未匹配 · 2 首',
    ]);
    expect(all[0].data.map(t => t.id)).toEqual(['m1', 'm2']);
    expect(all[1].data.map(t => t.id)).toEqual(['u1', 'u2']);

    expect(buildPlaylistSections(tracks, 'matched').map(s => s.data.map(t => t.id)))
      .toEqual([['m1', 'm2']]);
    expect(buildPlaylistSections(tracks, 'unmatched').map(s => s.data.map(t => t.id)))
      .toEqual([['u1', 'u2']]);
  });

  it('空列表或单一分组为空时不生成空 section', () => {
    expect(buildPlaylistSections([], 'all')).toEqual([]);
    expect(buildPlaylistSections([], 'matched')).toEqual([]);
    expect(buildPlaylistSections(tracks.slice(0, 1), 'matched')).toHaveLength(1);
    expect(buildPlaylistSections(tracks.slice(0, 1), 'unmatched')).toEqual([]);
    expect(buildPlaylistSections(undefined as unknown as Track[], 'all')).toEqual([]);
  });
});

describe('歌单页崩溃回归契约', () => {
  it('PlaylistScreen 使用 data 字段而非 tracks 字段构造 SectionList', () => {
    const source = read('src/features/playlist/PlaylistScreen.tsx');
    expect(source).toContain('buildPlaylistSections(list, filter)');
    expect(source).toContain('sections={sections}');
    expect(source).not.toContain('tracks: matched');
    expect(source).not.toContain('tracks: unmatched');
  });
});
