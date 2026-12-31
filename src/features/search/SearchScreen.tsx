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
import { isCollectionTrack } from '../../core/plugins/yuuneRuntime';
import type { UnifiedSearchResult } from '../../core/search/searchAll';
import { loadJSON, saveJSON, STORAGE_KEYS } from '../../core/storage';
import type { Track } from '../../core/types';
import { AmbientBackdrop } from '../../design/components/AmbientBackdrop';
import { BackButton } from '../../design/components/BackButton';
import { EmptyState } from '../../design/components/EmptyState';
import { haptic } from '../../design/haptics';
import { LoadingState } from '../../design/components/StateView';
import { Icon } from '../../design/components/Icon';
import { PrimaryButton } from '../../design/components/PrimaryButton';
import { TrackRow } from '../../design/components/TrackRow';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { useNavigation } from '../navigation/NavigationProvider';
import { useTrackMenu } from '../track/TrackMenuProvider';
import {
  SEARCH_INITIAL_VISIBLE,
  SEARCH_LOAD_STEP,
  SEARCH_MAX_PAGES,
  searchCache,
} from './searchSession';

type SearchListItem =
  | { type: 'header'; key: string; title: string; loading?: boolean }
  | { type: 'note'; key: string; text: string }
  | { type: 'track'; key: string; track: Track; context: Track[] }
  | { type: 'empty'; key: string }
  | { type: 'pluginHint'; key: string };

const MAX_HISTORY = 12;

