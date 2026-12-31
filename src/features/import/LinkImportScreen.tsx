import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SharedSong } from '../../core/import/linkImport';
import {
  extractUrl,
  matchSharedSong,
  resolveShareLink,
  type MatchCandidateInfo,
} from '../../core/import/linkImport';
import { useLibrary } from '../../core/library/LibraryProvider';
import { usePlugins } from '../../core/plugins/PluginProvider';
import type { PluginSearchGroup } from '../../core/search/searchAll';
import type { Track } from '../../core/types';
import { AmbientBackdrop } from '../../design/components/AmbientBackdrop';
import { ActionSheet } from '../../design/components/ActionSheet';
import { BottomSheet } from '../../design/components/BottomSheet';
import { BackButton } from '../../design/components/BackButton';
import { Icon } from '../../design/components/Icon';
import { PrimaryButton } from '../../design/components/PrimaryButton';
import { ErrorState, LoadingState } from '../../design/components/StateView';
import { haptic } from '../../design/haptics';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { getClipboardText } from '../../native/bridge';
import { useNavigation } from '../navigation/NavigationProvider';
import { usePlayer } from '../../core/player/PlayerProvider';

interface ImportItem {
  shared: SharedSong;
  /** 匹配状态：auto 可直接导入，review 需用户确认，none 无候选 */
  status: 'auto' | 'review' | 'none';
  candidates: Track[];
  chosen: Track | null;
  score: number;
}

type ResolveState =
  | { phase: 'input' }
  | { phase: 'parsing' }
  /** 逐首搜索与评分的进度反馈 */
  | { phase: 'matching'; total: number; done: number; current: string }
  | { phase: 'error'; reason: string }
  | {
      phase: 'result';
      name: string;
      creator: string;
      cover?: string;
      items: ImportItem[];
    };

/** 匹配状态文案：已匹配走主题色，其余中性灰，不引入额外颜色令牌 */
const STATUS_META: Record<ImportItem['status'], { label: string; accent: boolean }> = {
  auto: { label: '已匹配', accent: true },
  review: { label: '待确认', accent: false },
  none: { label: '未找到', accent: false },
};

/** 带原始 Track 引用的匹配候选 */
type TrackCandidate = MatchCandidateInfo & { track: Track };

/** 拉全部插件的搜索候选：歌名 + 歌手，取前两页以内 */
async function searchCandidates(
  searchPlugins: (keyword: string, page?: number) => Promise<PluginSearchGroup[]>,
  shared: SharedSong,
): Promise<Track[]> {
  const keyword = shared.artist ? `${shared.title} ${shared.artist}` : shared.title;
  let groups: PluginSearchGroup[] = [];
  try {
    groups = await searchPlugins(keyword, 1);
  } catch {
    return [];
  }
  const all = groups.flatMap(group => group.tracks);
  if (all.length === 0) {
    try {
      groups = await searchPlugins(shared.title, 1);
    } catch {
      return [];
    }
    return groups.flatMap(group => group.tracks);
  }
  return all;
}

/**
 * 链接导入页：粘贴好友分享的第三方歌单链接 → 解析歌曲 → 与 B 站音源匹配 →
 * 确认后导入为本地歌单。自动匹配的暗合门槛之外全部人工确认，
 * 宁可慢一步，也不导错版本。
 */
