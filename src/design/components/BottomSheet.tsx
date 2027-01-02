import React, { useRef, useState } from 'react';
import {
  Animated,
  Modal,
  PanResponder,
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

/** 下拉关闭的位移阈值与速度阈值：超过任一即判定为关闭手势。 */
const DISMISS_OFFSET_DP = 72;
const DISMISS_VELOCITY = 0.6;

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

  // v0.90.0：把手支持下拉手势关闭（与系统模态的交互习惯一致）。
  // 手势只挂在把手区域，不与内容里的 ScrollView / 滑杆冲突。
  const translateY = useRef(new Animated.Value(0)).current;
  const [dragging, setDragging] = useState(false);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_event, gesture) =>
        gesture.dy > 6 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
      onPanResponderGrant: () => setDragging(true),
      onPanResponderMove: (_event, gesture) => {
        translateY.setValue(Math.max(0, gesture.dy));
      },
      onPanResponderRelease: (_event, gesture) => {
        setDragging(false);
        const shouldClose =
          gesture.dy > DISMISS_OFFSET_DP || gesture.vy > DISMISS_VELOCITY;
        if (shouldClose) {
          Animated.timing(translateY, {
            toValue: height,
            duration: 180,
            useNativeDriver: true,
          }).start(() => {
            translateY.setValue(0);
            onClose();
          });
          return;
        }
        Animated.spring(translateY, {
          toValue: 0,
          useNativeDriver: true,
          bounciness: 4,
        }).start();
      },
      onPanResponderTerminate: () => {
        setDragging(false);
        Animated.spring(translateY, {
          toValue: 0,
          useNativeDriver: true,
          bounciness: 4,
        }).start();
      },
    }),
  ).current;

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
          accessibilityRole="button"
          accessibilityLabel="关闭弹窗"
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]}
          onPress={onClose}
        />
        <Animated.View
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
            { transform: [{ translateY }] },
          ]}
        >
          <View
            style={[
              styles.handle,
              landscapeCompact ? { marginBottom: space[8] } : null,
              { backgroundColor: colors.borderStrong },
              dragging ? styles.handleActive : null,
            ]}
            {...panResponder.panHandlers}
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
        </Animated.View>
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
  /** 拖动中把手加粗提示可拖拽 */
  handleActive: {
    height: 6,
    width: 52,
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
