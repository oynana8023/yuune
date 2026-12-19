import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radius, space } from '../tokens';
import { useTheme } from '../theme';
import { Icon } from './Icon';

interface ToastProps {
  message: string | null;
  onDismiss: () => void;
  bottomOffset?: number;
}

export function Toast({ message, onDismiss, bottomOffset = 120 }: ToastProps) {
  const { colors } = useTheme();
  if (!message) {
    return null;
  }
  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { bottom: bottomOffset }]}
    >
      <Pressable
        accessibilityRole="alert"
        accessibilityLabel={message}
        onPress={onDismiss}
        style={[
          styles.pill,
          {
            backgroundColor: colors.text,
            shadowColor: colors.shadow,
          },
        ]}
      >
        <Icon name="check" size={14} color={colors.background} />
        <Text style={[styles.text, { color: colors.background }]}>
          {message}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: space[24],
  },
  pill: {
    maxWidth: 360,
    borderRadius: radius.full,
    paddingVertical: space[12],
    paddingHorizontal: space[16],
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[8],
    shadowOpacity: 0.28,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  text: {
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
  },
});
