import React, { useState } from 'react';
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../../core/settings/SettingsProvider';
import { useUpdate } from '../../core/update/UpdateProvider';
import { withAlpha } from '../../design/color';
import { ActionSheet } from '../../design/components/ActionSheet';
import { AmbientBackdrop } from '../../design/components/AmbientBackdrop';
import { BrandLogo } from '../../design/components/BrandLogo';
import { Icon } from '../../design/components/Icon';
import { PageHeader } from '../../design/components/PageHeader';
import { PrimaryButton } from '../../design/components/PrimaryButton';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { usePlayer } from '../../core/player/PlayerProvider';
import { useNavigation } from '../navigation/NavigationProvider';

export function AboutScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { settings, updateSettings } = useSettings();
  const {
    currentVersion,
    availableUpdate,
    checking,
    checkNow,
    ignoreUpdate,
  } = useUpdate();
  const { showNotice } = usePlayer();
  const [disclaimerVisible, setDisclaimerVisible] = useState(false);

  const enabled = settings.testing.builtinSourcesEnabled;

  const handleToggle = (next: boolean) => {
    if (next) {
      setDisclaimerVisible(true);
      return;
    }
    updateSettings(prev => ({
      ...prev,
      testing: { ...prev.testing, builtinSourcesEnabled: false },
    }));
    showNotice('已停用内置测试音源');
  };

  const handleCheck = async () => {
    const release = await checkNow(true);
    if (release) {
      showNotice(`发现新版本 v${release.version}`);
    } else {
      showNotice('当前已是最新版本');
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
      <PageHeader title="关于 APP" onBack={navigation.pop} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.brandBlock}>
          <BrandLogo size={68} />
          <Text style={[styles.brandName, { color: colors.text }]}>予音 Yuune</Text>
          <Text style={[styles.versionText, { color: colors.textMuted }]}>
            当前版本 v{currentVersion}
          </Text>
        </View>

        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.row}>
            <View style={styles.rowMain}>
              <Icon name="refresh" size={18} color={colors.accent} />
              <Text style={[styles.rowTitle, { color: colors.text }]}>
                在线更新
              </Text>
              {availableUpdate ? <View style={styles.badge} /> : null}
            </View>
            <Text style={[styles.rowHint, { color: colors.textMuted }]}>
              {availableUpdate ? `v${availableUpdate.version}` : '已是最新'}
            </Text>
          </View>
          <Text style={[styles.desc, { color: colors.textMuted }]}>
            每 7 天静默检测一次，不弹窗打扰；发现新版本时仅在设置与关于页显示红点。
          </Text>
          {availableUpdate ? (
            <View style={styles.actionStack}>
              <PrimaryButton
                label={`前往更新 v${availableUpdate.version}`}
                compact
                onPress={() => {
                  void Linking.openURL(availableUpdate.url);
                }}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="忽略此次更新"
                onPress={() => {
                  ignoreUpdate();
                  showNotice('已忽略此次更新，7 天后再提示');
                }}
                style={({ pressed }) => [
                  styles.ignoreButton,
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <Text style={[styles.ignoreText, { color: colors.textMuted }]}>
                  忽略此次更新
                </Text>
              </Pressable>
              {availableUpdate.notes ? (
                <Text
                  numberOfLines={6}
                  style={[styles.releaseNotes, { color: colors.textMuted }]}
                >
                  {availableUpdate.notes}
                </Text>
              ) : null}
            </View>
          ) : (
            <PrimaryButton
              label={checking ? '正在检查…' : '立即检查更新'}
              compact
              variant="soft"
              disabled={checking}
              onPress={() => void handleCheck()}
            />
          )}
        </View>

        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.row}>
            <View style={styles.rowMain}>
              <Icon name="sparkle" size={18} color={colors.accent} />
              <Text style={[styles.rowTitle, { color: colors.text }]}>
                内置测试音源
              </Text>
            </View>
            <Switch
              value={enabled}
              onValueChange={handleToggle}
              trackColor={{ false: colors.border, true: colors.accent }}
              thumbColor={colors.surface}
            />
          </View>
          <Text style={[styles.desc, { color: colors.textMuted }]}>
            新用户默认不启用内置音源，予音保持空壳。打开此开关即表示已阅读并同意下方免责声明，之后才会启用内置 B站 / 酷我测试音源。
          </Text>
          <View
            style={[
              styles.disclaimerBox,
              { backgroundColor: withAlpha(colors.accent, 0.08) },
            ]}
          >
            <Text style={[styles.disclaimerTitle, { color: colors.text }]}>
              免责声明
            </Text>
            <Text style={[styles.disclaimerText, { color: colors.textMuted }]}>
              内置音源仅用于个人技术测试与功能验证，不提供任何受版权保护内容的破解、绕过或分发；音源可用性由第三方服务决定，与予音开发者无关。请遵守当地法律法规，支持正版音乐。
            </Text>
          </View>
        </View>

        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.rowTitle, { color: colors.text }]}>
            酷狗概念版接口评测
          </Text>
          <Text style={[styles.desc, { color: colors.textMuted }]}>
            结论：不接入。其扫码登录与取链均为非官方私有协议，签到会员属 App 内权益，第三方调用存在账号风控与版权风险；无源曲目已可通过「用酷狗音乐播放」直达官方 App。
          </Text>
        </View>

        <Text style={[styles.footer, { color: colors.textMuted }]}>
          予音 Yuune · 本地优先的个人音乐播放器
        </Text>
      </ScrollView>

      <ActionSheet
        visible={disclaimerVisible}
        title="启用内置测试音源"
        onClose={() => setDisclaimerVisible(false)}
        actions={[
          {
            label: '我已知悉并同意免责声明',
            hint: '仅用于功能测试，与开发者无关',
            onPress: () => {
              setDisclaimerVisible(false);
              updateSettings(prev => ({
                ...prev,
                testing: {
                  builtinSourcesEnabled: true,
                  disclaimerAcceptedAt: Date.now(),
                },
              }));
              showNotice('已启用内置测试音源');
            },
          },
          { label: '取消', onPress: () => setDisclaimerVisible(false) },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    paddingHorizontal: space[20],
    paddingBottom: space[32],
    gap: space[12],
  },
  brandBlock: {
    alignItems: 'center',
    paddingVertical: space[18],
    gap: space[8],
  },
  brandName: { fontSize: 20, fontWeight: '800', letterSpacing: 0.6 },
  versionText: { fontSize: 12 },
  card: {
    borderRadius: radius[24],
    borderWidth: StyleSheet.hairlineWidth,
    padding: space[16],
    gap: space[10],
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[10],
  },
  rowMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[8],
    flex: 1,
  },
  rowTitle: { fontSize: 15, fontWeight: '700' },
  rowHint: { fontSize: 12 },
  badge: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#ef4444',
  },
  desc: { fontSize: 12, lineHeight: 19 },
  actionStack: { gap: space[8] },
  ignoreButton: { alignItems: 'center', paddingVertical: space[6] },
  ignoreText: { fontSize: 13, fontWeight: '600' },
  releaseNotes: { fontSize: 11, lineHeight: 17 },
  disclaimerBox: {
    borderRadius: radius[14],
    padding: space[12],
    gap: space[4],
  },
  disclaimerTitle: { fontSize: 13, fontWeight: '700' },
  disclaimerText: { fontSize: 11, lineHeight: 18 },
  footer: {
    fontSize: 11,
    textAlign: 'center',
    paddingVertical: space[16],
  },
});
