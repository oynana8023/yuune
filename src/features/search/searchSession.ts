import type { UnifiedSearchResult } from '../../core/search/searchAll';

/** 首屏展示条数与每次下滑追加的条数。 */
export const SEARCH_INITIAL_VISIBLE = 45;
export const SEARCH_LOAD_STEP = 30;
export const SEARCH_MAX_PAGES = 4;

/** 跨页面保留最近一次搜索（进入播放页 / 切换 Tab 返回后不丢失输入与结果）。 */
export const searchCache: {
  query: string;
  result: UnifiedSearchResult | null;
  page: number;
  visibleLimit: number;
} = {
  query: '',
  result: null,
  page: 1,
  visibleLimit: SEARCH_INITIAL_VISIBLE,
};

/** 清空本地数据时一并重置搜索会话缓存。 */
export function clearSearchCache(): void {
  searchCache.query = '';
  searchCache.result = null;
  searchCache.page = 1;
  searchCache.visibleLimit = SEARCH_INITIAL_VISIBLE;
}
