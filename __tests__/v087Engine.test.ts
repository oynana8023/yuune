/**
 * v0.87.0 契约测试：匹配引擎改为「硬闸门 + 证据票」
 *
 * 依据 230 首酷狗歌单实测复核（名义命中 93.9%，干净命中仅 73.9%）定位的三条结构性缺陷：
 *  1. 加权和允许「时长补歌手」——歌手不符的曲库结果拿 0.4 中性分照样过线；
 *  2. 曲库与 UGC 证据语义混用——酷我 artist 是官方歌手、B 站 artist 是 UP 主名；
 *  3. 版本标签只看清洗后标题——rawTitle 里的「翻唱 / 伴奏 / 鼓谱」检测不到。
 * 本测试把复核里的真实样本固化为可回归的断言。
 */
import { describe, expect, it } from '@jest/globals';

import {
  TITLE_STRONG_SIM,
  evaluateCandidate,
  extractVersionTags,
  isUnknownArtist,
  titleCoreVariants,
  titleIdentity,
} from '../src/core/matching';
import type { MatchCandidateInput } from '../src/core/matching';
import { matchSharedSong } from '../src/core/import/linkImport';

const KUWO = 'yuune.kuwo';
const BILI = 'yuune.bilibili';

function evaluate(
  query: { title: string; artist: string; durationMs?: number },
  candidate: MatchCandidateInput,
) {
  return evaluateCandidate(query, candidate);
}

describe('v0.87 证据票：曲库歌手不符即拒绝（不再用时长补歌手）', () => {
  it('复核样本《丑八怪》：标题时长全对、歌手是别人 → 硬失败 reject', () => {
    const result = evaluate(
      { title: '丑八怪', artist: '薛之谦', durationMs: 261_000 },
      {
        title: '丑八怪',
        artist: '觉醒之心',
        durationMs: 261_000,
        pluginId: KUWO,
      },
    );
    expect(result.hardFails).toContain('artist');
    expect(result.verdict).toBe('reject');
    // 旧加权和会给 0.45×1 + 0.25×0.4 + 0.30×1 = 0.85 让它过线
    expect(result.artistSim).toBe(0);
  });

  it('UGC 源查不到歌手证据不判死，但也绝不 auto（降级 review 由用户点选）', () => {
    // 复核里《小幸运》Live 就栽在这类「同曲名、同时长、不同人」的现场/翻跳上
    const result = evaluate(
      { title: '小幸运', artist: '薛之谦 / 欧阳娜娜', durationMs: 267_000 },
      {
        title: '小幸运',
        sourceTitle: '田馥甄巡回演唱会《小幸运》',
        artist: '暴走の安妮酱',
        durationMs: 267_000,
        pluginId: BILI,
      },
    );
    expect(result.hardFails).toEqual([]);
    expect(result.artistHit).toBe(false);
    expect(result.votes.artist).toBe(0);
    expect(result.verdict).toBe('review');
  });

  it('多歌手拆分：查询「花粥」命中「花粥、马雨阳」', () => {
    const result = evaluate(
      { title: '盗将行', artist: '花粥', durationMs: 193_000 },
      {
        title: '盗将行',
        artist: '花粥、马雨阳',
        durationMs: 193_500,
        pluginId: KUWO,
      },
    );
    expect(result.artistHit).toBe(true);
    expect(result.verdict).toBe('auto');
  });

  it('曲库歌手字段为占位词（群星/未知）时按无歌手信息处理', () => {
    expect(isUnknownArtist('群星')).toBe(true);
    expect(isUnknownArtist('V.A.')).toBe(true);
    const result = evaluate(
      { title: '晴天', artist: '周杰伦', durationMs: 269_000 },
      { title: '晴天', artist: '群星', durationMs: 269_000, pluginId: KUWO },
    );
    expect(result.hardFails).toEqual([]);
    expect(result.verdict).toBe('review');
  });

  it('查询方歌手不可信（UGC 换源）时不做歌手硬要求', () => {
    const result = evaluateCandidate(
      {
        title: '晴天',
        artist: '音乐搬运工',
        durationMs: 269_000,
        artistTrusted: false,
      },
      {
        title: '晴天',
        artist: '周杰伦',
        durationMs: 269_000,
        pluginId: KUWO,
      },
    );
    expect(result.hardFails).toEqual([]);
  });
});

