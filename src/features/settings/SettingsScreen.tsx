import React, { useEffect, useState } from 'react';
import {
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
  type LandscapeLayout,
  type ThemePreference,
} from '../../core/settings/SettingsProvider';
import type { PlayerLayout, RepeatMode } from '../../core/types';
import { withAlpha } from '../../design/color';
import { useCardTint } from '../../design/backdrop/cardTint';
import { ActionSheet } from '../../design/components/ActionSheet';
import { AmbientBackdrop } from '../../design/components/AmbientBackdrop';
import { BrandLogo } from '../../design/components/BrandLogo';
import { CardDecor } from '../../design/components/CardDecor';
import { Icon, type IconName } from '../../design/components/Icon';
import { PageHeader } from '../../design/components/PageHeader';
import { contentMaxWidth, radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import {
  checkOverlayPermission,
  getAppVersion,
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

const BACKDROP_LABELS: Record<BackdropTheme, string> = {
  snow: '飘雪',
  meteor: '流星雨',
  maple: '枫叶',
  sakura: '樱花',
  firefly: '萤火',
  rain: '雨夜',
  none: '关闭',
};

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

  /** 分段选择：标题 + 说明 + 一行胶囊（等宽、整齐） */
  const renderSegmented = (
    label: string,
    options: Option[],
    current: string,
    onSelect: (value: string) => void,
    hint?: string,
    columns?: number,
  ) => (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: colors.text }]}>{label}</Text>
      {hint ? (
        <Text style={[styles.fieldHint, { color: colors.textMuted }]}>{hint}</Text>
      ) : null}
      <View style={styles.segmentRow}>
        {options.map(option => {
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
                // 用 minWidth 控制每行个数：3 列 ~84，4 列 ~66，配合 flexGrow 均分
                { minWidth: columns === 4 ? 66 : 84 },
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
                  style={[styles.segmentDot, { backgroundColor: cardTint.ink }]}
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
      </View>
    </View>
  );

  /** 开关行：图标 + 标题（+说明） + 开关 */
  const renderSwitchRow = (
    label: string,
    value: boolean,
    onChange: (next: boolean) => void,
    hint?: string,
  ) => (
    <View style={styles.switchRow}>
      <View style={styles.switchInfo}>
        <Text style={[styles.fieldLabel, { color: colors.text }]}>{label}</Text>
        {hint ? (
          <Text style={[styles.fieldHint, { color: colors.textMuted }]}>{hint}</Text>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.border, true: cardTint.ink }}
        thumbColor={colors.surface}
      />
    </View>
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
      await resetUserData();
      clearSearchCache();
      await clearLyricBindings();
      resetPlugins();
      resetSettings();
      await resetPlayer();
      void playerSetDesktopLyric(null, false);
      showNotice('本地数据已清空');
    })();
  };

  const themeName =
    BACKDROP_LABELS[settings.appearance.backdropTheme] ?? '飘雪';
  const modeName =
    settings.appearance.themeMode === 'system'
      ? '跟随系统'
      : settings.appearance.themeMode === 'dark'
        ? '深色'
        : '浅色';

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
        {/* 当前外观速览：一屏看懂主题与模式 */}
        <View
          style={[
            styles.summaryCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <CardDecor borderRadius={radius[26]} blobSize={210} />
          <View
            style={[
              styles.summaryIcon,
              { backgroundColor: withAlpha(cardTint.ink, 0.18) },
            ]}
          >
            <Icon name="sparkle" size={24} color={cardTint.ink} />
          </View>
          <View style={styles.summaryText}>
            <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>
              当前外观
            </Text>
            <Text style={[styles.summaryValue, { color: colors.text }]}>
              {themeName} · {modeName}
            </Text>
          </View>
          <View
            style={[styles.summarySwatch, { backgroundColor: cardTint.decor }]}
          />
          <View
            style={[
              styles.summarySwatchAlt,
              { backgroundColor: cardTint.decorAlt },
            ]}
          />
        </View>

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
              '全局页面背景，带远景 / 中景 / 近景与动态粒子',
              3,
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
              undefined,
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
              undefined,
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
              '双栏：封面 + 歌词；抽屉：双栏并可从右上展开详情与待播；三栏：封面、歌词、详情与待播三列常驻；沉浸：全屏大字歌词，播放几秒后自动隐藏控件，点画面唤出',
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
              '关闭后歌名与歌手显示在封面下方（沉浸布局与圆盘舞台始终如此）',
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
              '按钮与高亮跟随当前封面颜色',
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
              '关闭粒子与过渡动画',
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
              undefined,
              3,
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
              '以悬浮窗显示歌词，可拖动调整位置',
            )}
          </>,
        )}

        {renderGroup(
          'trash',
          '数据',
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="清空本地数据"
            onPress={() => setClearVisible(true)}
            style={({ pressed }) => [
              styles.clearRow,
              {
                backgroundColor: withAlpha(colors.danger, 0.08),
                opacity: pressed ? 0.6 : 1,
              },
            ]}
          >
            <Icon name="trash" size={17} color={colors.danger} />
            <Text style={[styles.clearText, { color: colors.danger }]}>
              清空本地数据
            </Text>
            <Icon name="chevronRight" size={15} color={colors.danger} />
          </Pressable>,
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
    paddingBottom: space[32],
    // Android 16 大屏（平板 / 折叠屏展开）下限制内容宽度并居中，避免卡片横向拉满变形
    width: '100%',
    maxWidth: contentMaxWidth,
    alignSelf: 'center',
  },
  summaryCard: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius[26],
    borderWidth: StyleSheet.hairlineWidth,
    padding: space[16],
    marginTop: space[6],
    marginBottom: space[8],
    minHeight: 88,
    overflow: 'hidden',
  },
  summaryIcon: {
    width: 46,
    height: 46,
    borderRadius: radius[16],
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: space[12],
  },
  summaryText: { flex: 1 },
  summaryLabel: { fontSize: 12, fontWeight: '600' },
  summaryValue: { marginTop: 3, fontSize: 18, fontWeight: '800' },
  summarySwatch: {
    width: 14,
    height: 14,
    borderRadius: 7,
    marginLeft: space[6],
  },
  summarySwatchAlt: {
    width: 14,
    height: 14,
    borderRadius: 7,
    marginLeft: space[4],
    opacity: 0.7,
  },
  group: { marginTop: space[22] },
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
    paddingVertical: space[6],
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.07,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  field: { paddingVertical: space[12] },
  fieldLabel: { fontSize: 15, fontWeight: '600' },
  fieldHint: { marginTop: space[3], fontSize: 12, lineHeight: 17 },
  segmentRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space[8],
    marginTop: space[10],
  },
  segment: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[5],
    paddingHorizontal: space[8],
    paddingVertical: space[9],
    borderRadius: radius[14],
    borderWidth: StyleSheet.hairlineWidth,
  },
  segmentDot: { width: 6, height: 6, borderRadius: 3 },
  segmentText: { fontSize: 12, fontWeight: '600' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space[12],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(128,128,128,0.12)',
    gap: space[12],
  },
  switchInfo: { flex: 1 },
  clearRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[10],
    minHeight: 48,
    paddingHorizontal: space[12],
    borderRadius: radius[14],
    marginVertical: space[10],
  },
  clearText: { flex: 1, fontSize: 14, fontWeight: '600' },
  footerBrand: {
    marginTop: space[28],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[8],
  },
  footer: { fontSize: 12, letterSpacing: 0.6 },
});
