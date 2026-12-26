import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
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
  const { colors, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const landscapeCompact = width > height && height < 520;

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
            landscapeCompact
              ? { maxHeight: '94%', paddingTop: space[8] }
              : null,
            {
              backgroundColor: colors.surface,
              paddingLeft: space[20] + insets.left,
              paddingRight: space[20] + insets.right,
              paddingBottom:
                insets.bottom + (landscapeCompact ? space[10] : space[16]),
              borderColor: colors.border,
              shadowColor: colors.shadow,
              shadowOpacity: mode === 'dark' ? 0.5 : 0.16,
            },
          ]}
        >
          <View
            style={[
              styles.handle,
              landscapeCompact ? { marginBottom: space[8] } : null,
              { backgroundColor: colors.borderStrong },
            ]}
          />
          {title ? (
            <Text
              style={[
                styles.title,
                landscapeCompact
                  ? { fontSize: 16, marginBottom: space[8] }
                  : null,
                { color: colors.text },
              ]}
            >
              {title}
            </Text>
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
    borderTopLeftRadius: radius[32],
    borderTopRightRadius: radius[32],
    borderWidth: StyleSheet.hairlineWidth,
    maxHeight: '82%',
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -8 },
    elevation: 18,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: radius.full,
    marginBottom: space[16],
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: space[12],
  },
  body: {
    flexShrink: 1,
  },
});
