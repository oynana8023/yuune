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
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  icon = 'music',
}: EmptyStateProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.root}>
      <View
        style={[
          styles.orbOuter,
          { backgroundColor: withAlpha(colors.accent, 0.07) },
        ]}
      >
        <View style={[styles.orbMid, { backgroundColor: colors.accentSoft }]}>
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
            <Icon name={icon} size={22} color={colors.accent} />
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
    width: 104,
    height: 104,
    borderRadius: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space[20],
  },
  orbMid: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbInner: {
    width: 48,
    height: 48,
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
