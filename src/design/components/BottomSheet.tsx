import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space } from '../tokens';
import { useTheme } from '../theme';

interface BottomSheetProps {
  visible: boolean;
  title?: string;
  onClose: () => void;
  /** 关闭内置 ScrollView，由内容自行提供虚拟化列表 */
  scrollable?: boolean;
  children: React.ReactNode;
}

export function BottomSheet({
  visible,
  title,
  onClose,
  scrollable = true,
  children,
}: BottomSheetProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]}
          onPress={onClose}
        />
        <View
          style={[
            styles.panel,
            {
              backgroundColor: colors.surface,
              paddingBottom: insets.bottom + space[16],
              borderColor: colors.border,
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: colors.border }]} />
          {title ? (
            <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
          ) : null}
          {scrollable ? (
            <ScrollView
              bounces={false}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {children}
            </ScrollView>
          ) : (
            <View style={styles.body}>{children}</View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  panel: {
    paddingHorizontal: space[20],
    paddingTop: space[12],
    borderTopLeftRadius: radius[24],
    borderTopRightRadius: radius[24],
    borderWidth: StyleSheet.hairlineWidth,
    maxHeight: '82%',
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: radius.full,
    marginBottom: space[12],
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: space[12],
  },
  body: {
    flexShrink: 1,
  },
});
