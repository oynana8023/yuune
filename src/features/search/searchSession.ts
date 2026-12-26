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
