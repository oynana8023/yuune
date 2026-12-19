import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { BackHandler } from 'react-native';

export type TabName = 'music' | 'search' | 'me';

export type Route =
  | { name: 'library' }
  | { name: 'player' }
  | { name: 'settings' }
  | { name: 'plugins' }
  | { name: 'recap' }
  | { name: 'playlist'; playlistId: string }
  | {
      name: 'collection';
      kind: 'album' | 'artist' | 'favorites' | 'recent';
      value?: string;
    };

interface NavigationContextValue {
  tab: TabName;
  stack: Route[];
  current: Route | null;
  setTab: (tab: TabName) => void;
  push: (route: Route) => void;
  pop: () => void;
}

const NavigationContext = createContext<NavigationContextValue | null>(null);

export function NavigationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [tab, setTabState] = useState<TabName>('music');
  const [stack, setStack] = useState<Route[]>([]);

  const setTab = useCallback((next: TabName) => {
    setStack([]);
    setTabState(next);
  }, []);

  const push = useCallback((route: Route) => {
    setStack(prev => [...prev, route]);
  }, []);

  const pop = useCallback(() => {
    setStack(prev => prev.slice(0, -1));
  }, []);

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        if (stack.length > 0) {
          pop();
          return true;
        }
        return false;
      },
    );
    return () => subscription.remove();
  }, [stack.length, pop]);

  const current = stack.length > 0 ? stack[stack.length - 1] : null;

  const value = useMemo<NavigationContextValue>(
    () => ({ tab, stack, current, setTab, push, pop }),
    [tab, stack, current, setTab, push, pop],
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
