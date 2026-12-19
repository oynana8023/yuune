import React, { useState } from 'react';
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
import { PageHeader } from '../../design/components/PageHeader';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { useNavigation } from '../navigation/NavigationProvider';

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
  const { plugins, resetPlugins } = usePlugins();
  const { resetPlayer, showNotice } = usePlayer();
  const [clearVisible, setClearVisible] = useState(false);

  const enabledPlugins = plugins.filter(item => item.enabled).length;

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
    description: string,
    value: boolean,
    onChange: (next: boolean) => void,
  ) => (
    <View style={styles.switchRow}>
      <View style={styles.switchInfo}>
        <Text style={[styles.rowLabel, { color: colors.text }]}>{label}</Text>
        <Text style={[styles.rowDesc, { color: colors.textMuted }]}>
          {description}
        </Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.border, true: colors.accent }}
        thumbColor={colors.surface}
      />
    </View>
  );

  const handleClearData = () => {
    setClearVisible(false);
    void (async () => {
      await resetUserData();
      resetPlugins();
      resetSettings();
      await resetPlayer();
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
            '从当前封面提取主色，实时驱动界面主色',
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
            '关闭页面和播放器的展开过渡动画',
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
                { value: 'minimal', label: '留白' },
                { value: 'cover', label: '封面' },
                { value: 'theater', label: '歌词剧场' },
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
            '新开始播放时默认开启随机顺序',
            settings.playback.defaultShuffle,
            next => {
              updateSettings(prev => ({
                ...prev,
                playback: { ...prev.playback, defaultShuffle: next },
              }));
            },
          )}
          {renderSwitchRow(
            '状态栏歌词',
            '播放时在系统通知栏显示当前歌词行（需歌词插件支持）',
            settings.playback.statusBarLyrics,
            next => {
              updateSettings(prev => ({
                ...prev,
                playback: { ...prev.playback, statusBarLyrics: next },
              }));
            },
          )}
        </View>

        <Text style={[styles.groupTitle, { color: colors.textMuted }]}>
          音源
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="插件管理"
            onPress={() => navigation.push({ name: 'plugins' })}
            style={({ pressed }) => [
              styles.entryRow,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Text style={[styles.rowLabel, { color: colors.text }]}>
              插件管理
            </Text>
            <Text style={[styles.entryHint, { color: colors.textMuted }]}>
              {enabledPlugins}/{plugins.length} 已启用 ›
            </Text>
          </Pressable>
          <Text style={[styles.note, { color: colors.textMuted }]}>
            予音本体不内置任何音源。插件通过声明式请求模板取源，只负责搜索与解析，不破解
            VIP、不提供下载。
          </Text>
        </View>

        <Text style={[styles.groupTitle, { color: colors.textMuted }]}>
          隐私
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.note, { color: colors.textMuted }]}>
            歌单、收藏、播放记录和设置全部只保存在本机，不联网上报，不接入统计或广告
            SDK，不采集任何隐私数据。网络仅用于插件取源、在线补齐本地歌曲信息与加载封面。
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="清空本地数据"
            onPress={() => setClearVisible(true)}
            style={({ pressed }) => [
              styles.clearRow,
              {
                borderTopColor: colors.border,
                opacity: pressed ? 0.6 : 1,
              },
            ]}
          >
            <Text style={[styles.clearText, { color: colors.danger }]}>
              清空本地数据
            </Text>
            <Text style={[styles.entryHint, { color: colors.textMuted }]}>
              歌单 · 收藏 · 记录 · 插件 · 设置 · 识别缓存
            </Text>
          </Pressable>
        </View>

        <Text style={[styles.footer, { color: colors.textMuted }]}>
          予音 Yuune 0.0.1
        </Text>
      </ScrollView>

      <ActionSheet
        visible={clearVisible}
        title="清空本地数据"
        onClose={() => setClearVisible(false)}
        actions={[
          {
            label: '确认清空',
            hint: '不会删除本机音乐文件',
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
  rowDesc: {
    marginTop: 4,
    fontSize: 12,
    lineHeight: 18,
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
  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space[8],
    minHeight: 44,
  },
  entryHint: {
    fontSize: 12,
  },
  note: {
    fontSize: 12,
    lineHeight: 19,
    marginTop: space[4],
  },
  clearRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: space[12],
    paddingTop: space[12],
    borderTopWidth: StyleSheet.hairlineWidth,
    minHeight: 44,
  },
  clearText: {
    fontSize: 14,
    fontWeight: '600',
  },
  footer: {
    marginTop: space[24],
    fontSize: 11,
    textAlign: 'center',
    letterSpacing: 1,
  },
});
