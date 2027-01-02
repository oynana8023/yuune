import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { floatingIcon } from '../floatingText';
import { haptic } from '../haptics';
import { hitSize } from '../tokens';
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
 * 统一的返回按钮：所有二级页（PageHeader、搜索、合集等）共用同一个尺寸与按压反馈。
 * 透明悬浮，不铺圆形底色容器，仅靠图标柔光投影在背景插画上保持清晰。
 * 视觉尺寸 36/40，命中区通过 hitSlop 补足到设计系统的 44dp 最小触控标准（hitSize）。
 */
export function BackButton({
  onPress,
  label = '返回',
  compact = false,
}: BackButtonProps) {
  const { colors, mode } = useTheme();
  const size = compact ? 36 : 40;
  // 命中区补足：视觉尺寸 + hitSlop ≥ hitSize（44dp 最小触控标准）
  const slop = Math.max(0, Math.ceil((hitSize - size) / 2));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={slop}
      onPress={() => {
        haptic('light');
        onPress();
      }}
      style={({ pressed }) => [
        styles.root,
        {
          width: size,
          height: size,
          ...floatingIcon(mode),
          opacity: pressed ? 0.6 : 1,
          transform: [{ scale: pressed ? 0.94 : 1 }],
        },
      ]}
    >
      <Icon name="back" size={compact ? 19 : 20} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
