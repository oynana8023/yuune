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
import { AmbientBackdrop } from '../../design/components/AmbientBackdrop';
import { EmptyState } from '../../design/components/EmptyState';
import { Icon } from '../../design/components/Icon';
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
  const { colors, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { searchLocal } = useLibrary();
  const { searchPlugins, plugins } = usePlugins();
  const { playTrack, currentTrack, status } = usePlayer();
  const { openTrackMenu } = useTrackMenu();

  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState<UnifiedSearchResult | null>(null);
  const requestIdRef = useRef(0);
  const playing = status === 'playing' || status === 'buffering';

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
          <View style={styles.groupTitleRow}>
            <View
              style={[styles.groupMark, { backgroundColor: colors.accent }]}
            />
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              {item.title}
            </Text>
          </View>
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
          icon="search"
          title="没有找到相关音乐"
          description="换个关键词试试，或检查插件是否已启用"
        />
      );
    }
    if (item.type === 'pluginHint') {
      return (
        <View
          style={[
            styles.pluginHint,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              shadowColor: colors.shadow,
              shadowOpacity: mode === 'dark' ? 0.4 : 0.1,
            },
          ]}
        >
          <View
            style={[
              styles.pluginHintIcon,
              { backgroundColor: colors.accentSoft },
            ]}
          >
            <Icon name="sparkle" size={20} color={colors.accent} />
          </View>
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
    const active = currentTrack?.id === item.track.id;
    return (
      <TrackRow
        track={item.track}
        showCover
        active={active}
        playing={playing}
        onPress={() => {
          void playTrack(item.track, item.context);
        }}
        onMore={() => openTrackMenu(item.track)}
      />
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <AmbientBackdrop intensity={0.8} />
      <View style={[styles.header, { paddingTop: insets.top + space[16] }]}>
        <Text style={[styles.heading, { color: colors.text }]}>搜索</Text>
        <View
          style={[
            styles.searchBox,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              shadowColor: colors.shadow,
              shadowOpacity: mode === 'dark' ? 0.4 : 0.1,
            },
          ]}
        >
          <Icon name="search" size={18} color={colors.textMuted} />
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
            style={[styles.input, { color: colors.text }]}
          />
        </View>
      </View>

      {!query.trim() ? (
        <View style={styles.stateWrap}>
          <EmptyState
            icon="search"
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
          <View
            style={[
              styles.loadingBox,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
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
    paddingBottom: space[8],
  },
  heading: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: space[14],
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space[16],
    minHeight: 52,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5,
  },
  input: {
    flex: 1,
    paddingVertical: space[12],
    paddingHorizontal: 0,
    marginLeft: space[10],
    fontSize: 15,
    minHeight: 48,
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: space[20],
    borderRadius: radius[24],
    borderWidth: StyleSheet.hairlineWidth,
    gap: space[12],
  },
  loadingText: {
    fontSize: 13,
  },
  groupTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  groupMark: {
    width: 4,
    height: 15,
    borderRadius: radius.full,
    marginRight: space[8],
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: space[22],
    marginBottom: space[6],
  },
  groupNote: {
    fontSize: 12,
    paddingVertical: space[12],
  },
  pluginHint: {
    marginTop: space[24],
    alignItems: 'center',
    gap: space[12],
    padding: space[20],
    borderRadius: radius[24],
    borderWidth: StyleSheet.hairlineWidth,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  pluginHintIcon: {
    width: 48,
    height: 48,
    borderRadius: radius[16],
    alignItems: 'center',
    justifyContent: 'center',
  },
  pluginHintText: {
    fontSize: 12,
    lineHeight: 19,
    textAlign: 'center',
  },
});
