import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radius, space } from '../tokens';
import { useTheme } from '../theme';
import { Icon } from './Icon';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  onBack: () => void;
  right?: React.ReactNode;
}

export function PageHeader({
  title,
  subtitle,
  onBack,
  right,
}: PageHeaderProps) {
  const { colors, mode } = useTheme();
  return (
    <View style={styles.root}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="返回"
        hitSlop={8}
        onPress={onBack}
        style={({ pressed }) => [
          styles.back,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            shadowColor: colors.shadow,
            shadowOpacity: mode === 'dark' ? 0.35 : 0.08,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 4 },
            elevation: 3,
            transform: [{ scale: pressed ? 0.92 : 1 }],
          },
        ]}
      >
        <Icon name="back" size={20} color={colors.text} />
      </Pressable>
      <View style={styles.titleCol}>
        <Text numberOfLines={1} style={[styles.title, { color: colors.text }]}>
          {title}
        </Text>
        {subtitle ? (
          <Text
            numberOfLines={1}
            style={[styles.subtitle, { color: colors.textMuted }]}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={styles.right}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space[16],
    paddingVertical: space[8],
    minHeight: 60,
  },
  back: {
    width: 42,
    height: 42,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleCol: {
    flex: 1,
    marginLeft: space[12],
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  subtitle: {
    marginTop: 1,
    fontSize: 12,
  },
  right: {
    minWidth: 42,
    alignItems: 'flex-end',
  },
});
