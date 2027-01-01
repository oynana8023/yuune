/**
 * v0.85.0 契约测试：时长红线（内置匹配规则，全音源四条路径统一）
 *
 * 用户诉求：导入歌曲的时长是硬匹配项，差距过大（如 3 分钟歌对 1/2/4/6 分钟）
 * 概率上不是同一首歌，必须全部排除；翻唱版本时长基本不变故应保留，
 * 明显短的片段算干扰项排除。规则与音源无关，B站 / 酷我 / 网易云统一执行。
 */
import { describe, expect, it } from '@jest/globals';

const { readFileSync } = require('fs') as typeof import('fs');
const read = (path: string): string => readFileSync(path, 'utf8');

import {
  durationToleranceMs,
  isDurationCompatible,
} from '../src/core/search/relevanceFilter';
import { pickSourceCandidates } from '../src/core/search/searchAll';
import { pickBestLocalMatch } from '../src/core/library/enrichment';
import { matchSharedSong } from '../src/core/import/linkImport';
import type { Track } from '../src/core/types';

function track(
  id: string,
  title: string,
  artist: string,
  duration: number,
): Track {
  return {
    id,
    source: 'plugin',
    title,
    artist,
    album: '',
    duration,
    uri: '',
  };
}

const relevanceFilter = read('src/core/search/relevanceFilter.ts');
const searchAll = read('src/core/search/searchAll.ts');
const pendingMatch = read('src/core/import/pendingMatch.ts');
const enrichment = read('src/core/library/enrichment.ts');
const linkImport = read('src/core/import/linkImport.ts');

describe('v0.85 时长红线：统一容差公式', () => {
  it('容差 = min(max(15s, 6%×参考), 20%×参考, 45s)', () => {
    expect(durationToleranceMs(180_000)).toBe(15_000); // 3 分钟：±15s
    expect(durationToleranceMs(60_000)).toBe(12_000); // 1 分钟：20% 收紧
    expect(durationToleranceMs(300_000)).toBe(18_000); // 5 分钟：6%
    expect(durationToleranceMs(600_000)).toBe(36_000); // 10 分钟：6%
    expect(durationToleranceMs(900_000)).toBe(45_000); // 15 分钟：45s 封顶
    expect(durationToleranceMs(0)).toBe(0);
  });

  it('用户实测案例：3 分钟歌对 1/2/4/6 分钟全部排除', () => {
    const ref = 180_000;
    for (const candidate of [60_000, 120_000, 240_000, 360_000]) {
      expect(isDurationCompatible(ref, candidate)).toBe(false);
    }
  });

  it('误差内翻唱保留，片段与截段排除', () => {
    const ref = 180_000;
    expect(isDurationCompatible(ref, 176_000)).toBe(true);
    expect(isDurationCompatible(ref, 184_000)).toBe(true);
    expect(isDurationCompatible(ref, 165_000)).toBe(true); // 恰好边界 15s 内
    expect(isDurationCompatible(ref, 164_000)).toBe(false); // 边界外 16s
    expect(isDurationCompatible(ref, 90_000)).toBe(false); // 明显片段
    expect(isDurationCompatible(ref, 140_000)).toBe(false); // 短 40s
    expect(isDurationCompatible(60_000, 45_000)).toBe(false); // 短歌 25% 片段
  });

  it('任一方时长缺失不硬判死（降级由评分处理）', () => {
    expect(isDurationCompatible(0, 180_000)).toBe(true);
    expect(isDurationCompatible(180_000, 0)).toBe(true);
    expect(isDurationCompatible(undefined, 180_000)).toBe(true);
    expect(isDurationCompatible(180_000, undefined)).toBe(true);
    expect(isDurationCompatible(180_000, Number.NaN)).toBe(true);
  });
});

