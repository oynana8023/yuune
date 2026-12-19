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
import { usePlayer } from '../../core/player/PlayerProvider';
import { usePlugins } from '../../core/plugins/PluginProvider';
import {
  CAPABILITY_LABELS,
  type PluginCapability,
} from '../../core/plugins/pluginRuntime';
import { EXAMPLE_PLUGIN_JSON } from '../../core/plugins/examplePlugin';
import { AmbientBackdrop } from '../../design/components/AmbientBackdrop';
import { EmptyState } from '../../design/components/EmptyState';
import { Icon } from '../../design/components/Icon';
import { PageHeader } from '../../design/components/PageHeader';
import { PrimaryButton } from '../../design/components/PrimaryButton';
import { PromptModal } from '../../design/components/PromptModal';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { useNavigation } from '../navigation/NavigationProvider';

type InstallMode = 'json' | 'url' | null;

export function PluginsScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const {
    plugins,
    installFromText,
    installFromUrl,
    removePlugin,
    setPluginEnabled,
  } = usePlugins();
  const { showNotice } = usePlayer();
  const [installMode, setInstallMode] = useState<InstallMode>(null);
  const [installInitial, setInstallInitial] = useState('');

  const handleInstall = (value: string) => {
    const mode = installMode;
    setInstallMode(null);
    if (!mode) {
      return;
    }
    void (async () => {
      try {
        const installed =
          mode === 'url'
            ? await installFromUrl(value)
            : await installFromText(value);
        showNotice(`已安装「${installed.manifest.name}」`);
      } catch (error) {
        showNotice(error instanceof Error ? error.message : '插件安装失败');
      }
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
      <PageHeader
        title="音源插件"
        subtitle={`${plugins.length} 个插件`}
        onBack={navigation.pop}
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="安装插件"
            hitSlop={8}
            onPress={() => {
              setInstallInitial('');
              setInstallMode('json');
            }}
          >
            <Text style={[styles.headerAction, { color: colors.accent }]}>
              安装
            </Text>
          </Pressable>
        }
      />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View
          style={[
            styles.banner,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.bannerHeader}>
            <View
              style={[
                styles.bannerIcon,
                { backgroundColor: colors.accentSoft },
              ]}
            >
              <Icon name="sparkle" size={20} color={colors.accent} />
            </View>
            <Text style={[styles.bannerTitle, { color: colors.text }]}>
              音源插件
            </Text>
          </View>
          <Text style={[styles.bannerText, { color: colors.textMuted }]}>
            予音本体不内置任何音源。插件用声明式 JSON
            描述请求模板与字段映射，宿主不执行任意脚本；只有启用且声明了对应能力的插件才参与搜索和播放。
          </Text>
          <View style={styles.bannerActions}>
            <PrimaryButton
              label="粘贴清单安装"
              variant="soft"
              compact
              onPress={() => {
                setInstallInitial('');
                setInstallMode('json');
              }}
            />
            <PrimaryButton
              label="从链接安装"
              variant="soft"
              compact
              onPress={() => {
                setInstallInitial('');
                setInstallMode('url');
              }}
            />
            <PrimaryButton
              label="填入示例模板"
              variant="ghost"
              compact
              onPress={() => {
                setInstallInitial(EXAMPLE_PLUGIN_JSON);
                setInstallMode('json');
              }}
            />
          </View>
        </View>

        {plugins.length === 0 ? (
          <EmptyState
            title="还没有安装插件"
            description="安装一个支持搜索与解析的音源插件后，就能在搜索页一起搜索外部音源，并在曲目菜单里同歌换源"
            actionLabel="安装插件"
            onAction={() => {
              setInstallInitial('');
              setInstallMode('json');
            }}
          />
        ) : (
          plugins.map(plugin => {
            const { manifest, enabled } = plugin;
            return (
              <View
                key={manifest.id}
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <View style={styles.cardHeader}>
                  <View
                    style={[
                      styles.pluginBadge,
                      { backgroundColor: colors.accentSoft },
                    ]}
                  >
                    <Icon name="sparkle" size={20} color={colors.accent} />
                  </View>
                  <View style={styles.cardTitleCol}>
                    <Text
                      numberOfLines={1}
                      style={[styles.pluginName, { color: colors.text }]}
                    >
                      {manifest.name}
                    </Text>
                    <Text
                      style={[styles.pluginMeta, { color: colors.textMuted }]}
                    >
                      v{manifest.version}
                      {manifest.author ? ` · ${manifest.author}` : ''}
                    </Text>
                  </View>
                  <Switch
                    value={enabled}
                    onValueChange={next => setPluginEnabled(manifest.id, next)}
                    trackColor={{
                      false: colors.border,
                      true: colors.accent,
                    }}
                    thumbColor={colors.surface}
                  />
                </View>
                {manifest.description ? (
                  <Text
                    style={[styles.description, { color: colors.textMuted }]}
                  >
                    {manifest.description}
                  </Text>
                ) : null}
                <View style={styles.capRow}>
                  {manifest.capabilities.map(capability => (
                    <View
                      key={capability}
                      style={[
                        styles.capChip,
                        { backgroundColor: colors.accentSoft },
                      ]}
                    >
                      <Text style={[styles.capText, { color: colors.accent }]}>
                        {CAPABILITY_LABELS[capability as PluginCapability]}
                      </Text>
                    </View>
                  ))}
                </View>
                <View style={styles.cardFooter}>
                  <Text style={[styles.pluginId, { color: colors.textMuted }]}>
                    {manifest.id}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`卸载 ${manifest.name}`}
                    hitSlop={8}
                    onPress={() => {
                      removePlugin(manifest.id);
                      showNotice(`已卸载「${manifest.name}」`);
                    }}
                  >
                    <Text style={[styles.removeText, { color: colors.danger }]}>
                      卸载
                    </Text>
                  </Pressable>
                </View>
              </View>
            );
          })
        )}
      </ScrollView>

      <PromptModal
        visible={installMode !== null}
        title={installMode === 'url' ? '从链接安装插件' : '安装插件'}
        placeholder={
          installMode === 'url'
            ? 'https://example.com/plugin.json'
            : '粘贴插件 JSON 清单…'
        }
        initialValue={installInitial}
        confirmLabel="安装"
        multiline={installMode !== 'url'}
        onCancel={() => setInstallMode(null)}
        onConfirm={handleInstall}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  headerAction: {
    fontSize: 13,
    fontWeight: '600',
  },
  content: {
    paddingHorizontal: space[20],
    paddingBottom: space[32],
  },
  banner: {
    padding: space[18],
    borderRadius: radius[24],
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  bannerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[10],
    marginBottom: space[10],
  },
  bannerIcon: {
    width: 40,
    height: 40,
    borderRadius: radius[14],
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  bannerText: {
    fontSize: 12,
    lineHeight: 20,
  },
  bannerActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space[8],
    marginTop: space[14],
  },
  card: {
    marginTop: space[14],
    padding: space[18],
    borderRadius: radius[24],
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pluginBadge: {
    width: 42,
    height: 42,
    borderRadius: radius[14],
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: space[12],
  },
  cardTitleCol: {
    flex: 1,
    marginRight: space[12],
  },
  pluginName: {
    fontSize: 16,
    fontWeight: '600',
  },
  pluginMeta: {
    marginTop: 2,
    fontSize: 12,
  },
  description: {
    marginTop: space[8],
    fontSize: 12,
    lineHeight: 19,
  },
  capRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space[8],
    marginTop: space[12],
  },
  capChip: {
    paddingHorizontal: space[10],
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  capText: {
    fontSize: 11,
    fontWeight: '600',
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: space[12],
    paddingTop: space[12],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(128,128,128,0.15)',
    minHeight: 36,
  },
  pluginId: {
    fontSize: 11,
    flex: 1,
    marginRight: space[12],
  },
  removeText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
