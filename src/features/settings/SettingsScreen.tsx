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
  type ThemePreference,
} from '../../core/settings/SettingsProvider';
import type { PlayerLayout, RepeatMode } from '../../core/types';
import { ActionSheet } from '../../design/components/ActionSheet';
import { AmbientBackdrop } from '../../design/components/AmbientBackdrop';
import { BrandLogo } from '../../design/components/BrandLogo';
import { PageHeader } from '../../design/components/PageHeader';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import {
  checkOverlayPermission,
  playerSetDesktopLyric,
  requestOverlayPermission,
} from '../../native/bridge';
import { useNavigation } from '../navigation/NavigationProvider';
import { clearSearchCache } from '../search/searchSession';

interface PillOption {
  value: string;
  label: string;
}

export function SettingsScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { settings, updateSettings, resetSettings } = useSettings();
  const { resetUserData } = useLibrary();
  const { resetPlugins } = usePlugins();
  const { resetPlayer, showNotice } = usePlayer();
  const [clearVisible, setClearVisible] = useState(false);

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

  const renderPills = (
    options: PillOption[],
    current: string,
    onSelect: (value: string) => void,
  ) => (
    <View style={styles.pillRow}>
      {options.map(option => {
        const active = option.value === current;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityLabel={option.label}
            onPress={() => onSelect(option.value)}
            style={[
              styles.pill,
              {
                backgroundColor: active ? colors.accentSoft : colors.surfaceAlt,
                borderColor: active ? colors.accent : 'transparent',
              },
            ]}
          >
            <Text
              style={[
                styles.pillText,
                { color: active ? colors.accent : colors.textMuted },
              ]}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );

  const renderSwitchRow = (
    label: string,
    value: boolean,
    onChange: (next: boolean) => void,
  ) => (
    <View style={styles.switchRow}>
      <Text
        style={[styles.rowLabel, styles.switchInfo, { color: colors.text }]}
      >
        {label}
      </Text>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.border, true: colors.accent }}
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
      resetPlugins();
      resetSettings();
      await resetPlayer();
      void playerSetDesktopLyric(null, false);
      showNotice('本地数据已清空');
    })();
  };

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: colors.background, paddingTop: insets.top },
      ]}
    >
      <AmbientBackdrop intensity={0.55} />
      <PageHeader title="设置" onBack={navigation.pop} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Text style={[styles.groupTitle, { color: colors.textMuted }]}>
          外观
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.rowLabel, { color: colors.text }]}>
            主题模式
          </Text>
          <View style={styles.pillWrap}>
            {renderPills(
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
            )}
          </View>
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
          <Text style={[styles.rowLabel, { color: colors.text }]}>
            默认播放页布局
          </Text>
          <View style={styles.pillWrap}>
            {renderPills(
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
            )}
          </View>
        </View>

        <Text style={[styles.groupTitle, { color: colors.textMuted }]}>
          播放
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.rowLabel, { color: colors.text }]}>
            默认播放模式
          </Text>
          <View style={styles.pillWrap}>
            {renderPills(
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
            )}
          </View>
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
        </View>

        <Text style={[styles.groupTitle, { color: colors.textMuted }]}>
          数据
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="清空本地数据"
            onPress={() => setClearVisible(true)}
            style={({ pressed }) => [
              styles.clearRow,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Text style={[styles.clearText, { color: colors.danger }]}>
              清空本地数据
            </Text>
          </Pressable>
        </View>

        <View style={styles.footerBrand}>
          <BrandLogo size={22} />
          <Text style={[styles.footer, { color: colors.textMuted }]}>
            予音 Yuune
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
  },
  groupTitle: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginTop: space[24],
    marginBottom: space[10],
    marginLeft: space[6],
  },
  card: {
    borderRadius: radius[24],
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space[18],
    paddingVertical: space[14],
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  rowLabel: {
    fontSize: 15,
    fontWeight: '600',
  },
  pillWrap: {
    marginTop: space[8],
    marginBottom: space[8],
  },
  pillRow: {
    flexDirection: 'row',
    gap: space[8],
    flexWrap: 'wrap',
  },
  pill: {
    paddingHorizontal: space[14],
    paddingVertical: space[8],
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space[14],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'transparent',
    gap: space[12],
  },
  switchInfo: {
    flex: 1,
  },
  clearRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  clearText: {
    fontSize: 14,
    fontWeight: '600',
  },
  footerBrand: {
    marginTop: space[24],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[8],
  },
  footer: {
    fontSize: 12,
    letterSpacing: 1,
  },
});
