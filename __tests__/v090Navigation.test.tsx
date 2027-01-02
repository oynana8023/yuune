import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Pressable, Text, View } from 'react-native';

import {
  NavigationProvider,
  useNavigation,
} from '../src/features/navigation/NavigationProvider';

/* NavigationProvider：Tab 栈隔离、连续重复路由去重、深度上限（行为测试） */

function Host() {
  const nav = useNavigation();
  const info = JSON.stringify({
    tab: nav.tab,
    depth: nav.stack.length,
    top: nav.current?.name ?? null,
  });
  return (
    <View>
      <Text testID="info">{info}</Text>
      <Pressable
        testID="push-playlist"
        onPress={() => nav.push({ name: 'playlist', playlistId: 'p1' })}
      />
      <Pressable
        testID="push-settings"
        onPress={() => nav.push({ name: 'settings' })}
      />
      <Pressable testID="pop" onPress={() => nav.pop()} />
      <Pressable testID="tab-search" onPress={() => nav.setTab('search')} />
      <Pressable testID="tab-music" onPress={() => nav.setTab('music')} />
    </View>
  );
}

function readInfo(renderer: ReactTestRenderer.ReactTestRenderer) {
  return JSON.parse(
    renderer.root.findByProps({ testID: 'info' }).props.children as string,
  ) as { tab: string; depth: number; top: string | null };
}

function press(renderer: ReactTestRenderer.ReactTestRenderer, id: string) {
  ReactTestRenderer.act(() => {
    renderer.root.findByProps({ testID: id }).props.onPress();
  });
}

describe('v0.90.0 导航栈：按 Tab 隔离与防重复入栈', () => {
  it('切 Tab 不清空原 Tab 的导航栈，切回后原页面还在', () => {
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <NavigationProvider>
          <Host />
        </NavigationProvider>,
      );
    });

    press(renderer, 'push-playlist');
    expect(readInfo(renderer)).toEqual({
      tab: 'music',
      depth: 1,
      top: 'playlist',
    });

    // 切到搜索再切回：音乐 Tab 的 playlist 页应保留（旧实现会被清空）
    press(renderer, 'tab-search');
    expect(readInfo(renderer)).toEqual({
      tab: 'search',
      depth: 0,
      top: null,
    });
    press(renderer, 'tab-music');
    expect(readInfo(renderer)).toEqual({
      tab: 'music',
      depth: 1,
      top: 'playlist',
    });
  });

  it('连续 push 相同路由会去重，返回键逐层弹出', () => {
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <NavigationProvider>
          <Host />
        </NavigationProvider>,
      );
    });

    press(renderer, 'push-playlist');
    press(renderer, 'push-playlist');
    // 相同 playlistId 不重复入栈
    expect(readInfo(renderer).depth).toBe(1);

    press(renderer, 'push-settings');
    expect(readInfo(renderer)).toEqual({
      tab: 'music',
      depth: 2,
      top: 'settings',
    });
    press(renderer, 'pop');
    expect(readInfo(renderer).top).toBe('playlist');
    press(renderer, 'pop');
    expect(readInfo(renderer).top).toBeNull();
  });
});
