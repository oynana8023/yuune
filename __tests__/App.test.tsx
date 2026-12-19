import React from 'react';
import { Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';

test('renders brand name and slogan', async () => {
  let tree: ReactTestRenderer.ReactTestRenderer | undefined;

  await ReactTestRenderer.act(() => {
    tree = ReactTestRenderer.create(<App />);
  });

  const texts = tree!
    .root.findAllByType(Text)
    .map(node => node.props.children);

  expect(texts).toContain('予音');
  expect(texts).toContain('YUUNE');
  expect(texts).toContain('你喜欢音乐，我喜欢你~');
});
