import React from 'react';
import { Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { recordJsError } from '../../native/bridge';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

/**
 * 渲染期错误边界。
 *
 * 全局 ErrorUtils 只负责「记录」未捕获异常，无法阻止 React 在组件渲染抛错时
 * 卸载整棵组件树（表现为白屏）。这里在最外层兜住渲染错误：
 * 1. 把错误信息与栈帧写入原生崩溃日志，方便在「我的 → 崩溃日志」里定位；
 * 2. 显示可恢复的降级界面，提供「重试」而不是让用户面对白屏；
 * 3. 不吞掉异常详情，日志与界面都保留可读原因。
 */
export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || '未知错误',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    try {
      void recordJsError(
        error?.message || '渲染错误',
        [error?.stack, info?.componentStack].filter(Boolean).join('\n\n'),
      );
    } catch {
      // 记录失败不能影响降级界面展示
    }
  }

  private handleRetry = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }
    return (
      <SafeAreaView style={styles.root}>
        <View style={styles.card}>
          <Text style={styles.title}>界面出了点小问题</Text>
          <Text style={styles.body}>
            已记录本次错误信息，可点击下方按钮重试。若反复出现，可在「我的 → 崩溃日志」中查看并反馈。
          </Text>
          <Text style={styles.detail} numberOfLines={3}>
            {this.state.message}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="重试"
            onPress={this.handleRetry}
            style={({ pressed }) => [
              styles.button,
              pressed ? styles.buttonPressed : null,
            ]}
          >
            <Text style={styles.buttonText}>重试</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F6F1EC',
    paddingHorizontal: 28,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 24,
    alignItems: 'flex-start',
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: '#26211E',
    marginBottom: 10,
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
    color: '#7A726C',
    marginBottom: 12,
  },
  detail: {
    fontSize: 12,
    lineHeight: 18,
    color: '#A25B5B',
    marginBottom: 20,
  },
  button: {
    alignSelf: 'stretch',
    backgroundColor: '#8C4A4A',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  buttonPressed: {
    opacity: 0.85,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
});