describe('v0.87 版本形态：读原始标题，强标记拦自动匹配', () => {
  it('清洗标题丢了「翻唱」，rawTitle 仍能检测到', () => {
    const result = evaluate(
      { title: '晴天', artist: '周杰伦', durationMs: 269_000 },
      {
        title: '晴天',
        sourceTitle: '【翻唱】晴天 女声版',
        artist: '翻唱达人',
        durationMs: 269_000,
        pluginId: BILI,
      },
    );
    expect(result.derivative).toBe(true);
    expect(result.verdict).toBe('review');
  });

  it('《哑巴》命中「爆哭翻唱·弹唱版」不再自动播放', () => {
    const result = evaluate(
      { title: '哑巴', artist: '薛之谦', durationMs: 245_000 },
      {
        title: '哑巴',
        sourceTitle: '爆哭翻唱·弹唱版《哑巴》',
        artist: '某UP主',
        durationMs: 245_000,
        pluginId: BILI,
      },
    );
    expect(result.derivative).toBe(true);
    expect(result.verdict).toBe('review');
  });

  it('词表补齐谱类与器材类：《钗头凤》音箱试听、动态鼓谱都不再自动通过', () => {
    expect(extractVersionTags('马歇尔音箱试听')).toContain('gear');
    expect(extractVersionTags('古筝带伴奏')).toEqual(
      expect.arrayContaining(['accompaniment', 'instrumental']),
    );
    expect(extractVersionTags('意外 动态鼓谱')).toContain('snippet');
    const scoreVideo = evaluate(
      { title: '意外', artist: '薛之谦', durationMs: 253_000 },
      {
        title: '意外',
        sourceTitle: '薛之谦《意外》动态鼓谱',
        artist: '某鼓谱UP主',
        durationMs: 253_000,
        pluginId: BILI,
      },
    );
    expect(scoreVideo.derivative).toBe(true);
    expect(scoreVideo.verdict).toBe('review');
  });

  it('查询本身就要翻唱版本时不拦截', () => {
    const result = evaluate(
      { title: '晴天 (翻唱版)', artist: '周杰伦', durationMs: 269_000 },
      {
        title: '晴天',
        sourceTitle: '晴天 翻唱',
        artist: '周杰伦',
        durationMs: 269_000,
        pluginId: BILI,
      },
    );
    expect(result.derivative).toBe(false);
  });
});

describe('v0.87 歌名核心：单字歌名与平台装饰不再误杀', () => {
  it('《环》单字歌名：候选「薛之谦 环」去掉歌手名后完全相等', () => {
    const queryCores = titleCoreVariants('环');
    const candCores = titleCoreVariants('薛之谦 环', ['薛之谦']);
    const identity = titleIdentity(queryCores, candCores);
    expect(identity.strong).toBe(true);
    expect(identity.sim).toBe(1);

    const result = evaluate(
      { title: '环', artist: '薛之谦', durationMs: 245_000 },
      {
        title: '薛之谦 环',
        sourceTitle: '薛之谦《环》官方MV 4K',
        artist: '搬运工',
        durationMs: 246_000,
        pluginId: BILI,
      },
    );
    expect(result.titleStrong).toBe(true);
    expect(result.verdict).toBe('auto');
  });

  it('单字歌名不接受包含匹配：环 不会命中 环游记', () => {
    const identity = titleIdentity(
      titleCoreVariants('环'),
      titleCoreVariants('环游记'),
    );
    expect(identity.strong).toBe(false);
    expect(identity.sim).toBe(0);
  });

  it('装饰词剥离：《晴天》官方MV 4K无损 与 晴天 核心相等', () => {
    const cores = titleCoreVariants('【无损】周杰伦《晴天》官方MV 4K', ['周杰伦']);
    expect(cores).toContain('晴天');
  });

  it('「歌手 - 歌名」标题按分隔符拆段后核心相等', () => {
    const cores = titleCoreVariants('周杰伦 - 晴天');
    expect(cores).toContain('晴天');
  });

  it('标题相似度达到强阈值仍可进入候选，但不算强证据', () => {
    const result = evaluate(
      { title: '晴天', artist: '周杰伦', durationMs: 269_000 },
      {
        title: '晴天 吉他弹唱',
        artist: '周杰伦',
        durationMs: 269_000,
        pluginId: BILI,
      },
    );
    expect(result.titleSim).toBeGreaterThanOrEqual(TITLE_STRONG_SIM);
    expect(result.verdict).toBe('review');
  });
});

