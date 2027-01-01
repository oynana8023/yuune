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
import { useDownloads } from '../../core/download/DownloadProvider';
import { useUpdate } from '../../core/update/UpdateProvider';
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
import { dockTint } from '../../design/backdrop/dockTint';
import { haptic } from '../../design/haptics';
import { ActionSheet } from '../../design/components/ActionSheet';
import { AmbientBackdrop } from '../../design/components/AmbientBackdrop';
import {
  BrandLogo,
  brandLogoFileUri,
} from '../../design/components/BrandLogo';
import { Icon, type IconName } from '../../design/components/Icon';
import { PageHeader } from '../../design/components/PageHeader';
import { LandscapeThumb, StageThumb } from './LayoutThumb';
import { SettingsGroup } from './SettingsGroup';
import { contentMaxWidth, radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import {
  applyBrandLogo,
  checkOverlayPermission,
  clearBrandLogo,
  getAppVersion,
  pickBrandLogo,
  pinBrandShortcut,
  playerSetDesktopLyric,
  requestOverlayPermission,
} from '../../native/bridge';
import { useNavigation } from '../navigation/NavigationProvider';
import { clearLyricBindings } from '../../core/lyrics/lyricBindings';
import { clearLyricOffsets } from '../../core/lyrics/lyricOffsets';
import { clearSearchCache } from '../search/searchSession';

interface Option {
  value: string;
  label: string;
  /** 选项前的小色点（如背景主题的主题色） */
  dot?: string;
  /** 选项上方的布局缩略示意（如播放页舞台） */
  thumb?: React.ReactNode;
}

const THEME_LABELS: Record<string, string> = {
  snow: '飘雪',
  meteor: '流星雨',
  maple: '枫叶',
  sakura: '樱花',
  firefly: '萤火',
  rain: '雨夜',
  none: '关闭',
};

const STAGE_LABELS: Record<string, string> = {
  minimal: '清透',
  theater: '封面',
  cover: '玻璃',
  disc: '圆盘',
};

const REPEAT_LABELS: Record<string, string> = {
  off: '顺序播放',
  all: '列表循环',
  one: '单曲循环',
};

/** 六套内置图标（前两套为品牌原图，其余为同图不同配色），桌面主图标可即时切换。 */
const LOGO_OPTIONS: Option[] = [
  { value: 'light', label: '白底黑猫' },
  { value: 'dark', label: '暗夜白猫' },
  { value: 'sakura', label: '樱粉' },
  { value: 'mint', label: '薄荷' },
  { value: 'amber', label: '暖金' },
  { value: 'midnight', label: '暮蓝' },
  { value: 'custom', label: '自定义' },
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
  const { downloads } = useDownloads();
  const { availableUpdate } = useUpdate();
  const [clearVisible, setClearVisible] = useState(false);
  // 同一时间只展开一个分组；默认全部收起，由用户自行点开
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const toggleGroup = (key: string) =>
    setOpenGroup(prev => (prev === key ? null : key));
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

  // 折叠时的当前配置摘要：不展开也能一眼看到现在选了什么
  const logoSummary =
    LOGO_OPTIONS.find(o => o.value === settings.branding.logo)?.label ?? '';
  const appearanceSummary = `${
    THEME_LABELS[settings.appearance.backdropTheme] ?? ''
  } · ${STAGE_LABELS[settings.appearance.defaultLayout] ?? ''}`;
  const playbackSummary = `${
    REPEAT_LABELS[settings.playback.defaultRepeat] ?? ''
  }${settings.playback.defaultShuffle ? ' · 随机' : ''}`;

  const themeOptions: Option[] = (
    ['snow', 'meteor', 'maple', 'sakura', 'firefly', 'rain', 'none'] as const
  ).map(value => ({
    value,
    label: THEME_LABELS[value],
    dot: dockTint(value, mode).primary,
  }));

  const thumbTint = { ink: cardTint.ink, surface: colors.surface };
  const stageOptions: Option[] = (
    ['minimal', 'theater', 'cover', 'disc'] as const
  ).map(value => ({
    value,
    label: STAGE_LABELS[value],
    thumb: <StageThumb kind={value} {...thumbTint} />,
  }));

  const landscapeOptions: Option[] = (
    ['split', 'drawer', 'threepane', 'immersive'] as const
  ).map(value => ({
    value,
    label: { split: '双栏', drawer: '抽屉', threepane: '三栏', immersive: '沉浸' }[
      value
    ],
    thumb: <LandscapeThumb kind={value} {...thumbTint} />,
  }));

  const dividerStyle = {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  };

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
              const stacked = Boolean(option.thumb);
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="button"
                  accessibilityLabel={option.label}
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    haptic('light');
                    onSelect(option.value);
                  }}
                  style={[
                    styles.segment,
                    stacked ? styles.segmentStack : null,
                    {
                      backgroundColor: active
                        ? withAlpha(cardTint.ink, mode === 'dark' ? 0.28 : 0.16)
                        : colors.surfaceAlt,
                      borderColor: active ? cardTint.ink : 'transparent',
                    },
                  ]}
                >
                  {stacked ? (
                    option.thumb
                  ) : option.dot ? (
                    <View
                      style={[styles.segmentDot, { backgroundColor: option.dot }]}
                    />
                  ) : active ? (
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
                      stacked ? styles.segmentTextStack : null,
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
        onValueChange={next => {
          haptic('light');
          onChange(next);
        }}
        trackColor={{ false: colors.border, true: cardTint.ink }}
        thumbColor={colors.surface}
      />,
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
        await clearLyricOffsets();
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

  // 选中自定义图片后:先把选择同步到原生（重新生成徽章/剪影），
  // 再把自定义图标作为桌面快捷方式请求固定（系统会弹出「添加到桌面」确认）。
  const offerDesktopShortcut = (path: string | null | undefined) => {
    if (!path) {
      return;
    }
    void (async () => {
      try {
        await applyBrandLogo('custom', path);
        await pinBrandShortcut();
      } catch {
        // 桌面不支持固定快捷方式时，应用内 / 通知栏 Logo 仍然生效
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
      offerDesktopShortcut(path);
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
    if (kind === 'custom') {
      offerDesktopShortcut(settings.branding.customLogoPath);
    }
  };

  const handlePinBrandShortcut = async () => {
    try {
      const requested = await pinBrandShortcut();
      showNotice(requested ? '请在桌面确认添加' : '当前桌面不支持添加图标');
    } catch {
      showNotice('无法添加到桌面');
    }
  };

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
        <SettingsGroup
          icon="image"
          title="应用 Logo"
          summary={logoSummary}
          expanded={openGroup === 'brand'}
          onToggle={() => toggleGroup('brand')}
        >
            <View style={styles.logoPreviewRow}>
              <View
                style={[
                  styles.logoStage,
                  { backgroundColor: withAlpha(cardTint.ink, 0.09) },
                ]}
              >
                <BrandLogo size={56} />
              </View>
            </View>
            {renderSegmented(
              'Logo',
              LOGO_OPTIONS,
              settings.branding.logo,
              value => selectBrandLogo(value as BrandLogoKind),
              3,
            )}
            {settings.branding.logo === 'custom' ? (
              <>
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
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="添加到桌面"
                onPress={() => void handlePinBrandShortcut()}
                style={({ pressed }) => [
                  styles.logoPickRow,
                  dividerStyle,
                  { opacity: pressed ? 0.65 : 1 },
                ]}
              >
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
                  <Icon name="plus" size={18} color={colors.textMuted} />
                </View>
                <Text style={[styles.logoPickText, { color: colors.text }]}>
                  添加到桌面
                </Text>
                <Icon name="chevronRight" size={16} color={colors.textMuted} />
              </Pressable>
              </>
            ) : null}
        </SettingsGroup>

        <SettingsGroup
          icon="sparkle"
          title="外观"
          summary={appearanceSummary}
          expanded={openGroup === 'appearance'}
          onToggle={() => toggleGroup('appearance')}
        >
            {renderSegmented(
              '背景主题',
              themeOptions,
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
              stageOptions,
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
              landscapeOptions,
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
        </SettingsGroup>

        <SettingsGroup
          icon="play"
          title="播放"
          summary={playbackSummary}
          expanded={openGroup === 'playback'}
          onToggle={() => toggleGroup('playback')}
        >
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
        </SettingsGroup>

        <SettingsGroup
          icon="trash"
          title="数据"
          expanded={openGroup === 'data'}
          onToggle={() => toggleGroup('data')}
        >
          {renderActionRow(
            'trash',
            '清空本地数据',
            () => setClearVisible(true),
            'danger',
            true,
          )}
        </SettingsGroup>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="下载管理"
          onPress={() => navigation.push({ name: 'downloadManager' })}
          style={({ pressed }) => [
            styles.entryRow,
            { opacity: pressed ? 0.7 : 1 },
          ]}
        >
          <View
            style={[
              styles.entryIcon,
              { backgroundColor: withAlpha(cardTint.ink, 0.16) },
            ]}
          >
            <Icon name="download" size={15} color={cardTint.ink} />
          </View>
          <Text style={[styles.entryTitle, { color: colors.text }]}>
            下载管理
          </Text>
          <Text style={[styles.entrySummary, { color: colors.textMuted }]}>
            {downloads.length > 0 ? `${downloads.length} 首` : '0 首'}
          </Text>
          <Icon name="chevronRight" size={18} color={colors.textMuted} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="关于 APP"
          onPress={() => navigation.push({ name: 'about' })}
          style={({ pressed }) => [
            styles.entryRow,
            { opacity: pressed ? 0.7 : 1 },
          ]}
        >
          <View
            style={[
              styles.entryIcon,
              { backgroundColor: withAlpha(cardTint.ink, 0.16) },
            ]}
          >
            <Icon name="info" size={15} color={cardTint.ink} />
          </View>
          <Text style={[styles.entryTitle, { color: colors.text }]}>
            关于 APP
          </Text>
          {availableUpdate ? <View style={styles.updateBadge} /> : null}
          <Text style={[styles.entrySummary, { color: colors.textMuted }]}>
            {appVersion}
          </Text>
          <Icon name="chevronRight" size={18} color={colors.textMuted} />
        </Pressable>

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
            label: '确认清空（不可恢复）',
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
  segmentStack: {
    flexDirection: 'column',
    gap: space[6],
    paddingHorizontal: space[4],
    paddingVertical: space[10],
  },
  segmentPad: { flex: 1 },
  segmentDot: { width: 6, height: 6, borderRadius: 3 },
  segmentText: { fontSize: 13, fontWeight: '600' },
  segmentTextStack: { fontSize: 13 },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[10],
    minHeight: 54,
  },
  actionText: { flex: 1, fontSize: 14, fontWeight: '600' },
  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[8],
    marginTop: space[10],
    paddingVertical: space[10],
    paddingHorizontal: space[2],
  },
  entryIcon: {
    width: 26,
    height: 26,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  entryTitle: { fontSize: 15, fontWeight: '800', letterSpacing: 0.4 },
  entrySummary: {
    flex: 1,
    textAlign: 'right',
    fontSize: 13,
    fontWeight: '500',
    marginRight: space[2],
  },
  updateBadge: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#ef4444',
  },
  logoPreviewRow: {
    alignItems: 'center',
    paddingTop: space[14],
    paddingBottom: space[12],
  },
  logoStage: {
    padding: space[10],
    borderRadius: radius[20],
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
  footer: { fontSize: 13, letterSpacing: 0.6 },
});
