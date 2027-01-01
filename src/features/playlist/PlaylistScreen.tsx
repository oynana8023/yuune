import React, { useRef, useState } from 'react';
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
  type BatchMatchProgress,
  type BatchMatchResult,
} from '../../core/import/batchMatch';
import { useLibrary } from '../../core/library/LibraryProvider';
import { usePlayer } from '../../core/player/PlayerProvider';
import type { Track } from '../../core/types';
import { withAlpha } from '../../design/color';
import { ActionSheet } from '../../design/components/ActionSheet';
import { AmbientBackdrop } from '../../design/components/AmbientBackdrop';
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
import { useNavigation } from '../navigation/NavigationProvider';
import { useTrackMenu } from '../track/TrackMenuProvider';

interface PlaylistScreenProps {
  playlistId: string;
}

type MatchFilter = 'all' | 'matched' | 'unmatched';

interface SectionItem {
  title: string;
  hint?: string;
  tracks: Track[];
}

export function PlaylistScreen({ playlistId }: PlaylistScreenProps) {
  const { colors, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { playlists, renamePlaylist, deletePlaylist, batchMatchPlaylist } =
    useLibrary();
  const { playTrack, currentTrack, status } = usePlayer();
  const { openTrackMenu } = useTrackMenu();
  const [menuVisible, setMenuVisible] = useState(false);
  const [renameVisible, setRenameVisible] = useState(false);
  // 删除歌单不可恢复，先走一次确认弹层再执行
  const [deleteVisible, setDeleteVisible] = useState(false);
  const [filter, setFilter] = useState<MatchFilter>('all');
  const [matchProgress, setMatchProgress] = useState<BatchMatchProgress | null>(
    null,
  );
  const [matchResult, setMatchResult] = useState<BatchMatchResult | null>(null);
  const [resultVisible, setResultVisible] = useState(false);
  const abortRef = useRef(false);
  const playing = status === 'playing' || status === 'buffering';
  const shadowStyle =
    mode === 'dark' ? { shadowOpacity: 0.42 } : { shadowOpacity: 0.1 };

  const playlist = playlists.find(item => item.id === playlistId);

  if (!playlist) {
    return (
      <View
        style={[
          styles.root,
          { backgroundColor: colors.background, paddingTop: insets.top },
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

  const list = playlist.tracks;
  const coverTrack = list[0];
  const summary = summarizeMatch(list);
  const { matched, unmatched } = groupTracksByMatch(list);
  const matching = matchProgress !== null;

  const sections: SectionItem[] =
    filter === 'all'
      ? [
          ...(matched.length > 0
            ? [{ title: `已匹配 · ${matched.length} 首`, tracks: matched }]
            : []),
          ...(unmatched.length > 0
            ? [
                {
                  title: `未匹配 · ${unmatched.length} 首`,
                  hint: '点击可唤起原平台播放',
                  tracks: unmatched,
                },
              ]
            : []),
        ]
      : [
          {
            title:
              filter === 'matched'
                ? `已匹配 · ${matched.length} 首`
                : `未匹配 · ${unmatched.length} 首`,
            hint: filter === 'unmatched' ? '点击可唤起原平台播放' : undefined,
            tracks: filter === 'matched' ? matched : unmatched,
          },
        ];

  const startBatchMatch = async () => {
    if (matching || summary.unmatched === 0) {
      return;
    }
    abortRef.current = false;
    setMatchResult(null);
    setMatchProgress({
      done: 0,
      total: summary.unmatched,
      matched: 0,
      failed: 0,
      currentTitle: '',
    });
    const result = await batchMatchPlaylist(playlist.id, progress => {
      setMatchProgress(progress);
    });
    setMatchProgress(null);
    setMatchResult(result);
    setResultVisible(true);
  };

  const cardTintInk = colors.accent;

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
              : colors.surfaceAlt,
            borderColor: active ? cardTintInk : 'transparent',
          },
        ]}
      >
        <Text
          style={[
            styles.filterText,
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
        { backgroundColor: colors.background, paddingTop: insets.top },
      ]}
    >
      <AmbientBackdrop intensity={0.65} />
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
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                shadowColor: colors.shadow,
                ...shadowStyle,
                transform: [{ scale: pressed ? 0.9 : 1 }],
              },
            ]}
          >
            <Icon name="more" size={18} color={colors.text} />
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
          keyExtractor={item => item.id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          extraData={`${currentTrack?.id ?? ''}|${filter}|${list.length}`}
          ListHeaderComponent={
            <View style={styles.headerStack}>
              <View
                style={[
                  styles.heroCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    shadowColor: colors.shadow,
                    ...shadowStyle,
                  },
                ]}
              >
                <View pointerEvents="none" style={styles.heroDecor}>
                  <View
                    style={[
                      styles.heroBlob,
                      { backgroundColor: colors.accentSoft },
                    ]}
                  />
                </View>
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
                    uri={coverTrack?.artworkUri}
                    title={playlist.name}
                    size={104}
                    borderRadius={radius[28]}
                  />
                </View>
                <View style={styles.heroInfo}>
                  <PrimaryButton
                    label="播放全部"
                    compact
                    onPress={() => {
                      void playTrack(list[0], list);
                    }}
                  />
                  <Text
                    style={[styles.heroStat, { color: colors.textMuted }]}
                    numberOfLines={2}
                  >
                    已匹配 {summary.matched} 首 · 未匹配 {summary.unmatched} 首
                    {summary.failed > 0 ? `（${summary.failed} 首确认无源）` : ''}
                  </Text>
                </View>
              </View>

              {summary.unmatched > 0 || matching ? (
                <View
                  style={[
                    styles.matchCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  {matching && matchProgress ? (
                    <>
                      <View style={styles.matchRow}>
                        <ActivityIndicator size="small" color={colors.accent} />
                        <Text
                          style={[styles.matchTitle, { color: colors.text }]}
                        >
                          正在匹配 {matchProgress.done} / {matchProgress.total}
                        </Text>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="取消一键匹配"
                          onPress={() => {
                            abortRef.current = true;
                          }}
                          style={styles.cancelLink}
                        >
                          <Text
                            style={[
                              styles.cancelText,
                              { color: colors.accent },
                            ]}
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
                                matchProgress.total > 0
                                  ? Math.round(
                                      (matchProgress.done /
                                        matchProgress.total) *
                                        100,
                                    )
                                  : 0
                              }%`,
                            },
                          ]}
                        />
                      </View>
                      <Text
                        style={[styles.matchHint, { color: colors.textMuted }]}
                        numberOfLines={1}
                      >
                        成功 {matchProgress.matched} · 无源 {matchProgress.failed}
                        {matchProgress.currentTitle
                          ? ` · ${matchProgress.currentTitle}`
                          : ''}
                      </Text>
                    </>
                  ) : (
                    <View style={styles.matchRow}>
                      <Icon name="sparkle" size={18} color={colors.accent} />
                      <Text
                        style={[styles.matchTitle, { color: colors.text }]}
                        numberOfLines={1}
                      >
                        还有 {summary.unmatched} 首未完成匹配
                      </Text>
                      <PrimaryButton
                        label="一键匹配"
                        compact
                        onPress={() => void startBatchMatch()}
                      />
                    </View>
                  )}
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
              {section.hint ? (
                <Text
                  style={[styles.sectionHint, { color: colors.textMuted }]}
                >
                  {section.hint}
                </Text>
              ) : null}
            </View>
          )}
          renderItem={({ item: track }) => {
            const index = list.findIndex(row => row.id === track.id);
            return (
              <TrackRow
                track={track}
                index={Math.max(index, 0)}
                active={currentTrack?.id === track.id}
                playing={playing}
                onPress={() => {
                  void playTrack(track, list);
                }}
                onMore={() => openTrackMenu(track, { playlistId: playlist.id })}
              />
            );
          }}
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
                  onPress: () => {
                    setMenuVisible(false);
                    void startBatchMatch();
                  },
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
        visible={deleteVisible}
        title={`删除「${playlist.name}」`}
        onClose={() => setDeleteVisible(false)}
        actions={[
          {
            label: '确认删除',
            hint: '不可恢复',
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
        onClose={() => setResultVisible(false)}
      >
        <View style={styles.resultBox}>
          <Text style={[styles.resultHeadline, { color: colors.text }]}>
            成功 {matchResult?.matchedIds.length ?? 0} 首 · 未匹配{' '}
            {matchResult?.failedIds.length ?? 0} 首
          </Text>
          {matchResult?.searchFailed ? (
            <Text style={[styles.resultNote, { color: colors.danger }]}>
              音源请求失败，已停止本轮匹配；请检查网络后重试
            </Text>
          ) : matchResult?.aborted ? (
            <Text style={[styles.resultNote, { color: colors.textMuted }]}>
              已手动取消，未匹配曲目可在下方继续处理
            </Text>
          ) : null}
          <Text style={[styles.resultNote, { color: colors.textMuted }]}>
            未匹配曲目已单独分组，点击可用原平台播放或重新匹配音源
          </Text>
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
              setResultVisible(false);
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
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  content: {
    paddingHorizontal: space[20],
    paddingBottom: space[32],
  },
  headerStack: { gap: space[10] },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: space[8],
    padding: space[16],
    borderRadius: radius[28],
    borderWidth: StyleSheet.hairlineWidth,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 9 },
    elevation: 8,
  },
  heroDecor: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: radius[28],
    overflow: 'hidden',
  },
  heroBlob: {
    position: 'absolute',
    width: 190,
    height: 190,
    borderRadius: 95,
    top: -110,
    right: -60,
  },
  heroCoverWrap: {
    borderRadius: radius[28],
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
  heroStat: { fontSize: 12 },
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
  matchHint: { fontSize: 11 },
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
  sectionTitle: { fontSize: 14, fontWeight: '800' },
  sectionHint: { fontSize: 11 },
  resultBox: { gap: space[10], paddingBottom: space[10] },
  resultHeadline: { fontSize: 16, fontWeight: '800' },
  resultNote: { fontSize: 12, lineHeight: 18 },
  resultList: {
    maxHeight: 240,
    gap: space[4],
    paddingVertical: space[4],
  },
  resultSong: { fontSize: 13, lineHeight: 19 },
});
