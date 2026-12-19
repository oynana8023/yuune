import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radius, space } from '../tokens';
import { useTheme } from '../theme';
import { BottomSheet } from './BottomSheet';

export interface SheetAction {
  label: string;
  hint?: string;
  danger?: boolean;
  onPress: () => void;
}

interface ActionSheetProps {
  visible: boolean;
  title?: string;
  actions: SheetAction[];
  onClose: () => void;
}

export function ActionSheet({
  visible,
  title,
  actions,
  onClose,
}: ActionSheetProps) {
  const { colors } = useTheme();
  return (
    <BottomSheet visible={visible} title={title} onClose={onClose}>
      <View>
        {actions.map((action, index) => (
          <Pressable
            key={`${action.label}-${index}`}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            onPress={() => {
              onClose();
              action.onPress();
            }}
            style={({ pressed }) => [
              styles.row,
              {
                borderTopColor: colors.border,
                borderTopWidth: index === 0 ? 0 : StyleSheet.hairlineWidth,
                backgroundColor: pressed ? colors.surfaceAlt : 'transparent',
                opacity: pressed ? 0.75 : 1,
              },
            ]}
          >
            <Text
              style={[
                styles.label,
                {
                  color: action.danger ? colors.danger : colors.text,
                  fontWeight: action.danger ? '600' : '500',
                },
              ]}
            >
              {action.label}
            </Text>
            {action.hint ? (
              <Text style={[styles.hint, { color: colors.textMuted }]}>
                {action.hint}
              </Text>
            ) : null}
          </Pressable>
        ))}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space[16],
    paddingHorizontal: space[8],
    borderRadius: radius[16],
    minHeight: 52,
  },
  label: {
    fontSize: 15,
  },
  hint: {
    fontSize: 12,
    marginLeft: space[12],
  },
});