export function LinkImportScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { searchPlugins } = usePlugins();
  const { createPlaylist, addToPlaylist } = useLibrary();
  const { showNotice } = usePlayer();

  const [text, setText] = useState('');
  const [state, setState] = useState<ResolveState>({ phase: 'input' });
  const [importing, setImporting] = useState(false);
  const [pickTarget, setPickTarget] = useState<ImportItem | null>(null);
  /** 剪贴板里发现链接后已自动填入 */
  const [autoFilled, setAutoFilled] = useState(false);
  /** 手动搜索指定音源 */
  const [manualTarget, setManualTarget] = useState<ImportItem | null>(null);
  const [manualQuery, setManualQuery] = useState('');
  const [manualResults, setManualResults] = useState<Track[]>([]);
  const [manualLoading, setManualLoading] = useState(false);
  const requestIdRef = useRef(0);

  // 进入页面时若剪贴板里正好是分享链接，直接填入，省一次长按粘贴
  useEffect(() => {
    let cancelled = false;
    getClipboardText().then(raw => {
      if (cancelled) {
        return;
      }
      const url = extractUrl(raw);
      if (url && url.length > 12) {
        setText(url);
        setAutoFilled(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const startParse = useCallback(async () => {
    const trimmed = text.trim();
    if (!trimmed) {
      return;
    }
    haptic('light');
    const requestId = ++requestIdRef.current;
    setState({ phase: 'parsing' });
    try {
      const resolved = await resolveShareLink(trimmed);
      if (requestIdRef.current !== requestId) {
        return;
      }
      if (resolved.kind === 'unsupported') {
        setState({ phase: 'error', reason: resolved.reason });
        return;
      }
      // 逐首搜索音源候选并评分，实时上报进度
      const items: ImportItem[] = [];
      for (let index = 0; index < resolved.songs.length; index++) {
        const shared = resolved.songs[index];
        if (requestIdRef.current !== requestId) {
          return;
        }
        setState({
          phase: 'matching',
          total: resolved.songs.length,
          done: index,
          current: shared.title,
        });
        const candidates = await searchCandidates(searchPlugins, shared);
        const withTrack = candidates.map(
          (track): TrackCandidate => ({
            track,
            title: track.title,
            artist: track.artist,
            durationMs: track.duration ? track.duration * 1000 : undefined,
          }),
        );
        const match = matchSharedSong(
          {
            title: shared.title,
            artist: shared.artist,
            durationMs: shared.durationMs,
          },
          withTrack,
        );
        items.push({
          shared,
          status: match.status,
          candidates,
          chosen: match.status === 'auto' && match.best ? match.best.track : null,
          score: match.score,
        });
      }
      setState({
        phase: 'result',
        name: resolved.name,
        creator: resolved.creator,
        cover: resolved.kind === 'playlist' ? resolved.cover : undefined,
        items,
      });
    } catch {
      if (requestIdRef.current === requestId) {
        setState({ phase: 'error', reason: '解析失败，请检查链接与网络后重试' });
      }
    }
  }, [text, searchPlugins]);

  const matchedItems = (state.phase === 'result' ? state.items : []).filter(
    item => item.chosen,
  );

  const confirmImport = useCallback(async () => {
    if (state.phase !== 'result' || matchedItems.length === 0) {
      return;
    }
    haptic('medium');
    setImporting(true);
    try {
      const baseName = state.name || '导入的歌单';
      const playlist = createPlaylist(baseName);
      if (!playlist) {
        showNotice('创建歌单失败');
        return;
      }
      for (const item of state.items) {
        if (item.chosen) {
          addToPlaylist(playlist.id, item.chosen);
        }
      }
      showNotice(`已导入 ${matchedItems.length} 首到「${baseName}」`);
      navigation.pop();
    } finally {
      setImporting(false);
    }
  }, [state, matchedItems.length, createPlaylist, addToPlaylist, showNotice, navigation]);

  const openPick = useCallback((item: ImportItem) => {
    haptic('light');
    setPickTarget(item);
  }, []);

  const chooseCandidate = useCallback((target: ImportItem, candidate: Track) => {
    setState(prevState => {
      if (prevState.phase !== 'result') {
        return prevState;
      }
      return {
        ...prevState,
        items: prevState.items.map(item =>
          item === target
            ? { ...item, chosen: candidate, status: 'auto' as const }
            : item,
        ),
      };
    });
    setPickTarget(null);
    setManualTarget(null);
  }, []);

  const runManualSearch = useCallback(
    async (keyword: string) => {
      const q = keyword.trim();
      if (!q) {
        return;
      }
      haptic('light');
      setManualLoading(true);
      try {
        const groups = await searchPlugins(q, 1);
        const seen = new Set<string>();
        const list: Track[] = [];
        for (const track of groups.flatMap(group => group.tracks)) {
          const key = `${track.title}|${track.artist}`;
          if (!seen.has(key)) {
            seen.add(key);
            list.push(track);
          }
        }
        setManualResults(list.slice(0, 12));
      } catch {
        setManualResults([]);
      } finally {
        setManualLoading(false);
      }
    },
    [searchPlugins],
  );

  const openManual = useCallback((item: ImportItem) => {
    haptic('light');
    setPickTarget(null);
    setManualTarget(item);
    const query = item.shared.artist
      ? `${item.shared.title} ${item.shared.artist}`
      : item.shared.title;
    setManualQuery(query);
    setManualResults([]);
    runManualSearch(query);
  }, [runManualSearch]);

  return (
    <View style={styles.flex}>
      <AmbientBackdrop />
      <View
        style={[
          styles.root,
          {
            paddingTop: insets.top + space[16],
            paddingLeft: insets.left + space[20],
            paddingRight: insets.right + space[20],
            paddingBottom: inStackBottom(insets),
          },
        ]}
      >
        <View style={styles.headingRow}>
          <BackButton onPress={navigation.pop} />
          <Text style={[styles.heading, { color: colors.text }]}>链接导入</Text>
        </View>

        {state.phase !== 'result' ? (
          <View style={styles.body}>
            <Text style={[styles.hint, { color: colors.textMuted }]}>
              把好友分享的酷狗 / QQ 音乐 / 酷我 / 网易云歌单或单曲链接粘贴进来，予音会读取里面的歌曲，
              逐首匹配到 B 站音源后导入本地歌单。
            </Text>
            {autoFilled && state.phase === 'input' ? (
              <View
                style={[
                  styles.autoFillBanner,
                  { backgroundColor: colors.accentSoft },
                ]}
              >
                <Icon name="check" size={14} color={colors.accent} />
                <Text style={[styles.autoFillText, { color: colors.accent }]}>
                  已从剪贴板识别到分享链接
                </Text>
              </View>
            ) : null}
            <View
              style={[
                styles.inputBox,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Icon name="search" size={18} color={colors.textMuted} />
              <TextInput
                value={text}
                onChangeText={setText}
                multiline
                accessibilityLabel="分享链接输入框"
                placeholder="https://t1.kugou.com/…"
                placeholderTextColor={colors.textMuted}
                autoCorrect={false}
                autoCapitalize="none"
                style={[styles.input, { color: colors.text }]}
              />
            </View>
            {state.phase === 'parsing' ? (
              <LoadingState
                label="正在读取链接里的歌曲…"
                style={styles.stateBox}
              />
            ) : state.phase === 'matching' ? (
              <View style={[styles.matchingBox, styles.stateBox]}>
                <ActivityIndicator color={colors.accent} />
                <Text style={[styles.matchingTitle, { color: colors.text }]}>
                  正在匹配音源 {state.done}/{state.total}
                </Text>
                <Text
                  style={[styles.matchingCurrent, { color: colors.textMuted }]}
                  numberOfLines={1}
                >
                  {state.current}
                </Text>
              </View>
            ) : state.phase === 'error' ? (
              <ErrorState
                title="链接解析失败"
                description={state.reason}
                onAction={() => setState({ phase: 'input' })}
                style={styles.stateBox}
              />
            ) : (
              <PrimaryButton
                label="识别链接"
                onPress={startParse}
                disabled={!text.trim()}
                icon="search"
              />
            )}
          </View>
        ) : (
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          >
            <View
              style={[
                styles.playlistCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              {state.cover ? (
                <Image source={{ uri: state.cover }} style={styles.cover} />
              ) : (
                <View
                  style={[
                    styles.cover,
                    styles.coverFallback,
                    { backgroundColor: colors.accentSoft },
                  ]}
                >
                  <Icon name="music" size={22} color={colors.accent} />
                </View>
              )}
              <View style={styles.playlistInfo}>
                <Text style={[styles.playlistName, { color: colors.text }]} numberOfLines={2}>
                  {state.name}
                </Text>
                <Text style={[styles.playlistMeta, { color: colors.textMuted }]}>
                  {state.creator ? `${state.creator} · ` : ''}
                  {state.items.length} 首歌曲
                </Text>
              </View>
            </View>

            {state.items.map((item, index) => (
              <ImportRow
                key={`${item.shared.title}-${index}`}
                item={item}
                colors={colors}
                onPick={() =>
                  item.candidates.length > 0 ? openPick(item) : openManual(item)
                }
              />
            ))}

            <PrimaryButton
              label={
                matchedItems.length > 0
                  ? `导入 ${matchedItems.length} 首到新歌单`
                  : '没有可导入的歌曲'
              }
              onPress={confirmImport}
              disabled={matchedItems.length === 0 || importing}
              icon="check"
            />
            {importing ? <ActivityIndicator color={colors.accent} /> : null}
          </ScrollView>
        )}
      </View>

      <ActionSheet
        visible={pickTarget !== null}
        title={pickTarget ? `选择「${pickTarget.shared.title}」的音源` : undefined}
        onClose={() => setPickTarget(null)}
        actions={
          pickTarget
            ? [
                ...pickTarget.candidates.slice(0, 6).map(candidate => ({
                  label: `${candidate.title} — ${candidate.artist}`,
                  onPress: () => chooseCandidate(pickTarget, candidate),
                })),
                {
                  label: '手动搜索其它音源…',
                  hint: '指定准确版本',
                  onPress: () => openManual(pickTarget),
                },
              ]
            : []
        }
      />

      <BottomSheet
        visible={manualTarget !== null}
        title={manualTarget ? `手动指定「${manualTarget.shared.title}」` : undefined}
        onClose={() => setManualTarget(null)}
      >
        <View style={styles.manualBox}>
          <View
            style={[
              styles.inputBox,
              { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
            ]}
          >
            <Icon name="search" size={16} color={colors.textMuted} />
            <TextInput
              value={manualQuery}
              onChangeText={setManualQuery}
              accessibilityLabel="手动搜索音源关键词"
              placeholder="歌名 歌手 / 版本"
              placeholderTextColor={colors.textMuted}
              autoCorrect={false}
              style={[styles.manualInput, { color: colors.text }]}
              onSubmitEditing={() => runManualSearch(manualQuery)}
            />
          </View>
          <PrimaryButton
            label="搜索音源"
            onPress={() => runManualSearch(manualQuery)}
            disabled={!manualQuery.trim() || manualLoading}
            icon="search"
          />
          {manualLoading ? <ActivityIndicator color={colors.accent} /> : null}
          {!manualLoading && manualTarget && manualResults.length === 0 ? (
            <Text style={[styles.manualHint, { color: colors.textMuted }]}>
              没有搜到结果，试试只填歌名或加上版本关键词
            </Text>
          ) : null}
          {manualResults.map((track, index) => (
            <Pressable
              key={`${track.id}-${index}`}
              accessibilityRole="button"
              accessibilityLabel={`选用 ${track.title} ${track.artist}`}
              onPress={() => manualTarget && chooseCandidate(manualTarget, track)}
              style={({ pressed }) => [
                styles.manualRow,
                { opacity: pressed ? 0.7 : 1 },
              ]}
            >
              <View style={styles.rowInfo}>
                <Text style={[styles.sharedTitle, { color: colors.text }]} numberOfLines={1}>
                  {track.title}
                </Text>
                <Text style={[styles.sharedArtist, { color: colors.textMuted }]} numberOfLines={1}>
                  {track.artist}
                </Text>
              </View>
              <Icon name="check" size={16} color={colors.accent} />
            </Pressable>
          ))}
        </View>
      </BottomSheet>
    </View>
  );
}

function inStackBottom(insets: { bottom: number }): number {
  return insets.bottom;
}

function ImportRow({
  item,
  colors,
  onPick,
}: {
  item: ImportItem;
  colors: ReturnType<typeof useTheme>['colors'];
  onPick: () => void;
}) {
  const meta = STATUS_META[item.status];
  const chosen = item.chosen;
  const canPick = item.candidates.length > 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`匹配 ${item.shared.title}`}
      onPress={canPick ? onPick : undefined}
      style={({ pressed }) => [
        styles.row,
        { opacity: pressed ? 0.72 : 1 },
      ]}
    >
      <View style={styles.rowInfo}>
        <Text style={[styles.sharedTitle, { color: colors.text }]} numberOfLines={1}>
          {item.shared.title}
        </Text>
        <Text style={[styles.sharedArtist, { color: colors.textMuted }]} numberOfLines={1}>
          {item.shared.artist}
          {chosen ? ` → ${chosen.title} · ${chosen.artist}` : ''}
        </Text>
      </View>
      <View
        style={[
          styles.badge,
          { backgroundColor: meta.accent ? colors.accentSoft : colors.surfaceAlt },
        ]}
      >
        <Text
          style={[
            styles.badgeText,
            { color: meta.accent ? colors.accent : colors.textMuted },
          ]}
        >
          {meta.label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  root: { flex: 1 },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: space[12] },
  heading: { fontSize: 22, fontWeight: '800' },
  body: { marginTop: space[24], gap: space[20] },
  hint: { fontSize: 13.5, lineHeight: 21 },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[12],
    borderRadius: radius[20],
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space[16],
    paddingVertical: space[12],
  },
  input: { flex: 1, fontSize: 14, minHeight: 40, textAlignVertical: 'top' },
  stateBox: { paddingVertical: space[32] },
  autoFillBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[8],
    borderRadius: 999,
    paddingVertical: space[8],
    paddingHorizontal: space[14],
    alignSelf: 'flex-start',
  },
  autoFillText: { fontSize: 12.5, fontWeight: '600' },
  matchingBox: { alignItems: 'center', gap: space[10] },
  matchingTitle: { fontSize: 14.5, fontWeight: '600' },
  matchingCurrent: { fontSize: 12, maxWidth: 280 },
  manualBox: { gap: space[12], paddingBottom: space[8] },
  manualInput: { flex: 1, fontSize: 14, minHeight: 24 },
  manualHint: { fontSize: 12.5, textAlign: 'center', paddingVertical: space[8] },
  manualRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[12],
    paddingVertical: space[10],
  },
  listContent: { gap: space[12], paddingBottom: space[32] },
  playlistCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[14],
    borderRadius: radius[20],
    borderWidth: StyleSheet.hairlineWidth,
    padding: space[14],
    marginTop: space[20],
  },
  cover: { width: 56, height: 56, borderRadius: 14 },
  coverFallback: { alignItems: 'center', justifyContent: 'center' },
  playlistInfo: { flex: 1, gap: 3 },
  playlistName: { fontSize: 16, fontWeight: '700' },
  playlistMeta: { fontSize: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[12],
    paddingVertical: space[10],
    paddingHorizontal: space[4],
  },
  rowInfo: { flex: 1, gap: 2 },
  sharedTitle: { fontSize: 14, fontWeight: '600' },
  sharedArtist: { fontSize: 12 },
  badge: {
    borderRadius: 999,
    paddingHorizontal: space[10],
    paddingVertical: 3,
  },
  badgeText: { fontSize: 11, fontWeight: '600' },
});
