import type { UnifiedSearchResult } from '../../core/search/searchAll';

/** 跨页面保留最近一次搜索（进入播放页 / 切换 Tab 返回后不丢失输入与结果）。 */
export const searchCache: {
  query: string;
  result: UnifiedSearchResult | null;
} = {
  query: '',
  result: null,
};

/** 清空本地数据时一并重置搜索会话缓存。 */
export function clearSearchCache(): void {
  searchCache.query = '';
  searchCache.result = null;
}
