import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../../core/settings/SettingsProvider';
import { Icon } from '../../design/components/Icon';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { useLyricOffset } from './useLyricOffset';

export const LYRIC_PALETTE: { label: string; value: string | null }[] = [
  { label: '自动', value: null },
  { label: '白色', value: '#FFFFFF' },
  { label: '樱粉', value: '#FF9BB8' },
  { label: '青蓝', value: '#5CE1E6' },
  { label: '暖金', value: '#F7C873' },
  { label: '雾蓝', value: '#8AB4FF' },
];

interface Props {
  visible: boolean;
  /** 当前播放曲目 id：歌词延迟按曲目独立保存，切换歌曲互不继承。 */
  trackId: string;
  onClose: () => void;
}

/**
 * 歌词外观调节浮层：从播放页「功能」面板进入，非模态、不铺满遮罩，
 * 调节时上方歌词 / 歌名 / 背景实时响应，所见即所得。
 * 竖屏停靠底部，横屏紧凑屏停靠右侧，尽量避开居中的歌词本体。
 * 歌词延迟是「这一首歌」的时间轴修正，按曲目独立保存；其余为全局外观偏好。
 */
export function LyricAppearanceSheet({ visible, trackId, onClose }: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { settings, updateSettings } = useSettings();
  const { lyricColor, lyricScale, titleScale, ambientBlur } =
    settings.playerDisplay;
  const { offsetMs: lyricDelayMs, setOffset: setLyricDelay } =
    useLyricOffset(trackId);
  const landscapeCompact = width > height && height < 520;

  if (!visible) {
    return null;
  }

  const patchDisplay = (
    patch: Partial<typeof settings.playerDisplay>,
  ) => {
    updateSettings(prev => ({
      ...prev,
      playerDisplay: { ...prev.playerDisplay, ...patch },
    }));
  };

  const resetDisplay = () => {
    patchDisplay({
      lyricColor: null,
      lyricScale: 1,
      titleScale: 1,
      ambientBlur: 14,
    });
    setLyricDelay(0);
  };

  const delayLabel =
    lyricDelayMs === 0
      ? '0.0s'
      : `${lyricDelayMs > 0 ? '+' : '-'}${(
          Math.abs(lyricDelayMs) / 1000
        ).toFixed(1)}s`;

  const panelStyle = landscapeCompact
    ? {
        top: insets.top + 8,
        bottom: insets.bottom + 8,
        right: insets.right + 8,
        width: Math.min(296, Math.round(width * 0.42)),
        borderRadius: radius[24],
      }
    : {
        left: 0,
        right: 0,
        bottom: 0,
        maxHeight: Math.round(height * 0.46),
        paddingLeft: insets.left,
        paddingRight: insets.right,
        paddingBottom: insets.bottom + space[12],
        borderTopLeftRadius: radius[28],
        borderTopRightRadius: radius[28],
      };

  return (
    <View
      accessibilityLabel="歌词外观调节"
      pointerEvents="box-none"
      style={styles.overlay}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="关闭歌词外观调节"
        onPress={onClose}
        style={styles.dismiss}
      />
      <View
        style={[
          styles.panel,
          panelStyle,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            shadowColor: colors.shadow,
          },
        ]}
      >
        <View style={styles.header}>
          <Text style={[styles.headerTitle, { color: colors.text }]}>
            歌词外观
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="完成歌词外观调节"
            onPress={onClose}
            style={styles.closeButton}
          >
            <Icon name="close" size={16} color={colors.textMuted} />
          </Pressable>
        </View>
        <ScrollView
          bounces={false}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.row}>
            <Text style={[styles.label, { color: colors.textMuted }]}>
              歌词颜色
            </Text>
            <View style={styles.swatchRow}>
              {LYRIC_PALETTE.map(item => {
                const selected = lyricColor === item.value;
                return (
                  <Pressable
                    key={item.label}
                    accessibilityRole="button"
                    accessibilityLabel={`歌词颜色 ${item.label}`}
                    accessibilityState={{ selected }}
                    onPress={() => patchDisplay({ lyricColor: item.value })}
                    style={[
                      styles.swatchOuter,
                      {
                        borderColor: selected
                          ? colors.accent
                          : colors.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.swatchInner,
                        {
                          backgroundColor: item.value ?? colors.textMuted,
                        },
                      ]}
                    />
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.row}>
            <Text style={[styles.label, { color: colors.textMuted }]}>
              歌词字号
            </Text>
            <View style={styles.stepper}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="缩小歌词字号"
                onPress={() =>
                  patchDisplay({
                    lyricScale: Math.min(
                      1.5,
                      Math.max(0.8, Math.round((lyricScale - 0.1) * 10) / 10),
                    ),
                  })
                }
                style={[
                  styles.stepButton,
                  { backgroundColor: colors.surfaceAlt },
                ]}
              >
                <Text style={[styles.stepButtonText, { color: colors.text }]}>
                  A-
                </Text>
              </Pressable>
              <Text style={[styles.stepValue, { color: colors.text }]}>
                {Math.round(lyricScale * 100)}%
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="增大歌词字号"
                onPress={() =>
                  patchDisplay({
                    lyricScale: Math.min(
                      1.5,
                      Math.max(0.8, Math.round((lyricScale + 0.1) * 10) / 10),
                    ),
                  })
                }
                style={[
                  styles.stepButton,
                  { backgroundColor: colors.surfaceAlt },
                ]}
              >
                <Text style={[styles.stepButtonText, { color: colors.text }]}>
                  A+
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.row}>
            <View style={styles.labelCol}>
              <Text style={[styles.label, { color: colors.textMuted }]}>
                歌词延迟
              </Text>
              <Text
                style={[styles.perTrack, { color: colors.textMuted }]}
                numberOfLines={1}
              >
                仅本曲生效
              </Text>
            </View>
            <View style={styles.stepper}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="歌词提前半秒"
                onPress={() =>
                  setLyricDelay(Math.max(-5000, lyricDelayMs - 500))
                }
                style={[
                  styles.stepButton,
                  { backgroundColor: colors.surfaceAlt },
                ]}
              >
                <Text style={[styles.stepButtonText, { color: colors.text }]}>
                  提前
                </Text>
              </Pressable>
              <Text style={[styles.stepValue, { color: colors.text }]}>
                {delayLabel}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="歌词延后半秒"
                onPress={() =>
                  setLyricDelay(Math.min(5000, lyricDelayMs + 500))
                }
                style={[
                  styles.stepButton,
                  { backgroundColor: colors.surfaceAlt },
                ]}
              >
                <Text style={[styles.stepButtonText, { color: colors.text }]}>
                  延后
                </Text>
              </Pressable>
              {lyricDelayMs !== 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="重置歌词延迟"
                  onPress={() => setLyricDelay(0)}
                  style={styles.delayReset}
                >
                  <Text
                    style={[styles.delayResetText, { color: colors.accent }]}
                  >
                    归零
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          <View style={styles.row}>
            <Text style={[styles.label, { color: colors.textMuted }]}>
              歌名字号
            </Text>
            <View style={styles.stepper}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="缩小歌名字号"
                onPress={() =>
                  patchDisplay({
                    titleScale: Math.min(
                      1.4,
                      Math.max(0.8, Math.round((titleScale - 0.1) * 10) / 10),
                    ),
                  })
                }
                style={[
                  styles.stepButton,
                  { backgroundColor: colors.surfaceAlt },
                ]}
              >
                <Text style={[styles.stepButtonText, { color: colors.text }]}>
                  A-
                </Text>
              </Pressable>
              <Text style={[styles.stepValue, { color: colors.text }]}>
                {Math.round(titleScale * 100)}%
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="增大歌名字号"
                onPress={() =>
                  patchDisplay({
                    titleScale: Math.min(
                      1.4,
                      Math.max(0.8, Math.round((titleScale + 0.1) * 10) / 10),
                    ),
                  })
                }
                style={[
                  styles.stepButton,
                  { backgroundColor: colors.surfaceAlt },
                ]}
              >
                <Text style={[styles.stepButtonText, { color: colors.text }]}>
                  A+
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.row}>
            <Text style={[styles.label, { color: colors.textMuted }]}>
              背景朦胧
            </Text>
            <View style={styles.stepper}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="减弱背景朦胧"
                onPress={() =>
                  patchDisplay({
                    ambientBlur: Math.min(48, Math.max(0, ambientBlur - 4)),
                  })
                }
                style={[
                  styles.stepButton,
                  { backgroundColor: colors.surfaceAlt },
                ]}
              >
                <Text style={[styles.stepButtonText, { color: colors.text }]}>
                  −
                </Text>
              </Pressable>
              <Text style={[styles.stepValue, { color: colors.text }]}>
                {ambientBlur === 0 ? '清晰' : `${ambientBlur}`}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="增强背景朦胧"
                onPress={() =>
                  patchDisplay({
                    ambientBlur: Math.min(48, Math.max(0, ambientBlur + 4)),
                  })
                }
                style={[
                  styles.stepButton,
                  { backgroundColor: colors.surfaceAlt },
                ]}
              >
                <Text style={[styles.stepButtonText, { color: colors.text }]}>
                  ＋
                </Text>
              </Pressable>
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="恢复默认显示设置"
            onPress={resetDisplay}
            style={({ pressed }) => [
              styles.resetButton,
              {
                backgroundColor: colors.surfaceAlt,
                opacity: pressed ? 0.65 : 1,
              },
            ]}
          >
            <Icon name="refresh" size={15} color={colors.accent} />
            <Text style={[styles.resetText, { color: colors.accent }]}>
              恢复默认
            </Text>
          </Pressable>
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 60,
    elevation: 60,
  },
  dismiss: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.12)',
  },
  panel: {
    position: 'absolute',
    borderWidth: StyleSheet.hairlineWidth,
    paddingTop: space[12],
    paddingHorizontal: space[18],
    shadowOpacity: 0.22,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -6 },
    elevation: 18,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: space[8],
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  closeButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 46,
    gap: space[8],
  },
  label: {
    width: 66,
    fontSize: 13,
    fontWeight: '600',
  },
  labelCol: {
    width: 66,
    justifyContent: 'center',
  },
  perTrack: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 1,
  },
  swatchRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[6],
  },
  swatchOuter: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchInner: {
    width: 20,
    height: 20,
    borderRadius: 10,
  },
  stepper: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: space[6],
  },
  stepButton: {
    minWidth: 44,
    height: 32,
    paddingHorizontal: space[8],
    borderRadius: radius[16],
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepButtonText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  stepValue: {
    minWidth: 52,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  delayReset: {
    paddingHorizontal: space[6],
    height: 32,
    justifyContent: 'center',
  },
  delayResetText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  resetButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[6],
    height: 38,
    borderRadius: radius[14],
    marginTop: space[8],
    marginBottom: space[4],
  },
  resetText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
