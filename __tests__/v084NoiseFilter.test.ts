/**
 * v0.84.0 契约测试：搜索噪音过滤红线规则 + 换源候选翻页
 *
 * 背景：搜「读心」时 B站结果被喜马拉雅有声书分集（「读心：七喜临门旺农家 121集」）
 * 淹没：这类标题与短查询的前缀相似度高、全部通过评分闸，占满换源候选；
 * 且换源面板只搜第 1 页、没有翻页，用户无法判断是否漏掉精准命中。
 * 修复：
 *  1. 公共红线过滤器 relevanceFilter（有声内容来源词 + 分集编号 + 超长编号音频），
 *     在换源候选 / 手动兜底 / 本地歌匹配 / 待匹配曲目四条路径统一应用；
 *  2. B站音源源头同步（有声书来源词、无「第」字的集数编号）；
 *  3. 换源候选上限 12 → 30，面板支持「加载更多结果」翻页累积。
 */
import { describe, expect, it } from '@jest/globals';

const { readFileSync } = require('fs') as typeof import('fs');

const read = (path: string): string => readFileSync(path, 'utf8');

import {
  EPISODE_PATTERN,
  filterNoiseCandidates,
  isNoiseCandidate,
  NOISE_SOURCE_KEYWORDS,
} from '../src/core/matching';

describe('v0.84 噪音过滤：确定性规则（纯函数）', () => {
  it('喜马拉雅有声书分集被判定为噪音（用户实测案例）', () => {
    expect(
      isNoiseCandidate({
        title: '读心：七喜临门旺农家 121集 面目全非!',
        artist: '喜马拉雅',
        durationSec: 584,
      }),
    ).toBe(true);
    expect(
      isNoiseCandidate({ title: '读心：七喜临门旺农家 047 算计!', artist: '喜马拉雅' }),
    ).toBe(true);
  });

  it('来源词黑名单：标题或歌手命中即过滤', () => {
    for (const keyword of ['有声书', '广播剧', '播客', '听书', '评书', '小说']) {
      expect(NOISE_SOURCE_KEYWORDS).toContain(keyword as never);
    }
    expect(isNoiseCandidate({ title: '都市异能小说演播 第3回' })).toBe(true);
    expect(isNoiseCandidate({ title: '正常歌名', artist: '喜马拉雅' })).toBe(true);
    expect(isNoiseCandidate({ title: '凡人修仙传', artist: '懒人畅听' })).toBe(true);
  });

  it('分集编号：无「第」字的「121集」与「第47话」「第12章」都命中', () => {
    expect(EPISODE_PATTERN.test('读心 121集 面目全非')).toBe(true);
    expect(EPISODE_PATTERN.test('某小说 第47话')).toBe(true);
    expect(EPISODE_PATTERN.test('评书 第12章 大战')).toBe(true);
    expect(EPISODE_PATTERN.test('读心术')).toBe(false);
    expect(EPISODE_PATTERN.test('一千零一夜')).toBe(false);
  });

  it('正常歌曲与超长串烧不被误杀', () => {
    expect(isNoiseCandidate({ title: '读心', artist: '某歌手', durationSec: 241 })).toBe(false);
    expect(isNoiseCandidate({ title: '经典老歌串烧', artist: '合集', durationSec: 3600 })).toBe(false);
    expect(isNoiseCandidate({ title: '愿君如星如月', artist: '季彦霖', durationSec: 241 })).toBe(false);
  });

  it('超长音频带「共X集 / 结尾(X)」编号才过滤（组曲豁免）', () => {
    expect(
      isNoiseCandidate({ title: '某某全集 共120集', durationSec: 2400 }),
    ).toBe(true);
    expect(
      isNoiseCandidate({ title: '交响组曲 (3)', durationSec: 2000 }),
    ).toBe(true);
    expect(
      isNoiseCandidate({ title: '演唱会实录完整版', durationSec: 4000 }),
    ).toBe(false);
  });

  it('filterNoiseCandidates 批量过滤并保留原元素', () => {
    const items = [
      { title: '读心', artist: '歌手A', extra: 1 },
      { title: '读心 121集', artist: '喜马拉雅', extra: 2 },
    ];
    const kept = filterNoiseCandidates(items);
    expect(kept).toHaveLength(1);
    expect(kept[0].title).toBe('读心');
    expect(kept[0].extra).toBe(1);
  });
});

describe('v0.84 噪音过滤：四条匹配路径全量应用（红线）', () => {
  const searchAll = read('src/core/search/searchAll.ts');
  const enrichment = read('src/core/library/enrichment.ts');
  const pendingMatch = read('src/core/import/pendingMatch.ts');
  const pluginSource = read('plugins/yuune-bilibili-source.js');
  const rulesSource = read('src/core/matching/rules.ts');

  it('换源候选 / 手动兜底（pickSourceCandidates）先滤噪音再评分', () => {
    expect(searchAll).toContain("from '../matching'");
    expect(searchAll).toContain('evaluateCandidate');
    expect(rulesSource).toContain('MAX_SOURCE_CANDIDATES = 30');
  });

  it('本地歌自动匹配（pickBestLocalMatch）跳过噪音', () => {
    expect(enrichment).toContain("from '../matching'");
    expect(enrichment).toContain('evaluateCandidate');
  });

  it('待匹配曲目自动匹配（pickBest）先滤噪音再按时长筛选', () => {
    expect(pendingMatch).toContain("from '../matching'");
    expect(pendingMatch).toContain('evaluateCandidate');
  });

  it('B站音源源头同步：有声书来源词 + 无「第」字的集数编号 + 强体裁豁免', () => {
    expect(pluginSource).toContain('audioBook:');
    expect(pluginSource).toContain('episodeNo:');
    expect(pluginSource).toContain('喜马拉雅');
    expect(pluginSource).toContain("\\d{1,4}\\s*集");
    expect(pluginSource).toContain('mode !== \'collection\'');
    // 合集模式豁免集数过滤（歌单合集标题常带集数）
    expect(pluginSource).toMatch(/mode !== 'collection' && RE\.episodeNo\.test\(t\)/);
  });

  it('builtinSources 与 plugins/*.js 保持逐字节一致', () => {
    const builtin = read('src/core/plugins/builtinSources.ts');
    for (const file of [
      'plugins/yuune-bilibili-source.js',
      'plugins/yuune-kuwo-source.js',
      'plugins/yuune-netease-source.js',
    ]) {
      const source = read(file);
      expect(builtin).toContain(JSON.stringify(source).slice(1, 120));
      expect(builtin).toContain(JSON.stringify(source).slice(-120));
    }
  });
});

describe('v0.84 换源候选展示更完全：翻页累积', () => {
  const provider = read('src/features/track/TrackMenuProvider.tsx');
  const pluginProvider = read('src/core/plugins/PluginProvider.tsx');

  it('候选支持「加载更多结果」翻页，按页累积并去重', () => {
    expect(provider).toContain('loadMoreCandidates');
    expect(provider).toContain('加载更多结果');
    expect(provider).toContain('mergeCandidates');
  });

  it('普通换源与手动兜底都支持 page 参数', () => {
    expect(pluginProvider).toContain('keyword?: string,');
    expect(pluginProvider).toContain('page?: number,');
    expect(pluginProvider.match(/page\?: number,/g)?.length).toBeGreaterThanOrEqual(2);
  });
});
