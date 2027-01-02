import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaView, StyleSheet } from 'react-native';
import { ErrorBoundary } from '../src/design/components/ErrorBoundary';

const mockRecordJsError = jest.fn(async (_message: string, _stack: string) => {});

jest.mock('../src/native/bridge', () => ({
  recordJsError: (message: string, stack: string) =>
    mockRecordJsError(message, stack),
}));

function allText(node: unknown): string {
  if (node == null) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(allText).join(' ');
  if (typeof node === 'object' && 'children' in node) {
    return allText((node as { children?: unknown }).children);
  }
  return '';
}

describe('渲染期错误边界', () => {
  beforeEach(() => {
    mockRecordJsError.mockClear();
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('子组件抛错时显示可恢复界面并记录错误，而不是整页白屏', () => {
    let shouldThrow = true;
    function Fragile() {
      if (shouldThrow) {
        throw new Error('渲染炸了');
      }
      return <></>;
    }

    let renderer!: ReactTestRenderer.ReactTestRenderer;
    ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <ErrorBoundary mode="light">
          <Fragile />
        </ErrorBoundary>,
      );
    });

    expect(allText(renderer.toJSON())).toContain('界面出了点小问题');
    expect(allText(renderer.toJSON())).toContain('渲染炸了');
    expect(mockRecordJsError).toHaveBeenCalledWith(
      '渲染炸了',
      expect.stringContaining('Error: 渲染炸了'),
    );

    shouldThrow = false;
    const retry = renderer.root.findByProps({ accessibilityLabel: '重试' });
    ReactTestRenderer.act(() => {
      retry.props.onPress();
    });
    expect(allText(renderer.toJSON())).not.toContain('界面出了点小问题');
  });

  it('降级页配色跟随系统深浅，深色模式不再突兀变白', () => {
    function Fragile(): React.ReactElement {
      throw new Error('深色崩溃');
    }

    const lightStyle = (() => {
      let renderer!: ReactTestRenderer.ReactTestRenderer;
      ReactTestRenderer.act(() => {
        renderer = ReactTestRenderer.create(
          <ErrorBoundary mode="light">
            <Fragile />
          </ErrorBoundary>,
        );
      });
      return renderer.root.findByType(SafeAreaView).props.style;
    })();
    const darkStyle = (() => {
      let renderer!: ReactTestRenderer.ReactTestRenderer;
      ReactTestRenderer.act(() => {
        renderer = ReactTestRenderer.create(
          <ErrorBoundary mode="dark">
            <Fragile />
          </ErrorBoundary>,
        );
      });
      return renderer.root.findByType(SafeAreaView).props.style;
    })();

    const flatLight = StyleSheet.flatten(lightStyle);
    const flatDark = StyleSheet.flatten(darkStyle);
    // 浅色降级页保持米白底，深色降级页用主题深底（不再是硬编码浅色）
    expect(flatLight.backgroundColor).toBe('#F6F1EC');
    expect(flatDark.backgroundColor).toBe('#12100E');
  });
});
