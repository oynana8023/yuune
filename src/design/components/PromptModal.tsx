import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import type { TextInputProps } from 'react-native';
import { radius, space } from '../tokens';
import { useTheme } from '../theme';
import { PrimaryButton } from './PrimaryButton';

interface PromptModalProps {
  visible: boolean;
  title: string;
  placeholder?: string;
  hint?: string;
  initialValue?: string;
  confirmLabel?: string;
  multiline?: boolean;
  keyboardType?: TextInputProps['keyboardType'];
  /** 返回 false 时保持弹层打开（用于校验不通过）。 */
  onCancel: () => void;
  onConfirm: (value: string) => void | boolean;
}

export function PromptModal({
  visible,
  title,
  placeholder,
  hint,
  initialValue = '',
  confirmLabel = '确定',
  multiline = false,
  keyboardType,
  onCancel,
  onConfirm,
}: PromptModalProps) {
  const { colors, mode } = useTheme();
  const { width, height } = useWindowDimensions();
  const landscapeCompact = width > height && height < 520;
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
    const result = onConfirm(trimmed);
    if (result === false) {
      return;
    }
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
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.root}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="关闭弹窗"
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]}
          onPress={onCancel}
        />
        <View
          style={[
            styles.card,
            landscapeCompact ? { padding: space[14], maxHeight: '94%' } : null,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              shadowColor: colors.shadow,
              shadowOpacity: mode === 'dark' ? 0.5 : 0.18,
            },
          ]}
        >
          <ScrollView
            style={styles.cardScroll}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Text
              style={[
                styles.title,
                landscapeCompact
                  ? { fontSize: 16, marginBottom: space[10] }
                  : null,
                { color: colors.text },
              ]}
            >
              {title}
            </Text>
            <TextInput
              value={value}
              onChangeText={setValue}
              placeholder={placeholder}
              placeholderTextColor={colors.textMuted}
              autoFocus
              keyboardType={keyboardType}
              multiline={multiline}
              textAlignVertical={multiline ? 'top' : 'center'}
              style={[
                styles.input,
                multiline
                  ? [
                      styles.inputMultiline,
                      landscapeCompact
                        ? {
                            minHeight: Math.max(
                              72,
                              Math.min(120, height * 0.24),
                            ),
                          }
                        : null,
                    ]
                  : null,
                {
                  backgroundColor: colors.surfaceAlt,
                  color: colors.text,
                  borderColor: colors.border,
                },
              ]}
            />
            {hint ? (
              <Text style={[styles.hint, { color: colors.textMuted }]}>
                {hint}
              </Text>
            ) : null}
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
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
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
  cardScroll: {
    flexShrink: 1,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: radius[28],
    borderWidth: StyleSheet.hairlineWidth,
    padding: space[20],
    shadowRadius: 26,
    shadowOffset: { width: 0, height: 12 },
    elevation: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: space[16],
  },
  input: {
    borderRadius: radius[16],
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space[14],
    paddingVertical: space[12],
    fontSize: 14,
    minHeight: 48,
  },
  inputMultiline: {
    minHeight: 160,
  },
  hint: {
    marginTop: space[10],
    fontSize: 12,
    lineHeight: 18,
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
    paddingHorizontal: space[14],
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '500',
  },
});
