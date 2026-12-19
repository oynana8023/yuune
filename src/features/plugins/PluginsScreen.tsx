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
  resolvePluginSource,
  type PluginSourceCandidate,
} from '../../core/plugins/pluginSource';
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
import { SourcePickerModal } from '../../design/components/SourcePickerModal';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { useNavigation } from '../navigation/NavigationProvider';

type InstallMode = 'json' | 'url' | 'repo' | null;

export function PluginsScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const {
    plugins,
    installFromText,
    installFromUrl,
    installFromFile,
    removePlugin,
    setPluginEnabled,
  } = usePlugins();
  const { showNotice } = usePlayer();
  const [installMode, setInstallMode] = useState<InstallMode>(null);
  const [installInitial, setInstallInitial] = useState('');
  const [pickingFile, setPickingFile] = useState(false);
  const [candidates, setCandidates] = useState<PluginSourceCandidate[]>([]);
  const [candidatesRepo, setCandidatesRepo] = useState('');
  const [installingPath, setInstallingPath] = useState<string | null>(null);

  const handleInstall = (value: string) => {
    const mode = installMode;
    setInstallMode(null);
    if (!mode) {
      return;
    }
    void (async () => {
      try {
        if (mode === 'url' || mode === 'repo') {
          showNotice('正在识别音源…');
          const resolution = await resolvePluginSource(value);
          if (resolution.kind === 'candidates') {
            setCandidates(resolution.candidates);
            setCandidatesRepo(resolution.source);
            return;
          }
          const installed = await installFromText(
            resolution.text,
            resolution.source,
          );
          showNotice(`已安装「${installed.manifest.name}」`);
          return;
        }
        const installed = await installFromText(value);
        showNotice(`已安装「${installed.manifest.name}」`);
      } catch (error) {
        showNotice(error instanceof Error ? error.message : '插件安装失败');
      }
    })();
  };

  const handleSelectCandidate = (candidate: PluginSourceCandidate) => {
    if (installingPath) {
      return;
    }
    setInstallingPath(candidate.path);
    void (async () => {
      try {
        const installed = await installFromUrl(candidate.url, candidate.source);
        setCandidates([]);
        setCandidatesRepo('');
        showNotice(`已安装「${installed.manifest.name}」`);
      } catch (error) {
        showNotice(error instanceof Error ? error.message : '插件安装失败');
      } finally {
        setInstallingPath(null);
      }
    })();
  };

  const handlePickFile = () => {
    if (pickingFile) {
      return;
    }
    setPickingFile(true);
    void (async () => {
      try {
        const installed = await installFromFile();
        if (installed) {
          showNotice(`已导入本地插件「${installed.manifest.name}」`);
        }
      } catch (error) {
        showNotice(error instanceof Error ? error.message : '本地插件导入失败');
      } finally {
        setPickingFile(false);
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
            style={styles.headerInstall}
            onPress={() => {
              setInstallInitial('');
              setInstallMode('json');
            }}
          >
            <Icon name="plus" size={14} color={colors.accent} />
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
          <View style={styles.bannerActions}>
            <PrimaryButton
              label={pickingFile ? '选择文件中…' : '导入本地插件'}
              icon="folder"
              compact
              disabled={pickingFile}
              onPress={handlePickFile}
            />
            <PrimaryButton
              label="网络链接"
              icon="link"
              variant="soft"
              compact
              onPress={() => {
                setInstallInitial('');
                setInstallMode('url');
              }}
            />
            <PrimaryButton
              label="GitHub / Gitee 仓库"
              icon="repo"
              variant="soft"
              compact
              onPress={() => {
                setInstallInitial('');
                setInstallMode('repo');
              }}
            />
            <PrimaryButton
              label="粘贴 JSON / JS 清单"
              icon="file"
              variant="ghost"
              compact
              onPress={() => {
                setInstallInitial('');
                setInstallMode('json');
              }}
            />
            <PrimaryButton
              label="填入示例模板"
              icon="sparkle"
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
                      {plugin.engine === 'musicfree' ? 'MusicFree · ' : ''}v
                      {manifest.version}
                      {manifest.author ? ` · ${manifest.author}` : ''}
                    </Text>
                    {plugin.source ? (
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.pluginSource,
                          { color: colors.textMuted },
                        ]}
                      >
                        {plugin.engine === 'musicfree'
                          ? `MusicFree 沙箱 · ${plugin.source}`
                          : plugin.source}
                      </Text>
                    ) : null}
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
        title={
          installMode === 'url'
            ? '从网络链接安装插件'
            : installMode === 'repo'
            ? '从 GitHub / Gitee 仓库安装'
            : '安装插件'
        }
        placeholder={
          installMode === 'url'
            ? 'https://example.com/plugin.json 或 source.js'
            : installMode === 'repo'
            ? 'https://github.com/owner/repo 或 https://gitee.com/owner/repo'
            : '粘贴插件 JSON 清单或 MusicFree .js 脚本…'
        }
        initialValue={installInitial}
        confirmLabel="安装"
        multiline={installMode === 'json'}
        onCancel={() => setInstallMode(null)}
        onConfirm={handleInstall}
      />

      <SourcePickerModal
        visible={candidates.length > 0}
        candidates={candidates}
        repoLabel={candidatesRepo}
        installingPath={installingPath}
        onClose={() => {
          if (!installingPath) {
            setCandidates([]);
            setCandidatesRepo('');
          }
        }}
        onSelect={handleSelectCandidate}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  headerInstall: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[4],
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
  pluginSource: {
    marginTop: 2,
    fontSize: 11,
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
