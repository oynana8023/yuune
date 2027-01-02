import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { BackHandler } from 'react-native';
import type { Track } from '../../core/types';

export type TabName = 'music' | 'search' | 'me';

export type Route =
  | { name: 'library' }
  | { name: 'player' }
  | { name: 'settings' }
  | { name: 'about' }
  | { name: 'downloadManager' }
  | { name: 'plugins' }
  | { name: 'recap' }
  | { name: 'playlist'; playlistId: string }
  | {
      name: 'collection';
      kind: 'album' | 'artist' | 'favorites' | 'recent';
      value?: string;
    }
  | { name: 'lyricPicker' }
  | { name: 'search' }
  /** 链接导入：第三方分享链接 → 直接建歌单，播放时按需匹配音源 */
  | { name: 'linkImport' }
  /** 音源合集二级页：展示合集内全部分P曲目 */
  | { name: 'sourceCollection'; track: Track; fromPlayer?: boolean };

interface NavigationContextValue {
  tab: TabName;
  stack: Route[];
  current: Route | null;
  setTab: (tab: TabName) => void;
  push: (route: Route) => void;
  pop: () => void;
  /** 从搜索页返回进入前的来源 tab */
  backFromSearch: () => void;
  /** 主页连按返回时的退出提示，交给 RootNavigator 的 Toast 显示 */
  exitHint: string | null;
  clearExitHint: () => void;
}

const NavigationContext = createContext<NavigationContextValue | null>(null);

const EXIT_HINT = '再返回一次退出予音';
const EXIT_GAP_MS = 2500;

/** 导航栈深度上限：超限后不再入栈（防御异常交互导致栈无限增长） */
const MAX_STACK_DEPTH = 12;

export function NavigationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [tab, setTabState] = useState<TabName>('music');
  // v0.90.0：每个 Tab 各自保留导航栈，切 Tab 不再清空页面历史
  const [stacks, setStacks] = useState<Record<TabName, Route[]>>({
    music: [],
    search: [],
    me: [],
  });
  const [exitHint, setExitHint] = useState<string | null>(null);
  const lastBackAt = useRef(0);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 记录进入搜索页前的来源 tab：从发现页进入搜索页，返回时应回到发现页
  const searchOriginRef = useRef<TabName>('music');

  const stack = stacks[tab];

  const clearHint = useCallback(() => {
    if (hintTimer.current) {
      clearTimeout(hintTimer.current);
      hintTimer.current = null;
    }
    lastBackAt.current = 0;
    setExitHint(null);
  }, []);

  const setTab = useCallback(
    (next: TabName) => {
      setTabState(prev => {
        // 进入搜索页：记住来源；这样从搜索页返回能回到进入前的页面
        if (next === 'search' && prev !== 'search') {
          searchOriginRef.current = prev;
        }
        return next;
      });
      clearHint();
    },
    [clearHint],
  );

  const push = useCallback(
    (route: Route) => {
      setStacks(prev => {
        const current = prev[tab];
        // 连续重复路由去重 + 深度上限
        const top = current[current.length - 1];
        if (top && JSON.stringify(top) === JSON.stringify(route)) {
          return prev;
        }
        if (current.length >= MAX_STACK_DEPTH) {
          return prev;
        }
        return { ...prev, [tab]: [...current, route] };
      });
      clearHint();
    },
    [tab, clearHint],
  );

  const pop = useCallback(() => {
    setStacks(prev => ({ ...prev, [tab]: prev[tab].slice(0, -1) }));
    clearHint();
  }, [tab, clearHint]);

  const backFromSearch = useCallback(() => {
    setStacks(prev => ({ ...prev, search: [] }));
    setTabState(searchOriginRef.current);
    clearHint();
  }, [clearHint]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        // 有子页面：先返回上一页，不触发退出
        if (stack.length > 0) {
          pop();
          return true;
        }
        // 搜索页：返回到进入前的来源 tab（发现页），而不是退出应用
        if (tab === 'search') {
          backFromSearch();
          return true;
        }
        // 主页（含横屏）：第一次返回给提示，2.5 秒内第二次才真正退出
        const now = Date.now();
        if (now - lastBackAt.current < EXIT_GAP_MS) {
          if (hintTimer.current) {
            clearTimeout(hintTimer.current);
            hintTimer.current = null;
          }
          BackHandler.exitApp();
          return true;
        }
        lastBackAt.current = now;
        setExitHint(EXIT_HINT);
        if (hintTimer.current) {
          clearTimeout(hintTimer.current);
        }
        hintTimer.current = setTimeout(() => {
          setExitHint(null);
          lastBackAt.current = 0;
          hintTimer.current = null;
        }, EXIT_GAP_MS);
        return true;
      },
    );
    return () => {
      subscription.remove();
      if (hintTimer.current) {
        clearTimeout(hintTimer.current);
        hintTimer.current = null;
      }
    };
  }, [stack.length, tab, pop, backFromSearch]);

  const current = stack.length > 0 ? stack[stack.length - 1] : null;

  const value = useMemo<NavigationContextValue>(
    () => ({
      tab,
      stack,
      current,
      setTab,
      push,
      pop,
      backFromSearch,
      exitHint,
      clearExitHint: clearHint,
    }),
    [tab, stack, current, setTab, push, pop, backFromSearch, exitHint, clearHint],
  );

  return (
    <NavigationContext.Provider value={value}>
      {children}
    </NavigationContext.Provider>
  );
}

export function useNavigation(): NavigationContextValue {
  const context = useContext(NavigationContext);
  if (!context) {
    throw new Error('useNavigation 必须在 NavigationProvider 内使用');
  }
  return context;
}
