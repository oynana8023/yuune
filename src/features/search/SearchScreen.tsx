import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLibrary } from '../../core/library/LibraryProvider';
import { usePlayer } from '../../core/player/PlayerProvider';
import { usePlugins } from '../../core/plugins/PluginProvider';
import type { UnifiedSearchResult } from '../../core/search/searchAll';
import { EmptyState } from '../../design/components/EmptyState';
import { PrimaryButton } from '../../design/components/PrimaryButton';
import { TrackRow } from '../../design/components/TrackRow';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { useNavigation } from '../navigation/NavigationProvider';
import { useTrackMenu } from '../track/TrackMenuProvider';

export function SearchScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { searchLocal } = useLibrary();
  const { searchPlugins, plugins } = usePlugins();
  const { playTrack, currentTrack } = usePlayer();
  const { openTrackMenu } = useTrackMenu();

  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState<UnifiedSearchResult | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      requestIdRef.current += 1;
      setResult(null);
      setSearching(false);
      return;
    }
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setSearching(true);
    const timer = setTimeout(async () => {
      const local = searchLocal(trimmed);
      let groups: UnifiedSearchResult['pluginGroups'] = [];
      try {
        groups = await searchPlugins(trimmed);
      } catch {
        groups = [];
      }
      if (requestIdRef.current !== requestId) {
        return;
      }
      setResult({ local, pluginGroups: groups });
      setSearching(false);
    }, 280);
    return () => clearTimeout(timer);
  }, [query, searchLocal, searchPlugins]);

  const enabledPlugins = plugins.filter(
    item =>
      item.enabled &&
      (item.manifest.capabilities.includes('search') ||
        item.manifest.capabilities.includes('resolve')),
  );
  const hasAnyResult = Boolean(
    result &&
      (result.local.length > 0 ||
        result.pluginGroups.some(
          group => group.tracks.length > 0 || Boolean(group.error),
        )),
  );

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: insets.top + space[16] }]}>
        <Text style={[styles.heading, { color: colors.text }]}>搜索</Text>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="搜索本地歌曲或插件音源"
          placeholderTextColor={colors.textMuted}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="while-editing"
          style={[
            styles.input,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              color: colors.text,
            },
          ]}
        />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {!query.trim() ? (
          <EmptyState
            title="想听点什么？"
            description={
              enabledPlugins.length > 0
                ? '输入关键词，本地曲库与已启用的插件音源会同时搜索'
                : '输入关键词搜索本地曲库；安装支持搜索的音源插件后，也能一起搜索外部音源'
            }
            actionLabel={
              enabledPlugins.length === 0 ? '管理音源插件' : undefined
            }
            onAction={
              enabledPlugins.length === 0
                ? () => navigation.push({ name: 'plugins' })
                : undefined
            }
          />
        ) : null}

        {query.trim() && searching && !result ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={colors.accent} />
            <Text style={[styles.loadingText, { color: colors.textMuted }]}>
              正在搜索…
            </Text>
          </View>
        ) : null}

        {result ? (
          <View>
            {result.local.length > 0 ? (
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  本地音乐 · {result.local.length}
                </Text>
                {result.local.map(track => (
                  <TrackRow
                    key={track.id}
                    track={track}
                    showCover
                    active={currentTrack?.id === track.id}
                    onPress={() => {
                      void playTrack(track, result.local);
                    }}
                    onMore={() => openTrackMenu(track)}
                  />
                ))}
              </View>
            ) : null}

            {result.pluginGroups.map(group => (
              <View key={group.pluginId} style={styles.section}>
                <View style={styles.groupHeader}>
                  <Text style={[styles.sectionTitle, { color: colors.text }]}>
                    {group.pluginName} · {group.tracks.length}
                  </Text>
                  {searching ? (
                    <ActivityIndicator size="small" color={colors.textMuted} />
                  ) : null}
                </View>
                {group.error ? (
                  <Text
                    style={[styles.groupError, { color: colors.textMuted }]}
                  >
                    {group.error}
                  </Text>
                ) : group.tracks.length === 0 ? (
                  <Text
                    style={[styles.groupError, { color: colors.textMuted }]}
                  >
                    该插件没有返回结果
                  </Text>
                ) : (
                  group.tracks.map(track => (
                    <TrackRow
                      key={track.id}
                      track={track}
                      showCover
                      active={currentTrack?.id === track.id}
                      onPress={() => {
                        void playTrack(track, group.tracks);
                      }}
                      onMore={() => openTrackMenu(track)}
                    />
                  ))
                )}
              </View>
            ))}

            {!searching && !hasAnyResult ? (
              <EmptyState
                title="没有找到相关音乐"
                description="换个关键词试试，或检查插件是否已启用"
              />
            ) : null}

            {enabledPlugins.length === 0 ? (
              <View style={styles.pluginHint}>
                <Text
                  style={[styles.pluginHintText, { color: colors.textMuted }]}
                >
                  当前只搜索了本地曲库，还没有启用音源插件
                </Text>
                <PrimaryButton
                  label="安装音源插件"
                  variant="soft"
                  compact
                  onPress={() => navigation.push({ name: 'plugins' })}
                />
              </View>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    paddingHorizontal: space[20],
    paddingBottom: space[12],
  },
  heading: {
    fontSize: 20,
    fontWeight: '600',
    marginBottom: space[12],
  },
  input: {
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space[16],
    paddingVertical: space[12],
    fontSize: 14,
    minHeight: 46,
  },
  content: {
    paddingHorizontal: space[20],
    paddingBottom: space[32],
  },
  loadingBox: {
    alignItems: 'center',
    paddingVertical: space[32],
    gap: space[12],
  },
  loadingText: {
    fontSize: 13,
  },
  section: {
    marginTop: space[20],
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: space[8],
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  groupError: {
    fontSize: 12,
    paddingVertical: space[12],
  },
  pluginHint: {
    marginTop: space[24],
    alignItems: 'center',
    gap: space[12],
  },
  pluginHintText: {
    fontSize: 12,
    textAlign: 'center',
  },
});