describe('v0.85 四路径统一应用（与音源无关）', () => {
  it('换源候选 / 手动兜底：B站、酷我、网易云超差候选被统一剔除', () => {
    const target = track('local:1', '读心', '某歌手', 180_000);
    const groups = [
      {
        pluginId: 'yuune.bilibili',
        pluginName: 'B站',
        tracks: [
          track('b:cover', '读心（翻唱）', '某UP主', 179_000),
          track('b:clip', '读心 片段', '某UP主', 90_000),
        ],
      },
      {
        pluginId: 'yuune.kuwo',
        pluginName: '酷我',
        tracks: [
          track('k:exact', '读心', '某歌手', 181_000),
          track('k:other', '读心术', '别人', 240_000),
        ],
      },
      {
        pluginId: 'yuune.netease',
        pluginName: '网易云',
        tracks: [track('n:long', '读心', '别人', 360_000)],
      },
    ];
    const picked = pickSourceCandidates(groups, target);
    expect(picked.map(item => item.id).sort()).toEqual(['b:cover', 'k:exact']);
  });

  it('有参考时长却全部超差时返回空，不再塞前 8 条兜底', () => {
    const target = track('local:2', '读心', '某歌手', 180_000);
    const groups = [
      {
        pluginId: 'yuune.bilibili',
        pluginName: 'B站',
        tracks: [
          track('b:1', '读心 1分钟', 'A', 60_000),
          track('b:2', '读心 6分钟', 'B', 360_000),
        ],
      },
    ];
    expect(pickSourceCandidates(groups, target)).toEqual([]);
  });

  it('参考时长缺失时保留原始结果兜底', () => {
    const target = track('local:3', '读心', '某歌手', 0);
    const groups = [
      {
        pluginId: 'yuune.bilibili',
        pluginName: 'B站',
        tracks: [track('b:1', '读心 片段', 'A', 60_000)],
      },
    ];
    expect(pickSourceCandidates(groups, target)).toHaveLength(1);
  });

  it('本地歌自动匹配：先过噪音与时长红线再评分', () => {
    const local = track('local:4', '读心', '某歌手', 180_000);
    const candidates = [
      track('c:cover', '读心 (翻唱)', '别人', 179_500),
      track('c:noise', '读心：七喜临门旺农家 121集', '喜马拉雅', 180_000),
      track('c:diff', '读心', '某歌手', 240_000),
    ];
    expect(pickBestLocalMatch(local, candidates)?.id).toBe('c:cover');
  });

  it('公共评分 matchSharedSong：时长超差直接 none，不进入人工确认', () => {
    const shared = { title: '读心', artist: '某歌手', durationMs: 180_000 };
    const result = matchSharedSong(shared, [
      { title: '读心', artist: '某歌手', durationMs: 240_000 },
    ]);
    expect(result.status).toBe('none');
    expect(result.best).toBeNull();
    const cover = matchSharedSong(shared, [
      { title: '读心 (cover)', artist: '翻唱者', durationMs: 178_000 },
    ]);
    expect(cover.status).toBe('review');
    expect(cover.best?.title).toBe('读心 (cover)');
  });

  it('待匹配曲目自动匹配 withinDuration 使用统一红线', () => {
    expect(pendingMatch).toContain(
      'isDurationCompatible(query.durationMs, track.duration)',
    );
    expect(pendingMatch).not.toContain('DURATION_REJECT_MS');
  });

  it('四路径源码均接入统一红线函数', () => {
    expect(relevanceFilter).toContain('export function durationToleranceMs');
    expect(relevanceFilter).toContain('export function isDurationCompatible');
    expect(searchAll).toContain('isDurationCompatible(track.duration, item.duration)');
    expect(searchAll).toContain('return track.duration > 0 ? [] : pool.slice(0, 8);');
    expect(enrichment).toContain('!isDurationCompatible(local.duration, candidate.duration)');
    expect(linkImport).toContain('isDurationCompatible(shared.durationMs, candidate.durationMs)');
  });

  it('噪音过滤与时长红线叠加生效', () => {
    const target = track('local:5', '读心', '某歌手', 180_000);
    const groups = [
      {
        pluginId: 'yuune.bilibili',
        pluginName: 'B站',
        tracks: [
          track('b:audio', '读心：七喜临门旺农家 121集', '喜马拉雅', 180_000),
          track('b:good', '读心', '某UP主', 178_000),
        ],
      },
    ];
    expect(pickSourceCandidates(groups, target).map(item => item.id)).toEqual([
      'b:good',
    ]);
  });
});
