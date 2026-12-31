import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { haptic } from '../haptics';
import { radius } from '../tokens';
import { useTheme } from '../theme';
import { Icon } from './Icon';

interface BackButtonProps {
  onPress: () => void;
  /** 无障碍标签，默认「返回」 */
  label?: string;
  /** 横屏紧凑高度时使用更小的 36 尺寸 */
  compact?: boolean;
}

/**
 * 统一的返回按钮：所有二级页（PageHeader、搜索、合集等）共用同一个尺寸、
 * 圆角、阴影与按压反馈，避免同一功能在不同页面出现三种长相。
 */
export function BackButton({
  onPress,
  label = '返回',
  compact = false,
}: BackButtonProps) {
  const { colors, mode } = useTheme();
  const size = compact ? 36 : 40;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={() => {
        haptic('light');
        onPress();
      }}
      style={({ pressed }) => [
        styles.root,
        {
          width: size,
          height: size,
          backgroundColor: colors.surface,
          borderColor: colors.border,
          shadowColor: colors.shadow,
          shadowOpacity: mode === 'dark' ? 0.35 : 0.08,
          opacity: pressed ? 0.86 : 1,
          transform: [{ scale: pressed ? 0.94 : 1 }],
        },
      ]}
    >
      <Icon name="back" size={compact ? 17 : 18} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
});
