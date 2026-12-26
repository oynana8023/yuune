import React, { useEffect, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLibrary } from '../../core/library/LibraryProvider';
import { usePlayer } from '../../core/player/PlayerProvider';
import { usePlugins } from '../../core/plugins/PluginProvider';
import {
  useSettings,
  type BackdropTheme,
  type BrandLogoKind,
  type LandscapeLayout,
  type ThemePreference,
} from '../../core/settings/SettingsProvider';
import type { PlayerLayout, RepeatMode } from '../../core/types';
import { withAlpha } from '../../design/color';
import { useCardTint } from '../../design/backdrop/cardTint';
import { ActionSheet } from '../../design/components/ActionSheet';
import { AmbientBackdrop } from '../../design/components/AmbientBackdrop';
import {
  BrandLogo,
  brandLogoFileUri,
} from '../../design/components/BrandLogo';
import { CardDecor } from '../../design/components/CardDecor';
import { Icon, type IconName } from '../../design/components/Icon';
import { PageHeader } from '../../design/components/PageHeader';
import { contentMaxWidth, radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import {
  checkOverlayPermission,
  clearBrandLogo,
  getAppVersion,
  pickBrandLogo,
  playerSetDesktopLyric,
  requestOverlayPermission,
} from '../../native/bridge';
import { useNavigation } from '../navigation/NavigationProvider';
import { clearLyricBindings } from '../../core/lyrics/lyricBindings';
import { clearSearchCache } from '../search/searchSession';

interface Option {
  value: string;
  label: string;
}

const LYRIC_PALETTE: { label: string; value: string | null }[] = [
  { label: '自动', value: null },
  { label: '白色', value: '#FFFFFF' },
  { label: '樱粉', value: '#FF9BB8' },
  { label: '青蓝', value: '#5CE1E6' },
  { label: '暖金', value: '#F7C873' },
  { label: '雾蓝', value: '#8AB4FF' },
];

export function SettingsScreen() {
  const { colors, mode } = useTheme();
  const cardTint = useCardTint();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { settings, updateSettings, resetSettings } = useSettings();
  const { resetUserData } = useLibrary();
  const { resetPlugins } = usePlugins();
  const { resetPlayer, showNotice } = usePlayer();
  const [clearVisible, setClearVisible] = useState(false);
  const [logoPicking, setLogoPicking] = useState(false);
  const [appVersion, setAppVersion] = useState('');
  useEffect(() => {
    void getAppVersion().then(v => {
      if (v.versionName) {
        setAppVersion(`v${v.versionName} (${v.versionCode})`);
      }
    });
  }, []);

  // 若用户在系统设置中撤销了悬浮窗权限，自动关闭桌面歌词开关
  useEffect(() => {
    if (!settings.playback.desktopLyrics) {
      return;
    }
    let alive = true;
    checkOverlayPermission().then(granted => {
      if (!alive || granted) {
        return;
      }
      updateSettings(prev =>
        prev.playback.desktopLyrics
          ? {
              ...prev,
              playback: { ...prev.playback, desktopLyrics: false },
            }
          : prev,
      );
      void playerSetDesktopLyric(null, false);
    });
    return () => {
      alive = false;
    };
  }, [settings.playback.desktopLyrics, updateSettings]);

  const dividerStyle = {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  };

  /** 一组设置：图标 + 标题 + 主题化卡片 */
  const renderGroup = (
    icon: IconName,
    title: string,
    children: React.ReactNode,
  ) => (
    <View style={styles.group}>
      <View style={styles.groupTitleRow}>
        <View
          style={[
            styles.groupIcon,
            { backgroundColor: withAlpha(cardTint.ink, 0.16) },
          ]}
        >
          <Icon name={icon} size={15} color={cardTint.ink} />
        </View>
        <Text style={[styles.groupTitle, { color: colors.text }]}>{title}</Text>
      </View>
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <CardDecor borderRadius={radius[24]} blobSize={180} wash={0.1} />
        {children}
      </View>
    </View>
  );

  /** 单行设置：标题在左、控件在右 */
  const renderInlineRow = (
    label: string,
    control: React.ReactNode,
    first = false,
  ) => (
    <View style={[styles.row, first ? null : dividerStyle]}>
      <Text style={[styles.rowLabel, { color: colors.text }]}>{label}</Text>
      <View style={styles.rowControl}>{control}</View>
    </View>
  );

  /** 两行设置：标题在上、控件占满下方 */
  const renderStackRow = (
    label: string,
    control: React.ReactNode,
    first = false,
  ) => (
    <View style={[styles.stackRow, first ? null : dividerStyle]}>
      <Text style={[styles.rowLabel, { color: colors.text }]}>{label}</Text>
      <View style={styles.stackControl}>{control}</View>
    </View>
  );

  /** 分段选择：等宽胶囊，按列数分行，末行补齐保持整齐 */
  const renderSegmented = (
    label: string,
    options: Option[],
    current: string,
    onSelect: (value: string) => void,
    columns = 3,
    first = false,
  ) => {
    const rows: Option[][] = [];
    for (let i = 0; i < options.length; i += columns) {
      rows.push(options.slice(i, i + columns));
    }
    return renderStackRow(
      label,
      <View style={styles.segmentRows}>
        {rows.map((row, rowIndex) => (
          <View key={`row-${rowIndex}`} style={styles.segmentRow}>
            {row.map(option => {
              const active = option.value === current;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="button"
                  accessibilityLabel={option.label}
                  accessibilityState={{ selected: active }}
                  onPress={() => onSelect(option.value)}
                  style={[
                    styles.segment,
                    {
                      backgroundColor: active
                        ? withAlpha(cardTint.ink, mode === 'dark' ? 0.28 : 0.16)
                        : colors.surfaceAlt,
                      borderColor: active ? cardTint.ink : 'transparent',
                    },
                  ]}
                >
                  {active ? (
                    <View
                      style={[
                        styles.segmentDot,
                        { backgroundColor: cardTint.ink },
                      ]}
                    />
                  ) : null}
                  <Text
                    style={[
                      styles.segmentText,
                      { color: active ? cardTint.ink : colors.textMuted },
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
            {Array.from({ length: columns - row.length }).map((_, index) => (
              <View key={`pad-${index}`} style={styles.segmentPad} />
            ))}
          </View>
        ))}
      </View>,
      first,
    );
  };

  /** 开关行：标题在左、开关在右 */
  const renderSwitchRow = (
    label: string,
    value: boolean,
    onChange: (next: boolean) => void,
    first = false,
  ) =>
    renderInlineRow(
      label,
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.border, true: cardTint.ink }}
        thumbColor={colors.surface}
      />,
      first,
    );

  /** 步进器：− 值 ＋ */
  const renderStepperRow = (
    label: string,
    value: string,
    minusLabel: string,
    plusLabel: string,
    onMinus: () => void,
    onPlus: () => void,
    first = false,
  ) =>
    renderInlineRow(
      label,
      <View style={styles.stepper}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`减小${label}`}
          onPress={onMinus}
          style={[styles.stepButton, { backgroundColor: colors.surfaceAlt }]}
        >
          <Text style={[styles.stepButtonText, { color: colors.text }]}>
            {minusLabel}
          </Text>
        </Pressable>
        <Text style={[styles.stepValue, { color: colors.text }]}>{value}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`增大${label}`}
          onPress={onPlus}
          style={[styles.stepButton, { backgroundColor: colors.surfaceAlt }]}
        >
          <Text style={[styles.stepButtonText, { color: colors.text }]}>
            {plusLabel}
          </Text>
        </Pressable>
      </View>,
      first,
    );

  /** 文字操作行：图标 + 文案 */
  const renderActionRow = (
    icon: IconName,
    label: string,
    onPress: () => void,
    tone: 'accent' | 'danger',
    first = false,
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionRow,
        first ? null : dividerStyle,
        { opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <Icon
        name={icon}
        size={16}
        color={tone === 'danger' ? colors.danger : colors.accent}
      />
      <Text
        style={[
          styles.actionText,
          { color: tone === 'danger' ? colors.danger : colors.accent },
        ]}
      >
        {label}
      </Text>
      {tone === 'danger' ? (
        <Icon name="chevronRight" size={14} color={colors.danger} />
      ) : null}
    </Pressable>
  );

  const handleDesktopLyrics = (next: boolean) => {
    if (!next) {
      updateSettings(prev => ({
        ...prev,
        playback: { ...prev.playback, desktopLyrics: false },
      }));
      void playerSetDesktopLyric(null, false);
      return;
    }
    void (async () => {
      try {
        let granted = await checkOverlayPermission();
        if (!granted) {
          granted = await requestOverlayPermission();
        }
        if (!granted) {
          showNotice('需要开启悬浮窗权限才能使用桌面歌词');
          return;
        }
        updateSettings(prev => ({
          ...prev,
          playback: { ...prev.playback, desktopLyrics: true },
        }));
        showNotice('桌面歌词已开启，可拖动悬浮窗调整位置');
      } catch {
        showNotice('无法获取悬浮窗权限');
      }
    })();
  };

  const handleClearData = () => {
    setClearVisible(false);
    void (async () => {
      try {
        await resetUserData();
        clearSearchCache();
        await clearLyricBindings();
        resetPlugins();
        resetSettings();
        await resetPlayer();
        await clearBrandLogo();
        await playerSetDesktopLyric(null, false);
        showNotice('本地数据已清空');
      } catch {
        showNotice('清空本地数据未完全完成，请重试');
      }
    })();
  };

  const handlePickLogo = async () => {
    if (logoPicking) {
      return;
    }
    setLogoPicking(true);
    try {
      const path = await pickBrandLogo();
      if (!path) {
        return;
      }
      updateSettings(prev => ({
        ...prev,
        branding: { logo: 'custom', customLogoPath: path },
      }));
      showNotice('已更新 Logo');
    } catch {
      showNotice('无法读取所选图片');
    } finally {
      setLogoPicking(false);
    }
  };

  const selectBrandLogo = (kind: BrandLogoKind) => {
    if (kind === 'custom' && !settings.branding.customLogoPath) {
      void handlePickLogo();
      return;
    }
    updateSettings(prev => ({
      ...prev,
      branding: { ...prev.branding, logo: kind },
    }));
  };

  const patchDisplay = (
    patch: Partial<typeof settings.playerDisplay>,
  ) => {
    updateSettings(prev => ({
      ...prev,
      playerDisplay: { ...prev.playerDisplay, ...patch },
    }));
  };

  const resetDisplay = () => {
    updateSettings(prev => ({
      ...prev,
      playerDisplay: {
        lyricColor: null,
        lyricScale: 1,
        titleScale: 1,
        ambientBlur: 14,
        lyricDelayMs: 0,
      },
    }));
    showNotice('已恢复默认显示设置');
  };

  const {
    lyricColor,
    lyricScale,
    titleScale,
    ambientBlur,
    lyricDelayMs,
  } = settings.playerDisplay;

  const delayLabel =
    lyricDelayMs === 0
      ? '0.0s'
      : `${lyricDelayMs > 0 ? '+' : '-'}${(
          Math.abs(lyricDelayMs) / 1000
        ).toFixed(1)}s`;

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: colors.background, paddingTop: insets.top },
      ]}
    >
      <AmbientBackdrop intensity={0.5} />
      <PageHeader title="设置" onBack={navigation.pop} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {renderGroup(
          'image',
          '应用 Logo',
          <>
            <View style={styles.logoPreviewRow}>
              <BrandLogo size={60} />
            </View>
            {renderSegmented(
              'Logo',
              [
                { value: 'light', label: '白底黑猫' },
                { value: 'dark', label: '暗夜白猫' },
                { value: 'custom', label: '自定义' },
              ],
              settings.branding.logo,
              value => selectBrandLogo(value as BrandLogoKind),
              3,
            )}
            {settings.branding.logo === 'custom' ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="更换 Logo 图片"
                onPress={() => void handlePickLogo()}
                style={({ pressed }) => [
                  styles.logoPickRow,
                  dividerStyle,
                  { opacity: pressed ? 0.65 : 1 },
                ]}
              >
                {settings.branding.customLogoPath ? (
                  <Image
                    source={{
                      uri: brandLogoFileUri(
                        settings.branding.customLogoPath,
                      ),
                    }}
                    style={[
                      styles.logoPickThumb,
                      { backgroundColor: colors.surfaceAlt },
                    ]}
                  />
                ) : (
                  <View
                    style={[
                      styles.logoPickThumb,
                      styles.logoPickPlaceholder,
                      {
                        backgroundColor: colors.surfaceAlt,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Icon name="image" size={18} color={colors.textMuted} />
                  </View>
                )}
                <Text style={[styles.logoPickText, { color: colors.text }]}>
                  更换 Logo 图片
                </Text>
                <Icon name="chevronRight" size={16} color={colors.textMuted} />
              </Pressable>
            ) : null}
          </>,
        )}

        {renderGroup(
          'sparkle',
          '外观',
          <>
            {renderSegmented(
              '背景主题',
              [
                { value: 'snow', label: '飘雪' },
                { value: 'meteor', label: '流星雨' },
                { value: 'maple', label: '枫叶' },
                { value: 'sakura', label: '樱花' },
                { value: 'firefly', label: '萤火' },
                { value: 'rain', label: '雨夜' },
                { value: 'none', label: '关闭' },
              ],
              settings.appearance.backdropTheme,
              value => {
                updateSettings(prev => ({
                  ...prev,
                  appearance: {
                    ...prev.appearance,
                    backdropTheme: value as BackdropTheme,
                  },
                }));
              },
              3,
              true,
            )}
            {renderSegmented(
              '主题模式',
              [
                { value: 'system', label: '跟随系统' },
                { value: 'light', label: '浅色' },
                { value: 'dark', label: '深色' },
              ],
              settings.appearance.themeMode,
              value => {
                updateSettings(prev => ({
                  ...prev,
                  appearance: {
                    ...prev.appearance,
                    themeMode: value as ThemePreference,
                  },
                }));
              },
              3,
            )}
            {renderSegmented(
              '播放页布局',
              [
                { value: 'minimal', label: '舞台 1' },
                { value: 'theater', label: '舞台 2' },
                { value: 'cover', label: '舞台 3' },
                { value: 'disc', label: '舞台 4' },
              ],
              settings.appearance.defaultLayout,
              value => {
                updateSettings(prev => ({
                  ...prev,
                  appearance: {
                    ...prev.appearance,
                    defaultLayout: value as PlayerLayout,
                  },
                }));
              },
              4,
            )}
            {renderSegmented(
              '横屏播放布局',
              [
                { value: 'split', label: '双栏' },
                { value: 'drawer', label: '抽屉' },
                { value: 'threepane', label: '三栏' },
                { value: 'immersive', label: '沉浸' },
              ],
              settings.appearance.landscapeLayout,
              value => {
                updateSettings(prev => ({
                  ...prev,
                  appearance: {
                    ...prev.appearance,
                    landscapeLayout: value as LandscapeLayout,
                  },
                }));
              },
              4,
            )}
            {renderSwitchRow(
              '横屏歌名叠在封面上',
              settings.appearance.landscapeTitleOnCover,
              next => {
                updateSettings(prev => ({
                  ...prev,
                  appearance: {
                    ...prev.appearance,
                    landscapeTitleOnCover: next,
                  },
                }));
              },
            )}
            {renderSwitchRow(
              '封面取色主题',
              settings.appearance.dynamicColor,
              next => {
                updateSettings(prev => ({
                  ...prev,
                  appearance: { ...prev.appearance, dynamicColor: next },
                }));
              },
            )}
            {renderSwitchRow(
              '减弱动效',
              settings.appearance.reducedMotion,
              next => {
                updateSettings(prev => ({
                  ...prev,
                  appearance: { ...prev.appearance, reducedMotion: next },
                }));
              },
            )}
          </>,
        )}

        {renderGroup(
          'play',
          '播放',
          <>
            {renderSegmented(
              '默认播放模式',
              [
                { value: 'off', label: '顺序播放' },
                { value: 'all', label: '列表循环' },
                { value: 'one', label: '单曲循环' },
              ],
              settings.playback.defaultRepeat,
              value => {
                updateSettings(prev => ({
                  ...prev,
                  playback: {
                    ...prev.playback,
                    defaultRepeat: value as RepeatMode,
                  },
                }));
              },
              3,
              true,
            )}
            {renderSwitchRow(
              '随机播放',
              settings.playback.defaultShuffle,
              next => {
                updateSettings(prev => ({
                  ...prev,
                  playback: { ...prev.playback, defaultShuffle: next },
                }));
              },
            )}
            {renderSwitchRow(
              '桌面歌词',
              settings.playback.desktopLyrics,
              handleDesktopLyrics,
            )}
          </>,
        )}

        {renderGroup(
          'lyrics',
          '显示',
          <>
            {renderInlineRow(
              '歌词颜色',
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
                            ? cardTint.ink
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
              </View>,
              true,
            )}
            {renderStepperRow(
              '歌词字号',
              `${Math.round(lyricScale * 100)}%`,
              'A-',
              'A+',
              () =>
                patchDisplay({
                  lyricScale: Math.min(
                    1.5,
                    Math.max(0.8, Math.round((lyricScale - 0.1) * 10) / 10),
                  ),
                }),
              () =>
                patchDisplay({
                  lyricScale: Math.min(
                    1.5,
                    Math.max(0.8, Math.round((lyricScale + 0.1) * 10) / 10),
                  ),
                }),
            )}
            {renderInlineRow(
              '歌词延迟',
              <View style={styles.delayControl}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="歌词提前半秒"
                  onPress={() =>
                    patchDisplay({
                      lyricDelayMs: Math.max(-5000, lyricDelayMs - 500),
                    })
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
                    patchDisplay({
                      lyricDelayMs: Math.min(5000, lyricDelayMs + 500),
                    })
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
                    onPress={() => patchDisplay({ lyricDelayMs: 0 })}
                    style={styles.delayReset}
                  >
                    <Text
                      style={[styles.delayResetText, { color: colors.accent }]}
                    >
                      归零
                    </Text>
                  </Pressable>
                ) : null}
              </View>,
            )}
            {renderStepperRow(
              '歌名字号',
              `${Math.round(titleScale * 100)}%`,
              'A-',
              'A+',
              () =>
                patchDisplay({
                  titleScale: Math.min(
                    1.4,
                    Math.max(0.8, Math.round((titleScale - 0.1) * 10) / 10),
                  ),
                }),
              () =>
                patchDisplay({
                  titleScale: Math.min(
                    1.4,
                    Math.max(0.8, Math.round((titleScale + 0.1) * 10) / 10),
                  ),
                }),
            )}
            {renderStepperRow(
              '背景朦胧',
              ambientBlur === 0 ? '清晰' : `${ambientBlur}`,
              '−',
              '＋',
              () =>
                patchDisplay({
                  ambientBlur: Math.min(48, Math.max(0, ambientBlur - 4)),
                }),
              () =>
                patchDisplay({
                  ambientBlur: Math.min(48, Math.max(0, ambientBlur + 4)),
                }),
            )}
            {renderActionRow(
              'refresh',
              '恢复默认显示设置',
              resetDisplay,
              'accent',
            )}
          </>,
        )}

        {renderGroup(
          'trash',
          '数据',
          renderActionRow(
            'trash',
            '清空本地数据',
            () => setClearVisible(true),
            'danger',
            true,
          ),
        )}

        <View style={styles.footerBrand}>
          <BrandLogo size={22} />
          <Text style={[styles.footer, { color: colors.textMuted }]}>
            予音 Yuune{appVersion ? ` · ${appVersion}` : ''}
          </Text>
        </View>
      </ScrollView>

      <ActionSheet
        visible={clearVisible}
        title="清空本地数据"
        onClose={() => setClearVisible(false)}
        actions={[
          {
            label: '确认清空',
            danger: true,
            onPress: handleClearData,
          },
          {
            label: '取消',
            onPress: () => {},
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    paddingHorizontal: space[20],
    paddingTop: space[6],
    paddingBottom: space[32],
    // Android 16 大屏（平板 / 折叠屏展开）下限制内容宽度并居中，避免卡片横向拉满变形
    width: '100%',
    maxWidth: contentMaxWidth,
    alignSelf: 'center',
  },
  group: { marginTop: space[18] },
  groupTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[8],
    marginBottom: space[10],
    paddingLeft: space[2],
  },
  groupIcon: {
    width: 26,
    height: 26,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupTitle: { fontSize: 15, fontWeight: '800', letterSpacing: 0.4 },
  card: {
    position: 'relative',
    borderRadius: radius[24],
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space[16],
    paddingVertical: space[4],
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.07,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[12],
    minHeight: 56,
    paddingVertical: space[10],
  },
  rowLabel: { fontSize: 15, fontWeight: '600' },
  rowControl: { flexShrink: 0, alignItems: 'flex-end' },
  stackRow: { paddingVertical: space[14] },
  stackControl: { marginTop: space[10] },
  segmentRows: { gap: space[8] },
  segmentRow: { flexDirection: 'row', gap: space[8] },
  segment: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[5],
    paddingHorizontal: space[8],
    paddingVertical: space[10],
    borderRadius: radius[14],
    borderWidth: StyleSheet.hairlineWidth,
  },
  segmentPad: { flex: 1 },
  segmentDot: { width: 6, height: 6, borderRadius: 3 },
  segmentText: { fontSize: 13, fontWeight: '600' },
  swatchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[6],
  },
  swatchOuter: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchInner: { width: 20, height: 20, borderRadius: 10 },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[8],
  },
  stepButton: {
    minWidth: 46,
    height: 34,
    paddingHorizontal: space[8],
    borderRadius: radius[16],
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepButtonText: { fontSize: 12.5, fontWeight: '600' },
  stepValue: {
    minWidth: 48,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  delayControl: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[6],
  },
  delayReset: {
    paddingHorizontal: space[6],
    paddingVertical: space[6],
  },
  delayResetText: { fontSize: 12.5, fontWeight: '600' },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[10],
    minHeight: 54,
  },
  actionText: { flex: 1, fontSize: 14, fontWeight: '600' },
  logoPreviewRow: {
    alignItems: 'center',
    paddingTop: space[14],
    paddingBottom: space[12],
  },
  logoPickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[10],
    minHeight: 64,
    paddingVertical: space[10],
  },
  logoPickThumb: {
    width: 44,
    height: 44,
    borderRadius: 10,
  },
  logoPickPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  logoPickText: { flex: 1, fontSize: 14, fontWeight: '600' },
  footerBrand: {
    marginTop: space[28],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[8],
  },
  footer: { fontSize: 12, letterSpacing: 0.6 },
});
