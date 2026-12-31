import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { space } from '../tokens';
import { useTheme } from '../theme';
import { EmptyState } from './EmptyState';

interface LoadingStateProps {
  /** 说明文字，缺省为「正在加载…」 */
  label?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * 统一加载态：转圈 + 一行说明，居中铺满可用区域。
 * 各页面不再各写一套「转圈 + 小字」的临时布局。
 */
export function LoadingState({ label = '正在加载…', style }: LoadingStateProps) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      style={[styles.loading, style]}
    >
      <ActivityIndicator color={colors.accent} />
      <Text style={[styles.label, { color: colors.textMuted }]}>{label}</Text>
    </View>
  );
}

interface ErrorStateProps {
  title: string;
  description?: string;
  /** 操作按钮文案，缺省为「重试」 */
  actionLabel?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * 统一错误态：复用空态的视觉骨架并换成 danger 色调，
 * 默认带一个「重试」按钮，文案与留白和空态保持同一节奏。
 */
export function ErrorState({
  title,
  description,
  actionLabel = '重试',
  onAction,
  style,
}: ErrorStateProps) {
  return (
    <View style={[styles.error, style]}>
      <EmptyState
        icon="alert"
        tone="danger"
        title={title}
        description={description}
        actionLabel={actionLabel}
        onAction={onAction}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  loading: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: space[32],
    paddingHorizontal: space[24],
    gap: space[12],
  },
  label: {
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
  },
  error: {
    alignItems: 'stretch',
  },
});
