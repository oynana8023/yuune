import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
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
  const { width, height } = useWindowDimensions();
  const landscapeCompact = width > height && height < 520;
  return (
    <View
      style={[
        styles.root,
        landscapeCompact ? { minHeight: 48, paddingVertical: 4 } : null,
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="返回"
        hitSlop={8}
        onPress={onBack}
        style={({ pressed }) => [
          styles.back,
          landscapeCompact ? { width: 36, height: 36 } : null,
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
        <Icon
          name="back"
          size={landscapeCompact ? 18 : 20}
          color={colors.text}
        />
      </Pressable>
      <View style={styles.titleCol}>
        <Text
          numberOfLines={1}
          style={[
            styles.title,
            landscapeCompact ? { fontSize: 18 } : null,
            { color: colors.text },
          ]}
        >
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
