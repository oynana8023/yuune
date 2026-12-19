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

test('renders brand name and slogan', async () => {
  let tree: ReactTestRenderer.ReactTestRenderer | undefined;

  await ReactTestRenderer.act(() => {
    tree = ReactTestRenderer.create(<App />);
  });

  const rendered = JSON.stringify(tree!.toJSON());

  expect(rendered).toContain('予音');
  expect(rendered).toContain('YUUNE');
  expect(rendered).toContain('你喜欢音乐，我喜欢你~');
});
