import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  groupTracksByMatch,
  summarizeMatch,
} from '../../core/import/batchMatch';
import { buildPlaylistSections, type MatchFilter } from './sections';
import { useLibrary } from '../../core/library/LibraryProvider';
import { resolvePlaylistCover } from '../../core/library/playlistCover';
import { usePlayer } from '../../core/player/PlayerProvider';
import { withAlpha } from '../../design/color';
import { floatingIcon, floatingText } from '../../design/floatingText';
import { ActionSheet } from '../../design/components/ActionSheet';
import { BottomSheet } from '../../design/components/BottomSheet';
import { Cover } from '../../design/components/Cover';
import { EmptyState } from '../../design/components/EmptyState';
import { Icon } from '../../design/components/Icon';
import { PageHeader } from '../../design/components/PageHeader';
import { PrimaryButton } from '../../design/components/PrimaryButton';
import { PromptModal } from '../../design/components/PromptModal';
import { TrackRow } from '../../design/components/TrackRow';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import type { Track } from '../../core/types';
import { useNavigation } from '../navigation/NavigationProvider';
import { useTrackMenu } from '../track/TrackMenuProvider';

const EMPTY_TRACKS: Track[] = [];
const EMPTY_COVER = { uri: undefined, fallbackUri: undefined };
const trackKeyExtractor = (track: Track) => track.id;

interface RowHandlers {
  track: Track;
  onPress: () => void;
  onMore: () => void;
}

interface PlaylistScreenProps {
  playlistId: string;
}

