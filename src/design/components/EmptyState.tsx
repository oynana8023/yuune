import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { withAlpha } from '../color';
import { radius, space } from '../tokens';
import { useTheme } from '../theme';
import { Icon, type IconName } from './Icon';
import { PrimaryButton } from './PrimaryButton';

interface EmptyStateProps {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: IconName;
  /** 错误态用 danger 色调，普通空态沿用主题 accent */
  tone?: 'accent' | 'danger';
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  icon = 'music',
  tone = 'accent',
}: EmptyStateProps) {
  const { colors } = useTheme();
  // 个别测试环境的历史 mock 可能没有 danger，这里兜底回退到主题色
  const danger = colors.danger ?? colors.accent;
  const ink = tone === 'danger' ? danger : colors.accent;
  const soft = tone === 'danger' ? withAlpha(danger, 0.14) : colors.accentSoft;
  return (
    <View style={styles.root}>
      <View
        style={[styles.orbOuter, { backgroundColor: withAlpha(ink, 0.07) }]}
      >
        <View style={[styles.orbMid, { backgroundColor: soft }]}>
          <View
            style={[
              styles.orbInner,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                shadowColor: colors.shadow,
              },
            ]}
          >
            <Icon name={icon} size={20} color={ink} />
          </View>
        </View>
      </View>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      {description ? (
        <Text style={[styles.description, { color: colors.textMuted }]}>
          {description}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <View style={styles.action}>
          <PrimaryButton label={actionLabel} onPress={onAction} compact />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    paddingVertical: space[32],
    paddingHorizontal: space[24],
  },
  orbOuter: {
    width: 92,
    height: 92,
    borderRadius: 46,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space[20],
  },
  orbMid: {
    width: 66,
    height: 66,
    borderRadius: 33,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbInner: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 4,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  description: {
    marginTop: space[8],
    fontSize: 13,
    lineHeight: 21,
    textAlign: 'center',
  },
  action: {
    marginTop: space[20],
  },
});
