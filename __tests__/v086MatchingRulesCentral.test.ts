/**
 * 规则中心契约测试：匹配规则归拢为单一规则中心（src/core/matching）
 *
 * 用户诉求：规则不要散乱、想到一出加一出；统一收拢成规范化、可审计的规则体系。
 * v0.87.0 起规则中心升级为「硬闸门 + 证据票」（规则集 1.2.0）：
 *  1. 规则只存在于 src/core/matching（rules.ts / gate.ts / title.ts），业务代码不得残留魔法数字；
 *  2. 全部匹配路径统一调用 evaluateCandidate，不再各写一套阈值；
 *  3. 数值分只参与排序，放行由 verdict（auto / review / reject）决定；
 *  4. 规则手册 MATCHING_RULES.md 与代码阈值同步。
 */
import { describe, expect, it } from '@jest/globals';

const { existsSync, readFileSync } = require('fs') as typeof import('fs');
const read = (path: string): string => readFileSync(path, 'utf8');

import {
  DURATION_SCORE_FULL_MS,
  DURATION_TOLERANCE_MS,
  FALLBACK_SOURCE_CANDIDATES,
  LOCAL_SCORE_WEIGHTS,
  MATCH_RULES_VERSION,
  MATCH_VOTES,
  MAX_SOURCE_CANDIDATES,
  NEAR_MISS_TOLERANCE_MS,
  SHARED_SCORE_WEIGHTS,
  TITLE_SIM_FLOOR,
  TITLE_STRONG_SIM,
  analyzeVersionTags,
  durationSimilarity,
  durationToleranceMs,
  evaluateCandidate,
  isDurationCompatible,
  isMatchEligible,
  isNoiseCandidate,
} from '../src/core/matching';

const rulesSource = read('src/core/matching/rules.ts');
const gateSource = read('src/core/matching/gate.ts');
const titleSource = read('src/core/matching/title.ts');
const indexSource = read('src/core/matching/index.ts');
const rulesDoc = read('MATCHING_RULES.md');
const searchAll = read('src/core/search/searchAll.ts');
const enrichment = read('src/core/library/enrichment.ts');
const pendingMatch = read('src/core/import/pendingMatch.ts');
const linkImport = read('src/core/import/linkImport.ts');

describe('规则中心：结构与单一来源', () => {
  it('规则中心四文件齐全，旧散落模块已移除', () => {
    expect(existsSync('src/core/matching/rules.ts')).toBe(true);
    expect(existsSync('src/core/matching/gate.ts')).toBe(true);
    expect(existsSync('src/core/matching/title.ts')).toBe(true);
    expect(existsSync('src/core/matching/index.ts')).toBe(true);
    expect(existsSync('src/core/search/relevanceFilter.ts')).toBe(false);
  });

  it('全部规则常量集中在 rules.ts 且有版本号', () => {
    expect(rulesSource).toContain("export const MATCH_RULES_VERSION = '1.2.0';");
    expect(rulesSource).toContain('export const DURATION_TOLERANCE_MS = 5000;');
    expect(rulesSource).toContain('export const DURATION_SCORE_FULL_MS = 2000;');
    expect(rulesSource).toContain('export const NEAR_MISS_TOLERANCE_MS = 45000;');
    expect(rulesSource).toContain('export const TITLE_SIM_FLOOR = 0.5;');
    expect(rulesSource).toContain('export const TITLE_STRONG_SIM = 0.82;');
    expect(rulesSource).toContain('export const MATCH_VOTES');
    expect(rulesSource).toContain('export const MAX_SOURCE_CANDIDATES = 30;');
    expect(rulesSource).toContain('export const FALLBACK_SOURCE_CANDIDATES = 8;');
    expect(rulesSource).toContain('export const SHARED_SCORE_WEIGHTS');
    expect(rulesSource).toContain('export const LOCAL_SCORE_WEIGHTS');
    expect(rulesSource).toContain('export const VERSION_TAG_RULES');
    expect(rulesSource).toContain('export const SOURCE_KIND_BY_PLUGIN');
    expect(rulesSource).toContain('export const CORE_TITLE_DECORATIONS');
    expect(gateSource).toContain('export function isMatchEligible');
    expect(gateSource).toContain('export function evaluateCandidate');
    expect(gateSource).toContain('export function isNoiseCandidate');
    expect(gateSource).toContain('export function isDurationCompatible');
    expect(titleSource).toContain('export function titleCoreVariants');
    expect(indexSource).toContain("export * from './rules';");
    expect(indexSource).toContain("export * from './gate';");
    expect(indexSource).toContain("export * from './title';");
  });

  it('运行时常量值符合规则手册（防文档漂移）', () => {
    expect(MATCH_RULES_VERSION).toBe('1.2.0');
    expect(DURATION_TOLERANCE_MS).toBe(5000);
    expect(DURATION_SCORE_FULL_MS).toBe(2000);
    expect(NEAR_MISS_TOLERANCE_MS).toBe(45000);
    expect(TITLE_SIM_FLOOR).toBe(0.5);
    expect(TITLE_STRONG_SIM).toBe(0.82);
    expect(MATCH_VOTES).toEqual({ title: 1, artist: 1, duration: 1, clean: 1, autoMin: 3 });
    expect(MAX_SOURCE_CANDIDATES).toBe(30);
    expect(FALLBACK_SOURCE_CANDIDATES).toBe(8);
    expect(SHARED_SCORE_WEIGHTS).toEqual({ title: 0.45, artist: 0.25, duration: 0.3 });
    expect(LOCAL_SCORE_WEIGHTS).toEqual({ title: 0.62, artist: 0.26, duration: 0.12 });
    expect(rulesDoc).toContain('1.2.0');
    expect(rulesDoc).toContain('±5 秒');
    expect(rulesDoc).toContain('45 秒');
    expect(rulesDoc).toContain('证据票');
  });
});