/** inStack：作为栈路由从播放页进入时，返回键直接 pop 回播放页。 */
export function SearchScreen({ inStack = false }: { inStack?: boolean } = {}) {
  const { colors, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { searchLocal } = useLibrary();
  const { searchPlugins, plugins } = usePlugins();
  const { playTrack, currentTrack, status } = usePlayer();
  const { openTrackMenu } = useTrackMenu();
  // 用 ref 保存最新检索函数：库元数据更新会重建 searchLocal，不应因此重跑搜索/截断分页
  const searchLocalRef = useRef(searchLocal);
  searchLocalRef.current = searchLocal;
  const searchPluginsRef = useRef(searchPlugins);
  searchPluginsRef.current = searchPlugins;

  const [query, setQuery] = useState(searchCache.query);
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState<UnifiedSearchResult | null>(
    searchCache.result,
  );
  const [history, setHistory] = useState<string[]>([]);
  // 首屏只展示 45 条，用户往下滑时逐批追加（先展示已取回的结果，再按需拉下一页）
  const [visibleLimit, setVisibleLimit] = useState(searchCache.visibleLimit);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreEnded, setLoadMoreEnded] = useState(searchCache.ended);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const pageRef = useRef(searchCache.page);
  const loadingMoreRef = useRef(false);
  const scrollStartedRef = useRef(false);
  const flatListRef = useRef<FlatList<SearchListItem>>(null);
  // 首次挂载时若已有缓存结果（从播放页/其他 Tab 返回），跳过重新搜索并恢复滚动位置
  const skipInitialSearchRef = useRef(
    Boolean(searchCache.result) && searchCache.query.trim() !== '',
  );
  const lastQueryRef = useRef(searchCache.query.trim());
  const restoreCancelledRef = useRef(false);
  const pendingRestoreOffsetRef = useRef(0);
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

  useEffect(() => {
    searchCache.visibleLimit = visibleLimit;
  }, [visibleLimit]);

  useEffect(() => {
    searchCache.ended = loadMoreEnded;
  }, [loadMoreEnded]);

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
    // 从播放页 / 其他 Tab 返回时复用会话缓存：不重搜、不清空已加载的分页，滚动位置由 FlatList 恢复
    if (skipInitialSearchRef.current) {
      skipInitialSearchRef.current = false;
      if (trimmed) {
        return;
      }
    }
    if (!trimmed) {
      requestIdRef.current += 1;
      loadingMoreRef.current = false;
      setLoadingMore(false);
      setLoadMoreEnded(false);
      setLoadMoreError(null);
      setResult(null);
      setSearching(false);
      pageRef.current = 1;
      searchCache.page = 1;
      searchCache.ended = false;
      searchCache.result = null;
      searchCache.scrollOffset = 0;
      pendingRestoreOffsetRef.current = 0;
      setVisibleLimit(SEARCH_INITIAL_VISIBLE);
      lastQueryRef.current = '';
      return;
    }
    const isNewQuery = lastQueryRef.current !== trimmed;
    lastQueryRef.current = trimmed;
    if (isNewQuery) {
      searchCache.scrollOffset = 0;
      restoreCancelledRef.current = true;
      pendingRestoreOffsetRef.current = 0;
      // 新关键词立即清掉旧结果，避免旧结果挂在新增关键词下（含返回页面时读到错配缓存）
      searchCache.result = null;
      setResult(null);
      flatListRef.current?.scrollToOffset({ offset: 0, animated: false });
    }
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    // 新关键词：重置分页/滚动状态，首屏只取第 1 页（45 条）
    pageRef.current = 1;
    searchCache.page = 1;
    searchCache.ended = false;
    loadingMoreRef.current = false;
    scrollStartedRef.current = false;
    setLoadingMore(false);
    setLoadMoreEnded(false);
    setLoadMoreError(null);
    setVisibleLimit(SEARCH_INITIAL_VISIBLE);
    setSearching(true);
    const timer = setTimeout(async () => {
      recordHistory(trimmed);
      const local = searchLocalRef.current(trimmed);
      let groups: UnifiedSearchResult['pluginGroups'] = [];
      try {
        groups = await searchPluginsRef.current(trimmed, 1);
      } catch {
        groups = [];
      }
      if (requestIdRef.current !== requestId) {
        return;
      }
      const nextResult = { local, pluginGroups: groups };
      if (searchCache.query.trim() === trimmed) {
        searchCache.result = nextResult;
      }
      setResult(nextResult);
      setSearching(false);
    }, 240);
    return () => clearTimeout(timer);
  }, [query, recordHistory]);

  const listReady = Boolean(query.trim()) && result !== null;

  // 返回搜索页后把列表滚回离开前的位置，避免默认跳回第一首歌
  useEffect(() => {
    if (!listReady) {
      return;
    }
    const targetOffset = searchCache.scrollOffset;
    if (targetOffset <= 0) {
      return;
    }
    restoreCancelledRef.current = false;
    pendingRestoreOffsetRef.current = targetOffset;
    const tryRestore = () => {
      if (restoreCancelledRef.current || pendingRestoreOffsetRef.current <= 0) {
        return;
      }
      flatListRef.current?.scrollToOffset({
        offset: pendingRestoreOffsetRef.current,
        animated: false,
      });
    };
    const timers = [0, 60, 160, 320, 600, 900].map(delay =>
      setTimeout(tryRestore, delay),
    );
    const settle = setTimeout(() => {
      pendingRestoreOffsetRef.current = 0;
    }, 1200);
    return () => {
      timers.forEach(clearTimeout);
      clearTimeout(settle);
    };
  }, [listReady]);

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

  const loadedTotalTracks = useMemo(() => {
    if (!result) {
      return 0;
    }
    return (
      result.local.length +
      result.pluginGroups.reduce((sum, group) => sum + group.tracks.length, 0)
    );
  }, [result]);

  /**
   * 下滑到底时触发：
   * 1) 已取回但未展示的结果 → 先再放出 30 条（零请求，丝滑）；
   * 2) 全部展示完 → 向音源取下一页，追加合并去重后放出新一批；
   * 3) 下一页没有新结果 / 超过页数上限 → 标记到底。
   */
  const loadMore = useCallback(async () => {
    if (!result || searching || loadingMoreRef.current) {
      return;
    }
    const trimmed = query.trim();
    if (!trimmed) {
      return;
    }
    if (visibleLimit < loadedTotalTracks) {
      setVisibleLimit(Math.min(loadedTotalTracks, visibleLimit + SEARCH_LOAD_STEP));
      return;
    }
    const nextPage = pageRef.current + 1;
    if (nextPage > SEARCH_MAX_PAGES) {
      searchCache.ended = true;
      setLoadMoreEnded(true);
      return;
    }
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setLoadMoreError(null);
    const requestId = requestIdRef.current;
    try {
      const nextGroups = await searchPluginsRef.current(trimmed, nextPage);
      if (requestIdRef.current !== requestId) {
        return;
      }
      let added = 0;
      const merged = result.pluginGroups.map(group => {
        const incoming = nextGroups.find(
          item => item.pluginId === group.pluginId,
        );
        if (!incoming || incoming.error) {
          return group;
        }
        const seen = new Set(group.tracks.map(track => track.id));
        const tracks = [...group.tracks];
        for (const track of incoming.tracks) {
          if (seen.has(track.id)) {
            continue;
          }
          seen.add(track.id);
          tracks.push(track);
        }
        added += tracks.length - group.tracks.length;
        return { ...group, tracks };
      });
      for (const incoming of nextGroups) {
        if (
          incoming.error ||
          incoming.tracks.length === 0 ||
          result.pluginGroups.some(group => group.pluginId === incoming.pluginId)
        ) {
          continue;
        }
        merged.push(incoming);
        added += incoming.tracks.length;
      }
      const failedGroups = nextGroups.filter(group => Boolean(group.error));
      if (added === 0 && failedGroups.length > 0) {
        // 本页全部失败（风控/网络）：不推进页码，提示可重试，避免误判为「已经到底」
        setLoadMoreError(
          failedGroups[0].error || '加载更多失败，点击重试',
        );
        return;
      }
      pageRef.current = nextPage;
      searchCache.page = nextPage;
      if (added === 0) {
        searchCache.ended = true;
        setLoadMoreEnded(true);
        return;
      }
      const mergedResult = { local: result.local, pluginGroups: merged };
      searchCache.result = mergedResult;
      setResult(mergedResult);
      setVisibleLimit(limit => limit + SEARCH_LOAD_STEP);
    } catch (error) {
      if (requestIdRef.current !== requestId) {
        return;
      }
      setLoadMoreError(
        error instanceof Error && error.message
          ? error.message
          : '加载更多失败，点击重试',
      );
    } finally {
      if (requestIdRef.current === requestId) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [query, result, searching, visibleLimit, loadedTotalTracks]);

  const hasMoreToLoad =
    visibleLimit < loadedTotalTracks ||
    (!loadMoreEnded && pageRef.current < SEARCH_MAX_PAGES);

  const items = useMemo<SearchListItem[]>(() => {
    if (!result) {
      return [];
    }
    const next: SearchListItem[] = [];
    // 首屏只放出 limit 条，避免一次性把 100+ 条全部塞进列表
    let renderedTracks = 0;
    const canRender = () => renderedTracks < visibleLimit;
    if (result.local.length > 0) {
      next.push({
        type: 'header',
        key: 'header-local',
        title: `本地音乐 · ${result.local.length}`,
      });
      result.local.forEach(track => {
        if (!canRender()) {
          return;
        }
        renderedTracks++;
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
          if (!canRender()) {
            return;
          }
          renderedTracks++;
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
  }, [result, searching, hasAnyResult, enabledPlugins.length, visibleLimit]);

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
    const isCollection = isCollectionTrack(item.track);
    return (
      <TrackRow
        track={item.track}
        showCover
        badge={isCollection ? '合集' : undefined}
        active={active}
        playing={playing}
        onPress={() => {
          recordHistory(query);
          // 合集/长视频不直接播第一首：进入合集二级页挑选曲目
          if (isCollection) {
            navigation.push({
              name: 'sourceCollection',
              track: item.track,
              fromPlayer: inStack,
            });
            return;
          }
          void playTrack(item.track, item.context);
          // 从播放页点歌手名进来时，点歌后直接回到正在播放
          if (inStack) {
            navigation.pop();
          }
        }}
        onMore={() => openTrackMenu(item.track)}
      />
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <AmbientBackdrop intensity={0.8} />
      <View
        style={[
          styles.safeArea,
          {
            paddingLeft: insets.left,
            paddingRight: insets.right,
            paddingBottom: inStack ? insets.bottom : 0,
          },
        ]}
      >
        <View style={[styles.header, { paddingTop: insets.top + space[16] }]}>
          <View style={styles.headingRow}>
            <BackButton
              onPress={inStack ? navigation.pop : navigation.backFromSearch}
            />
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
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="打开链接导入"
            onPress={() => {
              haptic('light');
              navigation.push({ name: 'linkImport' });
            }}
            style={({ pressed }) => [
              styles.linkImportRow,
              { opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <Icon name="refresh" size={14} color={colors.accent} />
            <Text style={[styles.linkImportText, { color: colors.accent }]}>
              粘贴酷狗 / QQ / 酷我 / 网易云链接，一键导入
            </Text>
          </Pressable>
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
              <LoadingState label="正在搜索…" style={styles.loadingInner} />
            </View>
          </View>
        ) : (
          <FlatList
            ref={flatListRef}
            data={items}
            keyExtractor={item => item.key}
            renderItem={renderItem}
            extraData={currentTrack?.id ?? null}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.content}
            initialNumToRender={16}
            scrollEventThrottle={16}
            onScroll={event => {
              const offset = event.nativeEvent.contentOffset?.y ?? 0;
              if (offset < 0) {
                return;
              }
              if (pendingRestoreOffsetRef.current > 0) {
                // 恢复滚动过程中的中间夹紧位置不覆盖目标，避免把 60 首处记成第 10 首
                if (
                  Math.abs(offset - pendingRestoreOffsetRef.current) < 8
                ) {
                  pendingRestoreOffsetRef.current = 0;
                  searchCache.scrollOffset = offset;
                }
                return;
              }
              searchCache.scrollOffset = offset;
            }}
            onContentSizeChange={() => {
              if (
                !restoreCancelledRef.current &&
                pendingRestoreOffsetRef.current > 0
              ) {
                flatListRef.current?.scrollToOffset({
                  offset: pendingRestoreOffsetRef.current,
                  animated: false,
                });
              }
            }}
            onScrollBeginDrag={() => {
              restoreCancelledRef.current = true;
              pendingRestoreOffsetRef.current = 0;
              scrollStartedRef.current = true;
            }}
            onMomentumScrollBegin={() => {
              scrollStartedRef.current = true;
            }}
            onEndReached={() => {
              if (scrollStartedRef.current) {
                void loadMore();
              }
            }}
            onEndReachedThreshold={0.35}
            ListFooterComponent={
              loadingMore ? (
                <View style={styles.listFooter}>
                  <ActivityIndicator size="small" color={colors.textMuted} />
                  <Text
                    style={[styles.listFooterText, { color: colors.textMuted }]}
                  >
                    正在加载更多…
                  </Text>
                </View>
              ) : loadMoreError ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="重试加载更多"
                  onPress={() => {
                    setLoadMoreError(null);
                    void loadMore();
                  }}
                  style={styles.listFooter}
                >
                  <Text
                    style={[styles.listFooterText, { color: colors.accent }]}
                  >
                    {loadMoreError} · 点击重试
                  </Text>
                </Pressable>
              ) : result &&
                hasAnyResult &&
                !searching &&
                !hasMoreToLoad ? (
                <Text
                  style={[styles.listFooterText, { color: colors.textMuted }]}
                >
                  已经到底了
                </Text>
              ) : undefined
            }
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  linkImportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: space[12],
    alignSelf: 'flex-start',
    paddingHorizontal: space[8],
    paddingVertical: space[4],
    borderRadius: 999,
  },
  linkImportText: {
    fontSize: 12.5,
    fontWeight: '600',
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
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius[24],
    borderWidth: StyleSheet.hairlineWidth,
  },
  loadingInner: {
    paddingVertical: space[20],
    paddingHorizontal: space[24],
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
  listFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[8],
    paddingVertical: space[18],
  },
  listFooterText: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    paddingVertical: space[16],
  },
});