export function PlaylistScreen({ playlistId }: PlaylistScreenProps) {
  const { colors, mode } = useTheme();
  const textGlow = floatingText(mode);
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const {
    playlists,
    renamePlaylist,
    deletePlaylist,
    removeUnmatchedTracks,
    matchJob,
    matchResult,
    startBatchMatch,
    cancelBatchMatch,
    clearMatchResult,
  } = useLibrary();
  const { playTrack, currentTrack, status, showNotice } = usePlayer();
  const { openTrackMenu } = useTrackMenu();
  const [menuVisible, setMenuVisible] = useState(false);
  const [renameVisible, setRenameVisible] = useState(false);
  // 删除 / 清除不可恢复，先走一次确认弹层再执行
  const [deleteVisible, setDeleteVisible] = useState(false);
  const [clearVisible, setClearVisible] = useState(false);
  const [filter, setFilter] = useState<MatchFilter>('all');

  const playing = status === 'playing' || status === 'buffering';
  const playlist = playlists.find(item => item.id === playlistId);
  const list = playlist?.tracks ?? EMPTY_TRACKS;
  // 稳定引用，供交互回调读取最新曲目而不必在每次歌单更新时重建回调
  const listRef = useRef(list);
  listRef.current = list;

  // 所有重计算只在歌单曲目或筛选条件真正变化时执行，不在匹配进度更新时反复扫全表
  const summary = useMemo(() => summarizeMatch(list), [list]);
  const unmatched = useMemo(
    () => groupTracksByMatch(list).unmatched,
    [list],
  );
  const sections = useMemo(
    () => buildPlaylistSections(list, filter),
    [list, filter],
  );
  const indexById = useMemo(() => {
    const map = new Map<string, number>();
    list.forEach((track, i) => map.set(track.id, i));
    return map;
  }, [list]);
  const cover = useMemo(
    () => (playlist ? resolvePlaylistCover(playlist) : EMPTY_COVER),
    [playlist],
  );
  const firstPlayable = useMemo(
    () => list.find(track => track.source !== 'pending'),
    [list],
  );
  const activeJob = matchJob?.playlistId === playlistId ? matchJob : null;
  const matching = Boolean(activeJob);
  const progress = activeJob?.progress ?? null;
  const activeResult =
    matchResult?.playlistId === playlistId ? matchResult : null;
  const resultVisible = Boolean(activeResult);

  const startMatching = useCallback(() => {
    if (matching || summary.unmatched === 0) {
      return;
    }
    void startBatchMatch(playlistId);
  }, [matching, summary.unmatched, startBatchMatch, playlistId]);

  const handlePlayAll = useCallback(() => {
    if (!firstPlayable) {
      showNotice('歌单里还没有已匹配的歌曲');
      return;
    }
    void playTrack(firstPlayable, listRef.current);
  }, [firstPlayable, playTrack, showNotice]);

  const handleTrackPress = useCallback(
    (track: Track) => {
      // 未匹配曲目不播放、不自动跳第三方 App：灰显提示，由用户主动重新匹配或移除
      if (track.source === 'pending') {
        showNotice('未匹配歌曲暂不可播放，点右侧「⋯」可重新匹配或移除');
        return;
      }
      void playTrack(track, listRef.current);
    },
    [playTrack, showNotice],
  );

  // 固定每行的回调引用，让 React.memo(TrackRow) 在滚动与进度刷新时真正跳过无关行
  const rowHandlersRef = useRef<{
    playlistId: string;
    map: Map<string, RowHandlers>;
  }>({ playlistId: '', map: new Map() });
  const getRowHandlers = useCallback(
    (track: Track): RowHandlers => {
      const cache = rowHandlersRef.current;
      if (cache.playlistId !== playlistId) {
        cache.playlistId = playlistId;
        cache.map.clear();
      }
      const hit = cache.map.get(track.id);
      if (hit && hit.track === track) {
        return hit;
      }
      const entry: RowHandlers = {
        track,
        onPress: () => handleTrackPress(track),
        onMore: () => openTrackMenu(track, { playlistId }),
      };
      cache.map.set(track.id, entry);
      return entry;
    },
    [playlistId, handleTrackPress, openTrackMenu],
  );

  const renderItem = useCallback(
    ({ item }: { item: Track }) => {
      const handlers = getRowHandlers(item);
      return (
        <TrackRow
          track={item}
          index={indexById.get(item.id) ?? 0}
          active={currentTrack?.id === item.id}
          playing={playing}
          onPress={handlers.onPress}
          onMore={handlers.onMore}
        />
      );
    },
    [getRowHandlers, indexById, currentTrack?.id, playing],
  );

  const cardTintInk = colors.accent;

  if (!playlist) {
    return (
      <View
        style={[
          styles.root,
          { backgroundColor: 'transparent', paddingTop: insets.top },
        ]}
      >
        <PageHeader title="歌单" onBack={navigation.pop} />
        <View style={styles.emptyWrap}>
          <EmptyState
            icon="disc"
            title="歌单不存在"
            actionLabel="返回"
            onAction={navigation.pop}
          />
        </View>
      </View>
    );
  }

  const renderFilter = (key: MatchFilter, label: string, count: number) => {
    const active = filter === key;
    return (
      <Pressable
        key={key}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: active }}
        onPress={() => setFilter(key)}
        style={[
          styles.filterChip,
          {
            backgroundColor: active
              ? withAlpha(cardTintInk, mode === 'dark' ? 0.28 : 0.16)
              : 'transparent',
            borderColor: active ? cardTintInk : colors.border,
          },
        ]}
      >
        <Text
          style={[
            styles.filterText,
            textGlow,
            { color: active ? cardTintInk : colors.textMuted },
          ]}
        >
          {label} {count}
        </Text>
      </Pressable>
    );
  };

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: 'transparent', paddingTop: insets.top },
      ]}
    >
      <PageHeader
        title={playlist.name}
        subtitle={`${list.length} 首 · 已匹配 ${summary.matched} / 未匹配 ${summary.unmatched}`}
        onBack={navigation.pop}
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="歌单操作"
            hitSlop={8}
            onPress={() => setMenuVisible(true)}
            style={({ pressed }) => [
              styles.moreButton,
              floatingIcon(mode),
              {
                opacity: pressed ? 0.55 : 1,
                transform: [{ scale: pressed ? 0.9 : 1 }],
              },
            ]}
          >
            <Icon name="more" size={21} color={colors.text} />
          </Pressable>
        }
      />

      {list.length === 0 ? (
        <View style={styles.emptyWrap}>
          <EmptyState
            icon="disc"
            title="歌单还是空的"
            actionLabel="去曲库添加"
            onAction={() => navigation.push({ name: 'library' })}
          />
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={trackKeyExtractor}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          // 窗口只保留视口附近单元格；匹配进度不再作为 extraData，避免每完成一首全表重渲染
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={7}
          updateCellsBatchingPeriod={50}
          removeClippedSubviews
          extraData={`${currentTrack?.id ?? ''}|${filter}`}
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <EmptyState icon="disc" title="这个分组暂时没有歌曲" />
            </View>
          }
          ListHeaderComponent={
            <View style={styles.headerStack}>
              <View style={styles.heroRow}>
                <View
                  style={[
                    styles.heroCoverWrap,
                    {
                      backgroundColor: colors.surface,
                      shadowColor: colors.shadow,
                      shadowOpacity: mode === 'dark' ? 0.45 : 0.16,
                    },
                  ]}
                >
                  <Cover
                    uri={cover.uri}
                    fallbackUri={cover.fallbackUri}
                    title={playlist.name}
                    size={86}
                    borderRadius={radius[24]}
                  />
                </View>
                <View style={styles.heroInfo}>
                  <PrimaryButton
                    label="播放全部"
                    compact
                    onPress={handlePlayAll}
                  />
                  <Text
                    style={[
                      styles.heroStat,
                      textGlow,
                      { color: colors.textMuted },
                    ]}
                    numberOfLines={2}
                  >
                    已匹配 {summary.matched} 首 · 未匹配 {summary.unmatched} 首
                    {summary.failed > 0
                      ? `（${summary.failed} 首确认无源）`
                      : ''}
                  </Text>
                </View>
              </View>

              {matching && progress ? (
                <View
                  style={[
                    styles.matchCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <View style={styles.matchRow}>
                    <ActivityIndicator size="small" color={colors.accent} />
                    <Text
                      style={[styles.matchTitle, { color: colors.text }]}
                    >
                      正在匹配 {progress.done} / {progress.total}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="取消一键匹配"
                      onPress={cancelBatchMatch}
                      style={styles.cancelLink}
                    >
                      <Text
                        style={[styles.cancelText, { color: colors.accent }]}
                      >
                        取消
                      </Text>
                    </Pressable>
                  </View>
                  <View
                    style={[
                      styles.progressTrack,
                      { backgroundColor: colors.surfaceAlt },
                    ]}
                  >
                    <View
                      style={[
                        styles.progressFill,
                        {
                          backgroundColor: colors.accent,
                          width: `${
                            progress.total > 0
                              ? Math.round(
                                  (progress.done / progress.total) * 100,
                                )
                              : 0
                          }%`,
                        },
                      ]}
                    />
                  </View>
                  <Text
                    style={[styles.matchHint, { color: colors.textMuted }]}
                    numberOfLines={2}
                  >
                    成功 {progress.matched} · 无源 {progress.failed} · 可退出本页或熄屏，后台会继续匹配
                    {progress.currentTitle
                      ? ` · ${progress.currentTitle}`
                      : ''}
                  </Text>
                </View>
              ) : null}

              <View style={styles.filterRow}>
                {renderFilter('all', '全部', summary.total)}
                {renderFilter('matched', '已匹配', summary.matched)}
                {renderFilter('unmatched', '未匹配', summary.unmatched)}
              </View>
            </View>
          }
          renderSectionHeader={({ section }) => (
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                {section.title}
              </Text>
            </View>
          )}
          renderItem={renderItem}
        />
      )}

      <ActionSheet
        visible={menuVisible}
        title={playlist.name}
        onClose={() => setMenuVisible(false)}
        actions={[
          ...(summary.unmatched > 0 && !matching
            ? [
                {
                  label: `一键匹配未匹配曲目（${summary.unmatched}）`,
                  onPress: startMatching,
                },
              ]
            : []),
          ...(matching
            ? [
                {
                  label: '停止后台匹配',
                  onPress: cancelBatchMatch,
                },
              ]
            : []),
          ...(summary.unmatched > 0 && !matching
            ? [
                {
                  label: `清除未匹配歌曲（${summary.unmatched}）`,
                  danger: true,
                  onPress: () => setClearVisible(true),
                },
              ]
            : []),
          {
            label: '重命名',
            onPress: () => setRenameVisible(true),
          },
          {
            label: '删除歌单',
            danger: true,
            onPress: () => setDeleteVisible(true),
          },
        ]}
      />

      <PromptModal
        visible={renameVisible}
        title="重命名歌单"
        placeholder="输入新的歌单名称"
        initialValue={playlist.name}
        confirmLabel="保存"
        onCancel={() => setRenameVisible(false)}
        onConfirm={name => renamePlaylist(playlist.id, name)}
      />

      <ActionSheet
        visible={clearVisible}
        title={`清除 ${summary.unmatched} 首未匹配歌曲`}
        onClose={() => setClearVisible(false)}
        actions={[
          {
            label: '确认清除（不可恢复）',
            danger: true,
            onPress: () => {
              const removed = removeUnmatchedTracks(playlist.id);
              setFilter('all');
              showNotice(`已清除 ${removed} 首未匹配歌曲`);
            },
          },
          { label: '取消', onPress: () => {} },
        ]}
      />

      <ActionSheet
        visible={deleteVisible}
        title={`删除「${playlist.name}」`}
        onClose={() => setDeleteVisible(false)}
        actions={[
          {
            label: '确认删除（不可恢复）',
            danger: true,
            onPress: () => {
              deletePlaylist(playlist.id);
              navigation.pop();
            },
          },
          { label: '取消', onPress: () => {} },
        ]}
      />

      <BottomSheet
        visible={resultVisible}
        title="一键匹配结果"
        onClose={clearMatchResult}
      >
        <View style={styles.resultBox}>
          <Text style={[styles.resultHeadline, { color: colors.text }]}>
            成功 {activeResult?.result.matchedIds.length ?? 0} 首 · 未匹配{' '}
            {activeResult?.result.failedIds.length ?? 0} 首
          </Text>
          {activeResult?.result.searchFailed ? (
            <Text style={[styles.resultNote, { color: colors.danger }]}>
              音源请求失败，已停止本轮匹配；请检查网络后重试
            </Text>
          ) : activeResult?.result.aborted ? (
            <Text style={[styles.resultNote, { color: colors.textMuted }]}>
              已取消
            </Text>
          ) : null}
          {unmatched.length > 0 ? (
            <View style={styles.resultList}>
              {unmatched.slice(0, 40).map(track => (
                <Text
                  key={track.id}
                  numberOfLines={1}
                  style={[styles.resultSong, { color: colors.text }]}
                >
                  · {track.title} — {track.artist}
                </Text>
              ))}
              {unmatched.length > 40 ? (
                <Text
                  style={[styles.resultNote, { color: colors.textMuted }]}
                >
                  还有 {unmatched.length - 40} 首，请在「未匹配」分组查看
                </Text>
              ) : null}
            </View>
          ) : null}
          <PrimaryButton
            label="只看未匹配"
            compact
            disabled={unmatched.length === 0}
            onPress={() => {
              setFilter('unmatched');
              clearMatchResult();
            }}
          />
        </View>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  moreButton: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: space[20],
    paddingBottom: space[32],
  },
  headerStack: { gap: space[10] },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: space[8],
    paddingVertical: space[4],
  },
  heroCoverWrap: {
    borderRadius: radius[24],
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  heroInfo: {
    flex: 1,
    marginLeft: space[16],
    alignItems: 'flex-start',
    justifyContent: 'center',
    gap: space[8],
  },
  heroStat: { fontSize: 13 },
  matchCard: {
    borderRadius: radius[18],
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space[12],
    paddingVertical: space[10],
    gap: space[8],
  },
  matchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[8],
  },
  matchTitle: { flex: 1, fontSize: 14, fontWeight: '700' },
  matchHint: { fontSize: 13, lineHeight: 18 },
  cancelLink: { paddingHorizontal: space[6], paddingVertical: space[4] },
  cancelText: { fontSize: 13, fontWeight: '600' },
  progressTrack: {
    height: 5,
    borderRadius: radius.full,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: radius.full },
  filterRow: { flexDirection: 'row', gap: space[8] },
  filterChip: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: space[9],
    borderRadius: radius[14],
    borderWidth: StyleSheet.hairlineWidth,
  },
  filterText: { fontSize: 13, fontWeight: '600' },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: space[14],
    paddingBottom: space[6],
  },
  sectionTitle: { fontSize: 15, fontWeight: '800' },
  resultBox: { gap: space[10], paddingBottom: space[10] },
  resultHeadline: { fontSize: 16, fontWeight: '800' },
  resultNote: { fontSize: 13, lineHeight: 20 },
  resultList: {
    maxHeight: 240,
    gap: space[4],
    paddingVertical: space[4],
  },
  resultSong: { fontSize: 13, lineHeight: 19 },
});
