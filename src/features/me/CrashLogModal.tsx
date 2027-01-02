import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { withAlpha } from '../../design/color';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { copyToClipboard } from '../../native/bridge';

interface CrashLogModalProps {
  visible: boolean;
  log: string;
  onClose: () => void;
  onClear: () => void;
}

/**
 * 运行日志查看器（播放失败 / 音源解析 / 网络请求 / 崩溃）。
 *
 * 之前用 Alert.alert 展示，日志一长就超出屏幕、既不能滚动也不能选中，
 * 用户只能截图发给开发者。这里改成可滚动文本 + 一键复制 + 一键清除。
 */
export function CrashLogModal({
  visible,
  log,
  onClose,
  onClear,
}: CrashLogModalProps) {
  const { colors } = useTheme();
  const [flash, setFlash] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!visible) {
      setFlash(null);
    }
  }, [visible]);

  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
      }
    },
    [],
  );

  const showFlash = (text: string) => {
    setFlash(text);
    if (timer.current) {
      clearTimeout(timer.current);
    }
    timer.current = setTimeout(() => setFlash(null), 1600);
  };

  const trimmed = log.trim();
  const empty = trimmed.length === 0;

  const handleCopy = async () => {
    if (empty) {
      return;
    }
    const ok = await copyToClipboard(trimmed);
    showFlash(ok ? '已复制到剪贴板' : '复制失败，请重试');
  };

  const handleClear = () => {
    if (empty) {
      return;
    }
    onClear();
    showFlash('日志已清除');
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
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
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              shadowColor: colors.shadow,
            },
          ]}
        >
          <View style={styles.head}>
            <View style={styles.headText}>
              <Text style={[styles.title, { color: colors.text }]}>
                运行日志
              </Text>
              <Text style={[styles.sub, { color: colors.textMuted }]}>
                {empty
                  ? '还没有播放或崩溃记录'
                  : `${trimmed.length.toLocaleString()} 字符 · 播放失败 / 音源解析 / 网络 / 崩溃`}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="关闭"
              hitSlop={10}
              onPress={onClose}
              style={[
                styles.close,
                { backgroundColor: colors.surfaceAlt },
              ]}
            >
              <Text style={[styles.closeText, { color: colors.textMuted }]}>
                ✕
              </Text>
            </Pressable>
          </View>

          <ScrollView
            style={[
              styles.logBox,
              { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
            ]}
            contentContainerStyle={styles.logContent}
            showsVerticalScrollIndicator
          >
            <Text
              selectable
              style={[
                styles.logText,
                { color: empty ? colors.textMuted : colors.text },
              ]}
            >
              {empty
                ? '还没有运行日志'
                : trimmed}
            </Text>
          </ScrollView>

          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="一键复制运行日志"
              disabled={empty}
              onPress={() => void handleCopy()}
              style={({ pressed }) => [
                styles.btn,
                {
                  backgroundColor: empty ? colors.surfaceAlt : colors.accent,
                  opacity: empty ? 0.5 : pressed ? 0.82 : 1,
                },
              ]}
            >
              <Text
                style={[
                  styles.btnText,
                  { color: empty ? colors.textMuted : colors.onAccent },
                ]}
              >
                一键复制
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="一键清除运行日志"
              disabled={empty}
              onPress={handleClear}
              style={({ pressed }) => [
                styles.btn,
                styles.btnDanger,
                {
                  borderColor: withAlpha(colors.danger, 0.5),
                  backgroundColor: withAlpha(
                    colors.danger,
                    pressed ? 0.22 : 0.1,
                  ),
                  opacity: empty ? 0.4 : 1,
                },
              ]}
            >
              <Text style={[styles.btnText, { color: colors.danger }]}>
                一键清除
              </Text>
            </Pressable>
          </View>

          <Text
            accessibilityLiveRegion="polite"
            style={[
              styles.flash,
              { color: colors.textMuted, opacity: flash ? 1 : 0 },
            ]}
          >
            {flash ?? ' '}
          </Text>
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
    paddingHorizontal: space[20],
  },
  card: {
    width: '100%',
    maxWidth: 640,
    maxHeight: '84%',
    borderRadius: radius[24],
    borderWidth: StyleSheet.hairlineWidth,
    padding: space[16],
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.3,
    elevation: 16,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: space[12],
  },
  headText: {
    flex: 1,
    gap: space[3],
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  sub: {
    fontSize: 12,
  },
  close: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: space[10],
  },
  closeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  logBox: {
    borderRadius: radius[14],
    borderWidth: StyleSheet.hairlineWidth,
    maxHeight: 380,
  },
  logContent: {
    padding: space[12],
  },
  logText: {
    fontSize: 12,
    lineHeight: 17,
    fontFamily: Platform.OS === 'android' ? 'monospace' : 'Menlo',
  },
  actions: {
    flexDirection: 'row',
    gap: space[10],
    marginTop: space[14],
  },
  btn: {
    flex: 1,
    height: 44,
    borderRadius: radius[14],
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnDanger: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  btnText: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  flash: {
    marginTop: space[8],
    fontSize: 12,
    textAlign: 'center',
  },
});
