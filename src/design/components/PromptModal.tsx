import React, { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { radius, space } from '../tokens';
import { useTheme } from '../theme';
import { PrimaryButton } from './PrimaryButton';

interface PromptModalProps {
  visible: boolean;
  title: string;
  placeholder?: string;
  initialValue?: string;
  confirmLabel?: string;
  multiline?: boolean;
  onCancel: () => void;
  onConfirm: (value: string) => void;
}

export function PromptModal({
  visible,
  title,
  placeholder,
  initialValue = '',
  confirmLabel = '确定',
  multiline = false,
  onCancel,
  onConfirm,
}: PromptModalProps) {
  const { colors } = useTheme();
  const [value, setValue] = useState(initialValue);

  useEffect(() => {
    if (visible) {
      setValue(initialValue);
    }
  }, [visible, initialValue]);

  const handleConfirm = () => {
    const trimmed = value.trim();
    if (!trimmed) {
      return;
    }
    onConfirm(trimmed);
    onCancel();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onCancel}
    >
      <View style={styles.root}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]}
          onPress={onCancel}
        />
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
          <TextInput
            value={value}
            onChangeText={setValue}
            placeholder={placeholder}
            placeholderTextColor={colors.textMuted}
            autoFocus
            multiline={multiline}
            textAlignVertical={multiline ? 'top' : 'center'}
            style={[
              styles.input,
              multiline ? styles.inputMultiline : null,
              {
                backgroundColor: colors.surfaceAlt,
                color: colors.text,
                borderColor: colors.border,
              },
            ]}
          />
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="取消"
              onPress={onCancel}
              style={styles.cancel}
            >
              <Text style={[styles.cancelText, { color: colors.textMuted }]}>
                取消
              </Text>
            </Pressable>
            <PrimaryButton
              label={confirmLabel}
              onPress={handleConfirm}
              compact
              disabled={!value.trim()}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space[24],
  },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: radius[24],
    borderWidth: StyleSheet.hairlineWidth,
    padding: space[20],
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: space[16],
  },
  input: {
    borderRadius: radius[16],
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space[12],
    paddingVertical: space[12],
    fontSize: 14,
    minHeight: 46,
  },
  inputMultiline: {
    minHeight: 160,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: space[16],
    gap: space[12],
  },
  cancel: {
    paddingVertical: space[8],
    paddingHorizontal: space[12],
  },
  cancelText: {
    fontSize: 14,
  },
});
