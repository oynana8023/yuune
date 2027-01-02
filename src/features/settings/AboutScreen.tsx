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
import { useSettings } from '../../core/settings/SettingsProvider';
import { openExternalUrl } from '../../core/utils/openExternal';
import {
  useUpdate,
  type UpdateVariant,
} from '../../core/update/UpdateProvider';
import { ActionSheet } from '../../design/components/ActionSheet';
import { BottomSheet } from '../../design/components/BottomSheet';
import { floatingText } from '../../design/floatingText';
import { BrandLogo } from '../../design/components/BrandLogo';
import { Icon } from '../../design/components/Icon';
import { PageHeader } from '../../design/components/PageHeader';
import { PrimaryButton } from '../../design/components/PrimaryButton';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { usePlayer } from '../../core/player/PlayerProvider';
import { useNavigation } from '../navigation/NavigationProvider';

const REPO_URL = 'https://github.com/oynana8023/yuune';

export function AboutScreen() {
  const { colors, mode } = useTheme();
  const textGlow = floatingText(mode);
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { settings, updateSettings } = useSettings();
  const {
    currentVersion,
    availableUpdate,
    checking,
    checkNow,
    ignoreUpdate,
    apk,
    startDownload,
    installApk,
  } = useUpdate();
  const { showNotice } = usePlayer();
  const [disclaimerVisible, setDisclaimerVisible] = useState(false);
  const [pickerVisible, setPickerVisible] = useState(false);
  const [selectedVariant, setSelectedVariant] = useState<UpdateVariant>('full');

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
      // 只提示新版本，不自动下载：由用户先选完整版 / 精简版，再点下载
      showNotice(`发现新版本 v${release.version}`);
    } else {
      showNotice('当前已是最新版本');
    }
  };

  const openVariantPicker = () => {
    if (!availableUpdate) {
      return;
    }
    const hasLite = Boolean(availableUpdate.liteApkUrl);
    const hasFull = Boolean(availableUpdate.apkUrl);
    const preferLite = currentVersion.includes('lite');
    setSelectedVariant(
      preferLite
        ? hasLite
          ? 'lite'
          : 'full'
        : hasFull
          ? 'full'
          : 'lite',
    );
    setPickerVisible(true);
  };

  const downloadSelectedVariant = () => {
    if (!availableUpdate) {
      return;
    }
    const variant = selectedVariant;
    const url =
      variant === 'lite' ? availableUpdate.liteApkUrl : availableUpdate.apkUrl;
    if (!url) {
      return;
    }
    setPickerVisible(false);
    void startDownload(availableUpdate, variant);
    showNotice(
      `已开始后台下载${variant === 'lite' ? '精简版' : '完整版'}更新包`,
    );
  };

  const variantLabel = (variant: UpdateVariant) =>
    variant === 'lite' ? '精简版' : '完整版';

  const handleInstall = async () => {
    const result = await installApk();
    if (result === 'permission') {
      showNotice('请在系统设置允许安装应用，返回后再次点击安装');
    } else if (result === 'signatureMismatch') {
      // v0.90.0 起改用独立 release 签名：旧签名版本无法直接覆盖安装
      showNotice(
        '更新包签名与当前应用不一致：需先卸载旧版本再安装新版本（卸载会清空本地数据，请自行记录需要的歌单信息）',
      );
    } else if (result === 'failed') {
      showNotice('无法拉起安装器，请重试');
    }
  };

  const formatMB = (bytes: number) =>
    bytes > 0 ? (bytes / (1024 * 1024)).toFixed(1) : '0.0';

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: 'transparent', paddingTop: insets.top },
      ]}
    >
      <PageHeader title="关于 APP" onBack={navigation.pop} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.brandBlock}>
          <BrandLogo size={72} />
          <Text style={[styles.brandName, textGlow, { color: colors.text }]}>
            予音 Yuune
          </Text>
          <Text style={[styles.versionText, textGlow, { color: colors.textMuted }]}>
            v{currentVersion}
          </Text>
        </View>

        <View
          style={[
            styles.card,
            { borderTopColor: colors.border },
          ]}
        >
          <Text style={[styles.cardTitle, textGlow, { color: colors.text }]}>应用简介</Text>
          <Text style={[styles.intro, textGlow, { color: colors.text }]}>
            予音是一款本地优先的个人音乐播放器。支持导入第三方歌单、按需匹配音源、歌词同步、原平台兜底播放与音频下载，界面随所选主题统一变化。
          </Text>
          <View style={styles.infoList}>
            <View style={styles.infoRow}>
              <Text style={[styles.infoLabel, textGlow, { color: colors.textMuted }]}>
                当前版本
              </Text>
              <Text style={[styles.infoValue, textGlow, { color: colors.text }]}>
                v{currentVersion}
              </Text>
            </View>
            <View
              style={[
                styles.infoRow,
                {
                  borderTopWidth: StyleSheet.hairlineWidth,
                  borderTopColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.infoLabel, textGlow, { color: colors.textMuted }]}>
                项目地址
              </Text>
              <Pressable
                accessibilityRole="link"
                accessibilityLabel="打开项目仓库"
                onPress={() => {
                  void openExternalUrl(REPO_URL).then(ok => {
                    if (!ok) {
                      showNotice('没有可打开网页的浏览器');
                    }
                  });
                }}
                style={styles.repoLink}
              >
                <Text style={[styles.infoValue, textGlow, { color: colors.accent }]}>
                  github.com/oynana8023/yuune
                </Text>
                <Icon name="chevronRight" size={14} color={colors.accent} />
              </Pressable>
            </View>
          </View>
        </View>

        <View
          style={[
            styles.card,
            { borderTopColor: colors.border },
          ]}
        >
          <View style={styles.row}>
            <View style={styles.rowMain}>
              <Icon name="refresh" size={18} color={colors.accent} />
              <Text style={[styles.rowTitle, textGlow, { color: colors.text }]}>
                在线更新
              </Text>
              {availableUpdate ? <View style={styles.badge} /> : null}
            </View>
            <Text style={[styles.rowHint, textGlow, { color: colors.textMuted }]}>
              {availableUpdate ? `v${availableUpdate.version}` : '已是最新'}
            </Text>
          </View>
          {availableUpdate ? (
            <View style={styles.actionStack}>
              {apk && apk.version === availableUpdate.version && apk.phase === 'downloading' ? (
                <View style={styles.progressStack}>
                  <View style={[styles.progressTrack, { backgroundColor: colors.border }]}>
                    <View
                      style={[
                        styles.progressFill,
                        {
                          backgroundColor: colors.accent,
                          width: `${Math.min(
                            100,
                            apk.total > 0
                              ? Math.round((apk.received / apk.total) * 100)
                              : 5,
                          )}%` as `${number}%`,
                        },
                      ]}
                    />
                  </View>
                  <Text
                    style={[
                      styles.progressText,
                      textGlow,
                      { color: colors.textMuted },
                    ]}
                  >
                    {`${variantLabel(apk.variant)} · `}
                    {apk.total > 0
                      ? `后台下载中 ${Math.round(
                          (apk.received / apk.total) * 100,
                        )}% · ${formatMB(apk.received)} / ${formatMB(apk.total)} MB`
                      : '正在接续上次进度…'}
                  </Text>
                </View>
              ) : apk && apk.version === availableUpdate.version && apk.phase === 'ready' ? (
                <PrimaryButton
                  label={`安装新版本 v${availableUpdate.version}（${variantLabel(apk.variant)}）`}
                  compact
                  onPress={() => void handleInstall()}
                />
              ) : availableUpdate.apkUrl || availableUpdate.liteApkUrl ? (
                <PrimaryButton
                  label={`选择版本更新 v${availableUpdate.version}`}
                  compact
                  onPress={openVariantPicker}
                />
              ) : (
                <PrimaryButton
                  label={`前往更新 v${availableUpdate.version}`}
                  compact
                  onPress={() => void openExternalUrl(availableUpdate.url)}
                />
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="忽略此次更新"
                onPress={() => {
                  ignoreUpdate();
                  showNotice('已忽略此次更新');
                }}
                style={({ pressed }) => [
                  styles.ignoreButton,
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <Text style={[styles.ignoreText, textGlow, { color: colors.textMuted }]}>
                  忽略此次更新
                </Text>
              </Pressable>
              {availableUpdate.notes ? (
                <Text
                  numberOfLines={6}
                  style={[styles.releaseNotes, textGlow, { color: colors.text }]}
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
            { borderTopColor: colors.border },
          ]}
        >
          <View style={styles.row}>
            <View style={styles.rowMain}>
              <Icon name="sparkle" size={18} color={colors.accent} />
              <Text style={[styles.rowTitle, textGlow, { color: colors.text }]}>
                内置测试音源
              </Text>
            </View>
            <Switch
              value={enabled}
              onValueChange={handleToggle}
              trackColor={{ false: colors.borderStrong, true: colors.accent }}
              thumbColor={colors.surface}
            />
          </View>
          <View
            style={[
              styles.disclaimerBox,
              { borderTopColor: colors.border },
            ]}
          >
            <Text style={[styles.disclaimerTitle, textGlow, { color: colors.text }]}>
              免责声明
            </Text>
            <Text style={[styles.disclaimerText, textGlow, { color: colors.text }]}>
              内置音源仅用于个人技术测试与功能验证，不提供任何受版权保护内容的破解、绕过或分发；音源可用性由第三方服务决定，与予音开发者无关。请遵守当地法律法规，支持正版音乐。
            </Text>
          </View>
        </View>
      </ScrollView>

      <BottomSheet
        visible={pickerVisible}
        title={
          availableUpdate
            ? `选择更新版本 v${availableUpdate.version}`
            : '选择更新版本'
        }
        onClose={() => setPickerVisible(false)}
      >
        {availableUpdate ? (
          <View style={styles.pickerBox}>
            {(
              [
                {
                  key: 'full' as UpdateVariant,
                  label: '完整版',
                  desc: '内置测试音源与完整功能',
                  size: availableUpdate.apkSize,
                  available: Boolean(availableUpdate.apkUrl),
                },
                {
                  key: 'lite' as UpdateVariant,
                  label: '精简版',
                  desc: '体积更小，适合主要用本地与插件音源',
                  size: availableUpdate.liteApkSize,
                  available: Boolean(availableUpdate.liteApkUrl),
                },
              ] as const
            ).map(option => {
              const selected = selectedVariant === option.key;
              return (
                <Pressable
                  key={option.key}
                  accessibilityRole="radio"
                  accessibilityState={{
                    selected,
                    disabled: !option.available,
                  }}
                  accessibilityLabel={option.label}
                  disabled={!option.available}
                  onPress={() => setSelectedVariant(option.key)}
                  style={({ pressed }) => [
                    styles.pickerRow,
                    {
                      borderColor: selected
                        ? colors.accent
                        : colors.border,
                      backgroundColor: selected
                        ? colors.accentSoft
                        : 'transparent',
                      opacity: !option.available
                        ? 0.4
                        : pressed
                          ? 0.7
                          : 1,
                    },
                  ]}
                >
                  <View style={styles.pickerMain}>
                    <View style={styles.pickerTitleRow}>
                      <Text
                        style={[
                          styles.pickerTitle,
                          { color: colors.text },
                        ]}
                      >
                        {option.label}
                      </Text>
                      <Text
                        style={[
                          styles.pickerSize,
                          { color: colors.textMuted },
                        ]}
                      >
                        {option.available
                          ? option.size
                            ? `${formatMB(option.size)} MB`
                            : '可下载'
                          : '本次未提供'}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.pickerDesc,
                        { color: colors.textMuted },
                      ]}
                    >
                      {option.desc}
                    </Text>
                  </View>
                  {selected ? (
                    <Icon name="check" size={18} color={colors.accent} />
                  ) : null}
                </Pressable>
              );
            })}
            <PrimaryButton
              label={`下载${variantLabel(selectedVariant)}`}
              compact
              onPress={downloadSelectedVariant}
            />
          </View>
        ) : null}
      </BottomSheet>

      <ActionSheet
        visible={disclaimerVisible}
        title="启用内置测试音源"
        onClose={() => setDisclaimerVisible(false)}
        actions={[
          {
            label: '我已知悉并同意免责声明',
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
    paddingVertical: space[16],
    gap: space[8],
  },
  brandName: { fontSize: 22, fontWeight: '800', letterSpacing: 0.6 },
  versionText: { fontSize: 14 },
  // 透明悬浮区块：仅用细分隔线与标题分层，不铺底色容器与边框
  card: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: space[14],
    paddingBottom: space[8],
    gap: space[12],
  },
  cardTitle: { fontSize: 16, fontWeight: '800' },
  intro: { fontSize: 14, lineHeight: 22 },
  infoList: { gap: space[6] },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space[8],
  },
  infoLabel: { fontSize: 14 },
  infoValue: { fontSize: 14, fontWeight: '600' },
  repoLink: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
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
  rowHint: { fontSize: 14 },
  badge: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#ef4444',
  },
  actionStack: { gap: space[8] },
  progressStack: { gap: space[8] },
  progressTrack: {
    height: 8,
    borderRadius: radius.full,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.full,
  },
  progressText: { fontSize: 13, fontWeight: '600' },
  ignoreButton: { alignItems: 'center', paddingVertical: space[6] },
  ignoreText: { fontSize: 14, fontWeight: '600' },
  releaseNotes: { fontSize: 13, lineHeight: 20 },
  pickerBox: { gap: space[10], paddingBottom: space[10] },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[10],
    paddingHorizontal: space[14],
    paddingVertical: space[14],
    borderRadius: radius[16],
    borderWidth: StyleSheet.hairlineWidth,
  },
  pickerMain: { flex: 1, gap: space[4] },
  pickerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[8],
  },
  pickerTitle: { fontSize: 16, fontWeight: '800' },
  pickerSize: { fontSize: 13, fontWeight: '600' },
  pickerDesc: { fontSize: 13, lineHeight: 19 },
  disclaimerBox: {
    borderRadius: radius[14],
    padding: space[12],
    gap: space[6],
  },
  disclaimerTitle: { fontSize: 14, fontWeight: '700' },
  disclaimerText: { fontSize: 13, lineHeight: 20 },
});
