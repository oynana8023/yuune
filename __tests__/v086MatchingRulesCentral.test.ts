/**
 * v0.86.0 契约测试：匹配规则归拢为单一规则中心（src/core/matching）
 *
 * 用户诉求：规则不要散乱、想到一出加一出；统一收拢成规范化、可审计的规则体系。
 * 验证：
 *  1. 规则只存在于 src/core/matching/rules.ts，业务代码不得残留魔法数字；
 *  2. 旧 search/relevanceFilter.ts 已移除，所有路径从 ../matching 引入；
 *  3. 统一闸门 isMatchEligible = 噪音红线 + 时长红线（±5 秒）；
 *  4. 规则手册 MATCHING_RULES.md 与代码阈值同步。
 */
import { describe, expect, it } from '@jest/globals';

const { existsSync, readFileSync } = require('fs') as typeof import('fs');
const read = (path: string): string => readFileSync(path, 'utf8');

import {
  AUTO_MATCH_SCORE,
  AUTO_MATCH_TITLE_SIM,
  DURATION_SCORE_FULL_MS,
  DURATION_TOLERANCE_MS,
  FALLBACK_SOURCE_CANDIDATES,
  LOCAL_MATCH_MIN_SCORE,
  LOCAL_SCORE_WEIGHTS,
  MATCH_RULES_VERSION,
  MAX_SOURCE_CANDIDATES,
  SHARED_SCORE_WEIGHTS,
  TITLE_SIM_FLOOR,
  analyzeVersionTags,
  durationSimilarity,
  durationToleranceMs,
  isDurationCompatible,
  isMatchEligible,
  isNoiseCandidate,
} from '../src/core/matching';

const rulesSource = read('src/core/matching/rules.ts');
const gateSource = read('src/core/matching/gate.ts');
const indexSource = read('src/core/matching/index.ts');
const rulesDoc = read('MATCHING_RULES.md');
const searchAll = read('src/core/search/searchAll.ts');
const enrichment = read('src/core/library/enrichment.ts');
const pendingMatch = read('src/core/import/pendingMatch.ts');
const linkImport = read('src/core/import/linkImport.ts');

describe('v0.86 规则中心：结构与单一来源', () => {
  it('规则中心三文件齐全，旧散落模块已移除', () => {
    expect(existsSync('src/core/matching/rules.ts')).toBe(true);
    expect(existsSync('src/core/matching/gate.ts')).toBe(true);
    expect(existsSync('src/core/matching/index.ts')).toBe(true);
    expect(existsSync('src/core/search/relevanceFilter.ts')).toBe(false);
  });

  it('全部规则常量集中在 rules.ts 且有版本号', () => {
    expect(rulesSource).toContain("export const MATCH_RULES_VERSION = '1.1.0';");
    expect(rulesSource).toContain('export const DURATION_TOLERANCE_MS = 5000;');
    expect(rulesSource).toContain('export const DURATION_SCORE_FULL_MS = 2000;');
    expect(rulesSource).toContain('export const TITLE_SIM_FLOOR = 0.5;');
    expect(rulesSource).toContain('export const AUTO_MATCH_SCORE = 0.82;');
    expect(rulesSource).toContain('export const AUTO_MATCH_TITLE_SIM = 0.82;');
    expect(rulesSource).toContain('export const LOCAL_MATCH_MIN_SCORE = 0.58;');
    expect(rulesSource).toContain('export const MAX_SOURCE_CANDIDATES = 30;');
    expect(rulesSource).toContain('export const FALLBACK_SOURCE_CANDIDATES = 8;');
    expect(rulesSource).toContain('export const SHARED_SCORE_WEIGHTS');
    expect(rulesSource).toContain('export const LOCAL_SCORE_WEIGHTS');
    expect(rulesSource).toContain('export const VERSION_TAG_RULES');
    expect(gateSource).toContain('export function isMatchEligible');
    expect(gateSource).toContain('export function isNoiseCandidate');
    expect(gateSource).toContain('export function isDurationCompatible');
    expect(indexSource).toContain("export * from './rules';");
    expect(indexSource).toContain("export * from './gate';");
  });

  it('运行时常量值符合规则手册（防文档漂移）', () => {
    expect(MATCH_RULES_VERSION).toBe('1.1.0');
    expect(DURATION_TOLERANCE_MS).toBe(5000);
    expect(DURATION_SCORE_FULL_MS).toBe(2000);
    expect(TITLE_SIM_FLOOR).toBe(0.5);
    expect(AUTO_MATCH_SCORE).toBe(0.82);
    expect(AUTO_MATCH_TITLE_SIM).toBe(0.82);
    expect(LOCAL_MATCH_MIN_SCORE).toBe(0.58);
    expect(MAX_SOURCE_CANDIDATES).toBe(30);
    expect(FALLBACK_SOURCE_CANDIDATES).toBe(8);
    expect(SHARED_SCORE_WEIGHTS).toEqual({ title: 0.45, artist: 0.25, duration: 0.3 });
    expect(LOCAL_SCORE_WEIGHTS).toEqual({ title: 0.62, artist: 0.26, duration: 0.12 });
    expect(rulesDoc).toContain('1.1.0');
    expect(rulesDoc).toContain('±5 秒');
    expect(rulesDoc).toContain('0.82');
    expect(rulesDoc).toContain('0.58');
    expect(rulesDoc).toContain('0.45');
  });
});

describe('v0.86 业务代码不得残留散落规则', () => {
  it('四条路径全部从 ../matching 引入统一闸门', () => {
    expect(searchAll).toContain("from '../matching'");
    expect(searchAll).toContain('filterMatchEligible');
    expect(enrichment).toContain("from '../matching'");
    expect(enrichment).toContain('isMatchEligible');
    expect(pendingMatch).toContain("from '../matching'");
    expect(pendingMatch).toContain('isMatchEligible');
    expect(linkImport).toContain("from '../matching'");
  });

  it('业务文件不再自写阈值/权重/门槛魔法数字', () => {
    expect(searchAll).not.toContain('MAX_SOURCE_CANDIDATES = 30');
    expect(enrichment).not.toContain('titleScore < 0.5');
    expect(enrichment).not.toContain('0.58 ? best');
    expect(enrichment).not.toContain('function durationScore');
    expect(pendingMatch).not.toContain('15000');
    expect(linkImport).not.toContain('DURATION_REJECT_MS');
    expect(linkImport).not.toContain('titleSim * 0.45');
    expect(linkImport).not.toContain('top.score >= 0.82');
  });

  it('linkImport 保留旧导出兼容（分析函数与时长相似度）', () => {
    expect(linkImport).toContain('export {');
    expect(linkImport).toContain('analyzeVersionTags');
    expect(linkImport).toContain('durationSimilarity');
    expect(analyzeVersionTags('晴天', '晴天 (翻唱)').derivative).toBe(true);
    expect(typeof durationSimilarity).toBe('function');
  });
});

describe('v0.86 统一闸门行为', () => {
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
});
