import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { radius, space } from '../tokens';
import { useTheme } from '../theme';

interface PrimaryButtonProps {
  label: string;
  onPress: () => void;
  variant?: 'solid' | 'ghost' | 'soft';
  disabled?: boolean;
  compact?: boolean;
}

export function PrimaryButton({
  label,
  onPress,
  variant = 'solid',
  disabled = false,
  compact = false,
}: PrimaryButtonProps) {
  const { colors } = useTheme();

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
        {
          backgroundColor:
            variant === 'ghost' ? 'transparent' : backgroundColor,
          borderColor: variant === 'ghost' ? colors.border : backgroundColor,
          opacity: disabled ? 0.45 : pressed ? 0.78 : 1,
        },
      ]}
    >
      <Text
        style={[
          styles.label,
          compact ? styles.compactLabel : null,
          { color: textColor },
        ]}
      >
        {label}
      </Text>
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
    paddingVertical: 12,
    paddingHorizontal: space[20],
    borderWidth: StyleSheet.hairlineWidth,
  },
  compact: {
    paddingVertical: 8,
    paddingHorizontal: space[16],
    borderWidth: StyleSheet.hairlineWidth,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  compactLabel: {
    fontSize: 12,
  },
});
