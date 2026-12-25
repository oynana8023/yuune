import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';

jest.mock('react-native-safe-area-context', () => {
  const inset = { top: 0, right: 0, bottom: 0, left: 0 };

  function SafeAreaProvider({ children }: { children: React.ReactNode }) {
    return children;
  }

  return {
    SafeAreaProvider,
    useSafeAreaInsets: () => inset,
  };
});

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise<void>(resolve => {
    setTimeout(resolve, 0);
  });
}

test('renders app shell with brand, tabs and library entry', async () => {
  let tree: ReactTestRenderer.ReactTestRenderer | undefined;

  try {
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(<App />);
      await flush();
    });

    const rendered = JSON.stringify(tree!.toJSON());

    expect(rendered).toContain('予音');
    expect(rendered).toContain('音乐');
    expect(rendered).toContain('搜索');
    expect(rendered).toContain('我的');
    expect(rendered).toContain('本地曲库');
  } finally {
    // 卸载以触发主题粒子动画的 cleanup，避免定时器在 Jest 环境销毁后继续触发。
    await ReactTestRenderer.act(async () => {
      tree?.unmount();
      await flush();
    });
  }
});
