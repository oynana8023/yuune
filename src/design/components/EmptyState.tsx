import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { radius, space } from '../tokens';
import { useTheme } from '../theme';
import { PrimaryButton } from './PrimaryButton';

interface EmptyStateProps {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.root}>
      <View
        style={[
          styles.orb,
          { backgroundColor: colors.accentSoft, borderColor: colors.border },
        ]}
      />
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
  orb: {
    width: 56,
    height: 56,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: space[16],
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  description: {
    marginTop: space[8],
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
  },
  action: {
    marginTop: space[20],
  },
});
