import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radius, space } from '../tokens';
import { useTheme } from '../theme';
import { Icon, type IconName } from './Icon';

interface PrimaryButtonProps {
  label: string;
  onPress: () => void;
  variant?: 'solid' | 'ghost' | 'soft';
  disabled?: boolean;
  compact?: boolean;
  icon?: IconName;
}

export function PrimaryButton({
  label,
  onPress,
  variant = 'solid',
  disabled = false,
  compact = false,
  icon,
}: PrimaryButtonProps) {
  const { colors, mode } = useTheme();

  const backgroundColor =
    variant === 'solid'
      ? colors.accent
      : variant === 'soft'
      ? colors.accentSoft
      : 'transparent';

  const textColor =
    variant === 'solid'
      ? colors.onAccent
      : variant === 'soft'
      ? colors.accent
      : colors.text;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        compact ? styles.compact : styles.regular,
        variant === 'ghost' ? styles.ghostBorder : null,
        {
          backgroundColor,
          borderColor:
            variant === 'ghost' ? colors.borderStrong : 'transparent',
          opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
          transform: [{ scale: pressed && !disabled ? 0.97 : 1 }],
          shadowColor: variant === 'solid' ? colors.accent : colors.shadow,
          shadowOpacity:
            variant === 'solid' ? (mode === 'dark' ? 0.4 : 0.32) : 0.08,
          shadowRadius: variant === 'solid' ? 12 : 6,
          shadowOffset: { width: 0, height: variant === 'solid' ? 6 : 3 },
          elevation: variant === 'solid' ? 6 : 2,
        },
      ]}
    >
      <View style={styles.content}>
        {icon ? (
          <Icon name={icon} size={compact ? 14 : 16} color={textColor} />
        ) : null}
        <Text
          style={[
            styles.label,
            compact ? styles.compactLabel : null,
            { color: textColor },
          ]}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
  },
  regular: {
    paddingVertical: 13,
    paddingHorizontal: space[24],
    borderWidth: StyleSheet.hairlineWidth,
  },
  compact: {
    paddingVertical: 9,
    paddingHorizontal: space[16],
    borderWidth: StyleSheet.hairlineWidth,
  },
  ghostBorder: {
    backgroundColor: 'transparent',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[6],
  },
  label: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  compactLabel: {
    fontSize: 12,
  },
});