describe('业务代码不得残留散落规则', () => {
  it('四条路径全部从 ../matching 引入统一判定', () => {
    expect(searchAll).toContain("from '../matching'");
    expect(searchAll).toContain('evaluateCandidate');
    expect(enrichment).toContain("from '../matching'");
    expect(enrichment).toContain('evaluateCandidate');
    expect(pendingMatch).toContain("from '../matching'");
    expect(pendingMatch).toContain('evaluateCandidate');
    expect(linkImport).toContain("from '../matching'");
    expect(linkImport).toContain('evaluateCandidate');
  });

  it('业务文件不再自写阈值/权重/门槛魔法数字', () => {
    expect(searchAll).not.toContain('MAX_SOURCE_CANDIDATES = 30');
    expect(enrichment).not.toContain('LOCAL_MATCH_MIN_SCORE');
    expect(enrichment).not.toContain('function durationScore');
    expect(pendingMatch).not.toContain('match.score < 0.45');
    expect(pendingMatch).not.toContain('top.titleSim < 0.5');
    expect(linkImport).not.toContain('DURATION_REJECT_MS');
    expect(linkImport).not.toContain('top.score >= 0.82');
  });

  it('linkImport 保留旧导出兼容（分析函数与时长相似度）', () => {
    expect(linkImport).toContain('analyzeVersionTags');
    expect(linkImport).toContain('durationSimilarity');
    expect(analyzeVersionTags('晴天', '晴天 (翻唱)').derivative).toBe(true);
    expect(typeof durationSimilarity).toBe('function');
  });
});

describe('统一闸门行为', () => {
  it('时长红线 ±5 秒：正常翻唱几秒内保留，十几秒排除', () => {
    expect(durationToleranceMs(180_000)).toBe(5000);
    expect(isDurationCompatible(180_000, 183_000)).toBe(true);
    expect(isDurationCompatible(180_000, 185_000)).toBe(true);
    expect(isDurationCompatible(180_000, 186_000)).toBe(false);
    expect(isDurationCompatible(180_000, 195_000)).toBe(false);
    expect(isDurationCompatible(180_000, 60_000)).toBe(false);
    expect(isDurationCompatible(180_000, 240_000)).toBe(false);
  });

  it('时长相似度：2 秒内满分、5 秒边界 0.4、超 5 秒 0、缺失 0.4', () => {
    expect(durationSimilarity(180_000, 181_500)).toBe(1);
    expect(durationSimilarity(180_000, 185_000)).toBeCloseTo(0.4, 5);
    expect(durationSimilarity(180_000, 186_000)).toBe(0);
    expect(durationSimilarity(0, 180_000)).toBe(0.4);
  });

  it('isMatchEligible 组合噪音与时长两道红线', () => {
    const base = { title: '读心', artist: '某歌手', durationMs: 180_000 };
    expect(isMatchEligible(base, 180_000)).toBe(true);
    expect(isMatchEligible({ ...base, durationMs: 240_000 }, 180_000)).toBe(false);
    expect(
      isMatchEligible({ ...base, title: '读心：七喜临门旺农家 121集' }, 180_000),
    ).toBe(false);
    expect(isMatchEligible({ ...base, durationMs: 0 }, 180_000)).toBe(true);
    expect(isNoiseCandidate({ title: '某某有声书', durationSec: 180 })).toBe(true);
  });

  it('现场版大误差不靠放宽红线覆盖：Live 标题照常受 ±5 秒约束', () => {
    expect(
      isMatchEligible(
        { title: '晴天 (Live)', artist: '周杰伦', durationMs: 300_000 },
        269_000,
      ),
    ).toBe(false);
    expect(
      isMatchEligible(
        { title: '晴天 (Live)', artist: '周杰伦', durationMs: 268_000 },
        269_000,
      ),
    ).toBe(true);
  });

  it('证据票判定可用：原唱 auto 通过', () => {
    const evaluation = evaluateCandidate(
      { title: '晴天', artist: '周杰伦', durationMs: 269_000 },
      {
        title: '晴天',
        artist: '周杰伦',
        durationMs: 269_500,
        pluginId: 'yuune.kuwo',
      },
    );
    expect(evaluation.verdict).toBe('auto');
    expect(evaluation.voteCount).toBeGreaterThanOrEqual(MATCH_VOTES.autoMin);
    expect(evaluation.hardFails).toEqual([]);
  });
});
