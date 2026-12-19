import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { space } from '../tokens';
import { useTheme } from '../theme';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  onBack: () => void;
  right?: React.ReactNode;
}

export function PageHeader({ title, subtitle, onBack, right }: PageHeaderProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.root}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="返回"
        hitSlop={8}
        onPress={onBack}
        style={styles.back}
      >
        <Text style={[styles.backText, { color: colors.text }]}>‹</Text>
      </Pressable>
      <View style={styles.titleCol}>
        <Text
          numberOfLines={1}
          style={[styles.title, { color: colors.text }]}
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
    minHeight: 52,
  },
  back: {
    width: 40,
    height: 44,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  backText: {
    fontSize: 32,
    lineHeight: 34,
    fontWeight: '300',
  },
  titleCol: {
    flex: 1,
    marginLeft: space[4],
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
  },
  subtitle: {
    marginTop: 2,
    fontSize: 12,
  },
  right: {
    minWidth: 40,
    alignItems: 'flex-end',
  },
});