describe('v0.87 时长：红线不放宽，5~45 秒开 near-miss 复检通道', () => {
  it('差 8 秒的同曲 → near-miss review，不自动播放', () => {
    const result = evaluate(
      { title: '我终于成了别人的女人', artist: '薛之谦', durationMs: 306_000 },
      {
        title: '我终于成了别人的女人',
        artist: '薛之谦',
        durationMs: 298_000,
        pluginId: BILI,
      },
    );
    expect(result.nearMiss).toBe(true);
    expect(result.verdict).toBe('review');
    expect(result.hardFails).toEqual([]);
  });

  it('差 36 秒仍在 near-miss 窗内，差 60 秒直接 reject', () => {
    const within = evaluate(
      { title: '你过得好吗', artist: '薛之谦', durationMs: 265_000 },
      { title: '你过得好吗', artist: '薛之谦', durationMs: 301_000, pluginId: BILI },
    );
    expect(within.nearMiss).toBe(true);
    expect(within.verdict).toBe('review');
    const outside = evaluate(
      { title: '你过得好吗', artist: '薛之谦', durationMs: 265_000 },
      { title: '你过得好吗', artist: '薛之谦', durationMs: 325_000, pluginId: BILI },
    );
    expect(outside.hardFails).toContain('duration');
    expect(outside.verdict).toBe('reject');
  });

  it('near-miss 还要求歌名与歌手成立：歌名不沾边不享受复检', () => {
    const result = evaluate(
      { title: '晴天', artist: '周杰伦', durationMs: 269_000 },
      { title: '晴天', artist: '别人', durationMs: 255_000, pluginId: KUWO },
    );
    expect(result.nearMiss).toBe(false);
    expect(result.verdict).toBe('reject');
  });
});

describe('v0.87 判定与排序：auto 压过 review，分数不再放行', () => {
  it('同一查询：脏候选分数再高也排在 auto 候选之后', () => {
    const result = matchSharedSong(
      { title: '晴天', artist: '周杰伦', durationMs: 269_000 },
      [
        {
          title: '晴天',
          sourceTitle: '晴天 翻唱',
          artist: '周杰伦',
          durationMs: 269_000,
          pluginId: BILI,
        },
        {
          title: '晴天',
          artist: '周杰伦',
          durationMs: 269_500,
          pluginId: KUWO,
        },
      ],
    );
    expect(result.status).toBe('auto');
    expect(result.ranked[0].verdict).toBe('auto');
    expect(result.ranked[1].verdict).toBe('review');
  });

  it('全是 review 候选时状态为 review，绝不自动导入', () => {
    const result = matchSharedSong(
      { title: '晴天', artist: '周杰伦', durationMs: 269_000 },
      [
        {
          title: '晴天',
          sourceTitle: '晴天 翻唱',
          artist: '周杰伦',
          durationMs: 269_000,
        },
      ],
    );
    expect(result.status).toBe('review');
    expect(result.best?.artist).toBe('周杰伦');
  });

  it('全部硬失败时状态为 none 且不返回 best', () => {
    const result = matchSharedSong(
      { title: '晴天', artist: '周杰伦', durationMs: 269_000 },
      [{ title: '晴天', artist: '翻唱者', durationMs: 269_000, pluginId: KUWO }],
    );
    expect(result.status).toBe('none');
    expect(result.best).toBeNull();
  });
});
