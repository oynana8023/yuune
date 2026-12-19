import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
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
import type { Track } from '../../core/types';
import { EmptyState } from '../../design/components/EmptyState';
import { PrimaryButton } from '../../design/components/PrimaryButton';
import { TrackRow } from '../../design/components/TrackRow';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { useNavigation } from '../navigation/NavigationProvider';
import { useTrackMenu } from '../track/TrackMenuProvider';

type SearchListItem =
  | { type: 'header'; key: string; title: string; loading?: boolean }
  | { type: 'note'; key: string; text: string }
  | { type: 'track'; key: string; track: Track; context: Track[] }
  | { type: 'empty'; key: string }
  | { type: 'pluginHint'; key: string };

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

  const items = useMemo<SearchListItem[]>(() => {
    if (!result) {
      return [];
    }
    const next: SearchListItem[] = [];
    if (result.local.length > 0) {
      next.push({
        type: 'header',
        key: 'header-local',
        title: `本地音乐 · ${result.local.length}`,
      });
      result.local.forEach(track => {
        next.push({
          type: 'track',
          key: `local-${track.id}`,
          track,
          context: result.local,
        });
      });
    }
    result.pluginGroups.forEach(group => {
      next.push({
        type: 'header',
        key: `header-${group.pluginId}`,
        title: `${group.pluginName} · ${group.tracks.length}`,
        loading: searching,
      });
      if (group.error) {
        next.push({
          type: 'note',
          key: `note-${group.pluginId}`,
          text: group.error,
        });
      } else if (group.tracks.length === 0) {
        next.push({
          type: 'note',
          key: `note-${group.pluginId}`,
          text: '该插件没有返回结果',
        });
      } else {
        group.tracks.forEach((track, index) => {
          next.push({
            type: 'track',
            key: `plugin-${group.pluginId}-${track.id}-${index}`,
            track,
            context: group.tracks,
          });
        });
      }
    });
    if (!searching && !hasAnyResult) {
      next.push({ type: 'empty', key: 'empty' });
    }
    if (enabledPlugins.length === 0) {
      next.push({ type: 'pluginHint', key: 'pluginHint' });
    }
    return next;
  }, [result, searching, hasAnyResult, enabledPlugins.length]);

  const renderItem = ({ item }: { item: SearchListItem }) => {
    if (item.type === 'header') {
      return (
        <View style={styles.groupHeader}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            {item.title}
          </Text>
          {item.loading ? (
            <ActivityIndicator size="small" color={colors.textMuted} />
          ) : null}
        </View>
      );
    }
    if (item.type === 'note') {
      return (
        <Text style={[styles.groupNote, { color: colors.textMuted }]}>
          {item.text}
        </Text>
      );
    }
    if (item.type === 'empty') {
      return (
        <EmptyState
          title="没有找到相关音乐"
          description="换个关键词试试，或检查插件是否已启用"
        />
      );
    }
    if (item.type === 'pluginHint') {
      return (
        <View style={styles.pluginHint}>
          <Text style={[styles.pluginHintText, { color: colors.textMuted }]}>
            当前只搜索了本地曲库，还没有启用音源插件
          </Text>
          <PrimaryButton
            label="安装音源插件"
            variant="soft"
            compact
            onPress={() => navigation.push({ name: 'plugins' })}
          />
        </View>
      );
    }
    return (
      <TrackRow
        track={item.track}
        showCover
        active={currentTrack?.id === item.track.id}
        onPress={() => {
          void playTrack(item.track, item.context);
        }}
        onMore={() => openTrackMenu(item.track)}
      />
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: insets.top + space[16] }]}>
        <Text style={[styles.heading, { color: colors.text }]}>搜索</Text>
        <TextInput
          value={query}
          onChangeText={setQuery}
          accessibilityLabel="搜索歌曲"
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

      {!query.trim() ? (
        <View style={styles.stateWrap}>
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
        </View>
      ) : !result ? (
        <View style={styles.stateWrap}>
          <View style={styles.loadingBox}>
            <ActivityIndicator color={colors.accent} />
            <Text style={[styles.loadingText, { color: colors.textMuted }]}>
              正在搜索…
            </Text>
          </View>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={item => item.key}
          renderItem={renderItem}
          extraData={currentTrack?.id ?? null}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          initialNumToRender={16}
        />
      )}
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
  stateWrap: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: space[20],
  },
  loadingBox: {
    alignItems: 'center',
    paddingVertical: space[32],
    gap: space[12],
  },
  loadingText: {
    fontSize: 13,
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
    marginTop: space[20],
  },
  groupNote: {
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
