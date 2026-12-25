import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Pressable,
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
import { loadJSON, saveJSON, STORAGE_KEYS } from '../../core/storage';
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
import { searchCache } from './searchSession';

type SearchListItem =
  | { type: 'header'; key: string; title: string; loading?: boolean }
  | { type: 'note'; key: string; text: string }
  | { type: 'track'; key: string; track: Track; context: Track[] }
  | { type: 'empty'; key: string }
  | { type: 'pluginHint'; key: string };

const MAX_HISTORY = 12;

export function SearchScreen() {
  const { colors, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { searchLocal } = useLibrary();
  const { searchPlugins, plugins } = usePlugins();
  const { playTrack, currentTrack, status } = usePlayer();
  const { openTrackMenu } = useTrackMenu();

  const [query, setQuery] = useState(searchCache.query);
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState<UnifiedSearchResult | null>(
    searchCache.result,
  );
  const [history, setHistory] = useState<string[]>([]);
  const requestIdRef = useRef(0);
  const playing = status === 'playing' || status === 'buffering';

  useEffect(() => {
    let alive = true;
    loadJSON<string[]>(STORAGE_KEYS.searchHistory, []).then(stored => {
      if (!alive || !Array.isArray(stored)) {
        return;
      }
      const cleaned = stored
        .filter((item): item is string => typeof item === 'string')
        .map(item => item.trim())
        .filter(Boolean)
        .slice(0, MAX_HISTORY);
      setHistory(cleaned);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    searchCache.query = query;
  }, [query]);

  useEffect(() => {
    searchCache.result = result;
  }, [result]);

  const recordHistory = useCallback((value: string) => {
    const trimmed = value.trim();
    if (!trimmed) {
      return;
    }
    setHistory(prev => {
      const lower = trimmed.toLowerCase();
      const next = [
        trimmed,
        ...prev.filter(item => item.toLowerCase() !== lower),
      ].slice(0, MAX_HISTORY);
      void saveJSON(STORAGE_KEYS.searchHistory, next);
      return next;
    });
  }, []);

  const clearHistory = useCallback(() => {
    setHistory([]);
    void saveJSON(STORAGE_KEYS.searchHistory, []);
  }, []);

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
      recordHistory(trimmed);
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
  }, [query, recordHistory, searchLocal, searchPlugins]);

  const enabledPlugins = plugins.filter(
    item => item.enabled && item.manifest.capabilities.includes('search'),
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
      return <EmptyState icon="search" title="没有找到相关音乐" />;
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
          recordHistory(query);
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
        <View style={styles.headingRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="返回"
            hitSlop={8}
            onPress={navigation.backFromSearch}
            style={({ pressed }) => [
              styles.searchBack,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                shadowColor: colors.shadow,
                shadowOpacity: mode === 'dark' ? 0.35 : 0.1,
                transform: [{ scale: pressed ? 0.92 : 1 }],
              },
            ]}
          >
            <Icon name="back" size={19} color={colors.text} />
          </Pressable>
          <Text style={[styles.heading, { color: colors.text }]}>搜索</Text>
        </View>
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
            placeholder="搜索歌曲、歌手、专辑"
            placeholderTextColor={colors.textMuted}
            returnKeyType="search"
            autoCorrect={false}
            autoCapitalize="none"
            clearButtonMode="while-editing"
            onSubmitEditing={() => {
              recordHistory(query);
              Keyboard.dismiss();
            }}
            style={[styles.input, { color: colors.text }]}
          />
          {query.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="清除搜索内容"
              hitSlop={8}
              onPress={() => setQuery('')}
            >
              <Icon name="close" size={16} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {!query.trim() ? (
        history.length > 0 ? (
          <ScrollView
            style={styles.historyScroll}
            contentContainerStyle={styles.historyContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.historyHeader}>
              <Text style={[styles.historyTitle, { color: colors.textMuted }]}>
                最近搜索
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="清空搜索历史"
                hitSlop={8}
                onPress={clearHistory}
                style={({ pressed }) => [
                  styles.historyClearBtn,
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <Icon name="trash" size={14} color={colors.textMuted} />
                <Text
                  style={[styles.historyClearText, { color: colors.textMuted }]}
                >
                  清空
                </Text>
              </Pressable>
            </View>
            <View style={styles.historyWrap}>
              {history.map(item => (
                <Pressable
                  key={item}
                  accessibilityRole="button"
                  accessibilityLabel={`搜索 ${item}`}
                  onPress={() => setQuery(item)}
                  style={({ pressed }) => [
                    styles.historyChip,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                      opacity: pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  <Icon name="clock" size={14} color={colors.textMuted} />
                  <Text
                    numberOfLines={1}
                    style={[styles.historyText, { color: colors.text }]}
                  >
                    {item}
                  </Text>
                </Pressable>
              ))}
            </View>
            {enabledPlugins.length === 0 ? (
              <View style={styles.historyHint}>
                <PrimaryButton
                  label="安装音源插件"
                  variant="soft"
                  compact
                  onPress={() => navigation.push({ name: 'plugins' })}
                />
              </View>
            ) : null}
          </ScrollView>
        ) : (
          <View style={styles.stateWrap}>
            <EmptyState
              icon="search"
              title="想听点什么？"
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
        )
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
  headingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[12],
    marginBottom: space[14],
  },
  searchBack: {
    width: 38,
    height: 38,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  heading: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: 1,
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
  historyScroll: {
    flex: 1,
  },
  historyContent: {
    paddingHorizontal: space[20],
    paddingTop: space[16],
    paddingBottom: space[32],
  },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: space[12],
    paddingHorizontal: space[2],
  },
  historyTitle: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  historyClearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[4],
  },
  historyClearText: {
    fontSize: 12,
  },
  historyWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space[10],
  },
  historyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[6],
    maxWidth: '100%',
    paddingHorizontal: space[14],
    paddingVertical: space[9],
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  historyText: {
    fontSize: 13,
    fontWeight: '500',
  },
  historyHint: {
    marginTop: space[20],
    flexDirection: 'row',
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
});
