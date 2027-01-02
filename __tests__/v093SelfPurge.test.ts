import fs from 'fs';
import path from 'path';
import { compareEvaluations } from '../src/core/matching';

const root = path.resolve(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

describe('v0.93.0 自纠自查：排序唯一入口与发布链路净化', () => {
  it('compareEvaluations 先按 verdict 再按排序分降序', () => {
    const auto = { verdict: 'auto' as const, score: 0.5 };
    const review = { verdict: 'review' as const, score: 1.0 };
    const autoLow = { verdict: 'auto' as const, score: 0.3 };
    expect(compareEvaluations(auto, review)).toBeLessThan(0);
    expect(compareEvaluations(review, auto)).toBeGreaterThan(0);
    expect(compareEvaluations(auto, autoLow)).toBeLessThan(0);
    expect(compareEvaluations(autoLow, auto)).toBeGreaterThan(0);
    expect(compareEvaluations(auto, { ...auto })).toBe(0);
  });

  it('三条 verdict 排序路径统一调用 compareEvaluations，不再各自内联', () => {
    for (const file of [
      'src/core/search/searchAll.ts',
      'src/core/import/linkImport.ts',
      'src/core/library/enrichment.ts',
    ]) {
      const source = read(file);
      expect(source).toContain('compareEvaluations');
      expect(source).not.toContain('VERDICT_RANK');
      expect(source).not.toContain('verdictRank');
    }
  });

  it('已清理无引用导出，避免遗留兼容壳堆叠', () => {
    const files = [
      'src/core/matching/gate.ts',
      'src/core/import/linkImport.ts',
      'src/core/library/enrichment.ts',
      'src/features/player/lyricTone.ts',
    ];
    for (const file of files) {
      const source = read(file);
      for (const dead of [
        'filterMatchEligible',
        'artistSimilarity',
        'scoreLocalCandidate',
        'isLightBackground',
        'export function verdictRank',
      ]) {
        expect(source).not.toContain(dead);
      }
    }
  });

  it('CI 不自动发布无正式签名的 Release，正式资产命名契约保持不变', () => {
    const workflow = read('.github/workflows/android-build.yml');
    expect(workflow).not.toContain('action-gh-release');
    expect(workflow).not.toContain("'v*'");
    expect(workflow).toContain('contents: read');
    expect(read('src/core/update/updateCheck.ts')).toContain(
      'yuune-v${normalized}-local${suffix}.apk',
    );
  });
});
