import type { UnifiedSearchResult } from '../../core/search/searchAll';

/** 首屏展示条数与每次下滑追加的条数。 */
export const SEARCH_INITIAL_VISIBLE = 45;
export const SEARCH_LOAD_STEP = 30;
export const SEARCH_MAX_PAGES = 4;

/**
 * 跨页面保留最近一次搜索（进入播放页 / 切换 Tab 返回后不丢失输入、结果与滚动位置）。
 * 返回搜索页时不再重新搜索、也不把滚动位置重置回顶部。
 */
export const searchCache: {
  query: string;
  result: UnifiedSearchResult | null;
  page: number;
  visibleLimit: number;
  ended: boolean;
  scrollOffset: number;
} = {
  query: '',
  result: null,
  page: 1,
  visibleLimit: SEARCH_INITIAL_VISIBLE,
  ended: false,
  scrollOffset: 0,
};

/** 清空本地数据时一并重置搜索会话缓存。 */
export function clearSearchCache(): void {
  searchCache.query = '';
  searchCache.result = null;
  searchCache.page = 1;
  searchCache.visibleLimit = SEARCH_INITIAL_VISIBLE;
  searchCache.ended = false;
  searchCache.scrollOffset = 0;
}

/**
 * 从播放页等外部入口发起搜索：写入会话缓存后切到搜索 Tab，
 * 搜索页重新挂载时直接以该关键词搜索（如点击歌手名查看其全部歌曲）。
 */
export function startSearch(query: string): void {
  searchCache.query = query.trim();
  searchCache.result = null;
  searchCache.page = 1;
  searchCache.visibleLimit = SEARCH_INITIAL_VISIBLE;
  searchCache.ended = false;
  searchCache.scrollOffset = 0;
}

/* ---------------- 搜索失败分类（v0.90.0） ---------------- */

/**
 * 把单个音源的报错归类为用户能看懂的提示。
 * 报错文本来自插件与网络层，格式不可控，这里按关键词匹配分类：
 * - network：网络不可达 / 超时 / DNS；
 * - rateLimited：音源风控或限流（如连续大量请求后返回空或 4xx）；
 * - source：音源插件自身异常（脚本错误、解析失败）。
 */
export type SearchFailureKind = 'network' | 'rateLimited' | 'source';

export function describeSourceFailure(rawError: string | null | undefined): {
  kind: SearchFailureKind;
  message: string;
} {
  const text = String(rawError ?? '').trim();
  const compact = text.toLowerCase();
  if (
    /timeout|timed?\s?out|econnrefused|enotfound|network|offline|unreachable|socket|连接|超时|网络/.test(
      compact,
    )
  ) {
    return {
      kind: 'network',
      message: '网络不可用或连接超时，请检查网络后重试',
    };
  }
  if (
    /403|412|429|rate|limit|风控|频繁|too many|blocked|forbidden|暂时繁忙|稍后再试|请求被拦截|触发限流/.test(
      compact,
    )
  ) {
    return {
      kind: 'rateLimited',
      message: '音源暂时限制了请求频率（风控），稍等片刻或减少连续搜索即可恢复',
    };
  }
  return {
    kind: 'source',
    message:
      text && text.length <= 60
        ? `音源返回异常：${text}`
        : '音源插件异常，可尝试换源或在「我的 → 音源插件」停用该源',
  };
}

export interface SearchOutcome {
  /** noResult：有源成功但没结果；allFailed：全部音源失败；ok：有结果 */
  kind: 'noResult' | 'allFailed' | 'ok';
  message: string;
}

/**
 * 汇总一次搜索的整体结果：把「真的没有这首歌」与「音源都挂了」区分开，
 * 避免把服务波动误报成「没有找到相关音乐」。
 */
export function classifySearchOutcome(
  groups: { error?: string | null; tracks: unknown[] }[],
  localCount: number,
): SearchOutcome {
  const failedCount = groups.filter(group => Boolean(group.error)).length;
  const succeeded =
    localCount > 0 ||
    groups.some(group => !group.error && group.tracks.length > 0);
  if (succeeded) {
    return { kind: 'ok', message: '' };
  }
  if (groups.length > 0 && failedCount === groups.length) {
    const first = describeSourceFailure(groups[0].error);
    return {
      kind: 'allFailed',
      message:
        first.kind === 'network'
          ? '所有音源都无法访问：可能是网络不可用，检查网络后重试'
          : '所有音源本次搜索都失败了：可能是音源暂时不可用或被限流，稍后重试',
    };
  }
  return {
    kind: 'noResult',
    message: '没有找到相关音乐：可换关键词，或到「我的 → 音源插件」启用更多音源',
  };
}
