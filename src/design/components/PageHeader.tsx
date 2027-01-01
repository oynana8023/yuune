import React from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { floatingText } from '../floatingText';
import { space } from '../tokens';
import { useTheme } from '../theme';
import { BackButton } from './BackButton';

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
  const textGlow = floatingText(mode);
  const { width, height } = useWindowDimensions();
  const landscapeCompact = width > height && height < 520;
  return (
    <View
      style={[
        styles.root,
        landscapeCompact ? { minHeight: 48, paddingVertical: 4 } : null,
      ]}
    >
      <BackButton onPress={onBack} compact={landscapeCompact} />
      <View style={styles.titleCol}>
        <Text
          numberOfLines={1}
          style={[
            styles.title,
            landscapeCompact ? { fontSize: 18 } : null,
            textGlow,
            { color: colors.text },
          ]}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            numberOfLines={1}
            style={[styles.subtitle, textGlow, { color: colors.textMuted }]}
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
    fontSize: 13,
  },
  right: {
    minWidth: 40,
    alignItems: 'flex-end',
  },
});
