import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radius, space } from '../tokens';
import { useTheme } from '../theme';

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
        style={[styles.pill, { backgroundColor: colors.text }]}
      >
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
    paddingVertical: space[8],
    paddingHorizontal: space[16],
  },
  text: {
    fontSize: 13,
    textAlign: 'center',
  },
});
