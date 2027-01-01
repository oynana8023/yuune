import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLibrary } from '../../core/library/LibraryProvider';
import {
  hasOnlineSourceFlow,
  isDownloadableTrack,
} from '../../core/download/eligibility';
import { applyPendingResolution } from '../../core/import/pendingMatch';
import { originPlayLabel } from '../../core/import/originPlayback';
import { playTrackInOriginApp } from '../../core/import/originLauncher';
import { formatTime } from '../../core/lyrics';
import { usePlayer } from '../../core/player/PlayerProvider';
import { usePlugins } from '../../core/plugins/PluginProvider';
import { isCollectionTrack } from '../../core/plugins/yuuneRuntime';
import { openExternalUrl } from '../../core/utils/openExternal';
import type { Track } from '../../core/types';
import { BottomSheet } from '../../design/components/BottomSheet';
import { Cover } from '../../design/components/Cover';
import { Icon, type IconName } from '../../design/components/Icon';
import { PrimaryButton } from '../../design/components/PrimaryButton';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { useNavigation } from '../navigation/NavigationProvider';
import { DownloadSheet } from '../download/DownloadSheet';

type Submenu = 'main' | 'playlist' | 'source';

interface MenuOptions {
  playlistId?: string;
  onRemoved?: () => void;
  submenu?: Submenu;
}

interface MenuTarget {
  track: Track;
  playlistId?: string;
  onRemoved?: () => void;
}

interface TrackMenuContextValue {
  openTrackMenu: (track: Track, options?: MenuOptions) => void;
  /** 打开下载确认弹窗（可修改歌名/歌手与音质） */
  openDownloadSheet: (track: Track) => void;
}

const TrackMenuContext = createContext<TrackMenuContextValue | null>(null);

export function TrackMenuProvider({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  const navigation = useNavigation();
  const {
    favorites,
    playlists,
    toggleFavorite,
    addToPlaylist,
    removeFromPlaylist,
    createPlaylist,
    resolvePendingTrack,
  } = useLibrary();
  const { currentTrack, playNext, playTrack, replaceCurrentTrack, showNotice } =
    usePlayer();
  const {
    findSourceCandidates,
    findManualFallbackCandidates,
    manualFallbackName,
    resolveTrack,
  } = usePlugins();

  const [target, setTarget] = useState<MenuTarget | null>(null);
  const [visible, setVisible] = useState(false);
  const [submenu, setSubmenu] = useState<Submenu>('main');
  const [candidates, setCandidates] = useState<Track[] | null>(null);
  const [sourceLoading, setSourceLoading] = useState(false);
  const [fallbackLoading, setFallbackLoading] = useState(false);
  const [sourceError, setSourceError] = useState<string | null>(null);
  /** 当前候选列表的搜索模式：普通换源搜索或网易云手动兜底 */
  const [searchMode, setSearchMode] = useState<'normal' | 'fallback'>('normal');
  /** 已加载到的搜索页码，供「加载更多结果」继续翻页 */
  const [sourcePage, setSourcePage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [searchKeyword, setSearchKeyword] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [downloadTarget, setDownloadTarget] = useState<Track | null>(null);

  const close = useCallback(() => {
    setVisible(false);
    setSubmenu('main');
    setCandidates(null);
    setSourceError(null);
    setSourceLoading(false);
    setFallbackLoading(false);
    setHasMore(false);
    setSourcePage(1);
    setSearchMode('normal');
    setBusyId(null);
  }, []);

  const openTrackMenu = useCallback((track: Track, options?: MenuOptions) => {
    setTarget({
      track,
      playlistId: options?.playlistId,
      onRemoved: options?.onRemoved,
    });
    // 本地音乐不走在线音源体系，直达主菜单
    setSubmenu(
      hasOnlineSourceFlow(track) ? options?.submenu ?? 'main' : 'main',
    );
    setCandidates(null);
    setSourceError(null);
    setSourceLoading(false);
    setFallbackLoading(false);
    setHasMore(false);
    setSourcePage(1);
    setSearchMode('normal');
    setBusyId(null);
    setNewPlaylistName('');
    setVisible(true);
  }, []);

  /** 合并翻页结果：按曲目 id 去重后追加到已有候选末尾 */
  const mergeCandidates = useCallback((page: number, list: Track[]) => {
    setCandidates(prev => {
      const base = page > 1 && prev ? prev : [];
      const seen = new Set(base.map(item => item.id));
      return [...base, ...list.filter(item => !seen.has(item.id))];
    });
  }, []);

  const loadCandidates = useCallback(
    async (track: Track, keyword?: string, page = 1, append = false) => {
      setSourceLoading(true);
      setSearchMode('normal');
      setSourceError(null);
      if (!append) {
        setCandidates(null);
        setHasMore(false);
      }
      try {
        const list = await findSourceCandidates(track, keyword, page);
        mergeCandidates(page, list);
        setSourcePage(page);
        setHasMore(list.length > 0);
      } catch (error) {
        setSourceError(error instanceof Error ? error.message : '搜索音源失败');
        if (!append) {
          setCandidates([]);
        }
        setHasMore(false);
      } finally {
        setSourceLoading(false);
      }
    },
    [findSourceCandidates, mergeCandidates],
  );

  /**
   * 手动兜底：只由用户点击触发，每次点击至多一轮网易云搜索请求，
   * 不自动重试、不自动连续调用，避免触发风控。
   */
  const loadManualFallback = useCallback(
    async (track: Track, keyword?: string, page = 1, append = false) => {
      setFallbackLoading(true);
      setSearchMode('fallback');
      setSourceError(null);
      if (!append) {
        setCandidates(null);
        setHasMore(false);
      }
      try {
        const list = await findManualFallbackCandidates(track, keyword, page);
        mergeCandidates(page, list);
        setSourcePage(page);
        setHasMore(list.length > 0);
      } catch (error) {
        setSourceError(
          error instanceof Error ? error.message : '兜底搜索失败，请稍后再试',
        );
        if (!append) {
          setCandidates([]);
        }
        setHasMore(false);
      } finally {
        setFallbackLoading(false);
      }
    },
    [findManualFallbackCandidates, mergeCandidates],
  );

  /** 「加载更多结果」：按当前模式翻下一页，候选累积展示 */
  const loadMoreCandidates = useCallback(
    (track: Track, keyword?: string) => {
      const next = sourcePage + 1;
      if (searchMode === 'fallback') {
        void loadManualFallback(track, keyword, next, true);
      } else {
        void loadCandidates(track, keyword, next, true);
      }
    },
    [sourcePage, searchMode, loadCandidates, loadManualFallback],
  );

  /** 进入换源子菜单时用默认关键词预填输入框，用户可改词重搜 */
  const openSourceSubmenu = useCallback((track: Track) => {
    setSearchKeyword(
      `${track.title} ${track.artist === '未知歌手' ? '' : track.artist}`.trim(),
    );
    setSubmenu('source');
  }, []);

  useEffect(() => {
    if (
      visible &&
      submenu === 'source' &&
      target &&
      candidates === null &&
      !sourceLoading &&
      !sourceError
    ) {
      void loadCandidates(target.track);
    }
  }, [
    visible,
    submenu,
    target,
    candidates,
    sourceLoading,
    sourceError,
    loadCandidates,
  ]);

  const handleCreatePlaylist = useCallback(() => {
    if (!target) {
      return;
    }
    const name = newPlaylistName.trim();
    if (!name) {
      return;
    }
    const playlist = createPlaylist(name);
    if (playlist) {
      addToPlaylist(playlist.id, target.track);
      showNotice(`已添加到「${name}」`);
    }
    close();
  }, [
    target,
    newPlaylistName,
    createPlaylist,
    addToPlaylist,
    showNotice,
    close,
  ]);

  const handleChooseCandidate = useCallback(
    async (track: Track, candidate: Track) => {
      setBusyId(candidate.id);
      setSourceError(null);
      try {
        const resolved = await resolveTrack(candidate);
        // 待匹配曲目由用户在这里手动选定音源：结果回填歌单，之后不再重复自动匹配；
        // 沿用原待匹配 id，歌单、队列、收藏三处保持同一个 id
        const chosen =
          track.source === 'pending'
            ? applyPendingResolution(track, resolved)
            : resolved;
        if (track.source === 'pending') {
          resolvePendingTrack(track.id, chosen);
        }
        if (track.id === currentTrack?.id) {
          await replaceCurrentTrack(chosen);
        } else {
          await playTrack(chosen);
        }
        showNotice('已切换音源');
        close();
      } catch (error) {
        setSourceError(error instanceof Error ? error.message : '换源失败');
      } finally {
        setBusyId(null);
      }
    },
    [
      resolveTrack,
      resolvePendingTrack,
      currentTrack,
      replaceCurrentTrack,
      playTrack,
      showNotice,
      close,
    ],
  );

  const openDownloadSheet = useCallback((track: Track) => {
    if (!isDownloadableTrack(track)) {
      showNotice('本地音乐已在手机中，无需下载');
      return;
    }
    setDownloadTarget(track);
  }, [showNotice]);

  const value = useMemo<TrackMenuContextValue>(
    () => ({ openTrackMenu, openDownloadSheet }),
    [openTrackMenu, openDownloadSheet],
  );

  const targetTrack = target?.track ?? null;
  const activePlaylistId = target?.playlistId;
  const activeOnRemoved = target?.onRemoved;
  const isFavorite = targetTrack
    ? favorites.some(item => item.id === targetTrack.id)
    : false;

  const sheetTitle =
    submenu === 'main'
      ? targetTrack?.title ?? '曲目操作'
      : submenu === 'playlist'
      ? '添加到歌单'
      : targetTrack?.source === 'pending'
      ? '重新匹配音源'
      : '同歌换源';

  const fallbackLabel = `${manualFallbackName ?? '网易云公开音源'} · 手动兜底`;

  const renderRow = (
    label: string,
    onPress: () => void,
    options?: {
      hint?: string;
      danger?: boolean;
      first?: boolean;
      icon?: IconName;
    },
  ) => {
    const tint = options?.danger ? colors.danger : colors.text;
    return (
      <Pressable
        key={label}
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        style={({ pressed }) => [
          styles.row,
          {
            borderTopWidth: options?.first ? 0 : StyleSheet.hairlineWidth,
            borderTopColor: colors.border,
            opacity: pressed ? 0.6 : 1,
          },
        ]}
      >
        <View style={styles.rowMain}>
          {options?.icon ? (
            <Icon name={options.icon} size={18} color={tint} />
          ) : null}
          <Text style={[styles.rowLabel, { color: tint }]}>{label}</Text>
        </View>
        {options?.hint ? (
          <Text style={[styles.rowHint, { color: colors.textMuted }]}>
            {options.hint}
          </Text>
        ) : null}
      </Pressable>
    );
  };

  return (
    <TrackMenuContext.Provider value={value}>
      {children}
      <BottomSheet visible={visible} title={sheetTitle} onClose={close}>
        {targetTrack && submenu === 'main' ? (
          <View style={styles.section}>
            {isCollectionTrack(targetTrack) ? (
              renderRow(
                '查看合集曲目',
                () => {
                  const collection = targetTrack;
                  close();
                  navigation.push({ name: 'sourceCollection', track: collection });
                },
                { first: true, icon: 'folder' },
              )
            ) : (
              <>
                {targetTrack.source !== 'pending'
                  ? renderRow(
                      '下一首播放',
                      () => {
                        close();
                        void playNext(targetTrack);
                      },
                      { first: true, icon: 'play' },
                    )
                  : null}
                {renderRow(
                  isFavorite ? '取消收藏' : '收藏',
                  () => {
                    close();
                    toggleFavorite(targetTrack);
                    showNotice(isFavorite ? '已取消收藏' : '已收藏');
                  },
                  {
                    icon: 'heart',
                    first: targetTrack.source === 'pending',
                  },
                )}
                {renderRow(
                  '添加到歌单',
                  () => {
                    setNewPlaylistName('');
                    setSubmenu('playlist');
                  },
                  { icon: 'plus' },
                )}
                {originPlayLabel(targetTrack)
                  ? renderRow(
                      originPlayLabel(targetTrack) ?? '',
                      () => {
                        close();
                        void playTrackInOriginApp(targetTrack).then(result => {
                          if (result) {
                            showNotice(result.notice);
                          }
                        });
                      },
                      { icon: 'play' },
                    )
                  : null}
                {targetTrack.source === 'pending'
                  ? renderRow(
                      '重新匹配音源',
                      () => openSourceSubmenu(targetTrack),
                      { icon: 'swap', hint: '未匹配' },
                    )
                  : (
                    <>
                      {isDownloadableTrack(targetTrack)
                        ? renderRow(
                            '下载音频',
                            () => {
                              close();
                              openDownloadSheet(targetTrack);
                            },
                            { icon: 'download' },
                          )
                        : null}
                      {hasOnlineSourceFlow(targetTrack)
                        ? renderRow('同歌换源', () => setSubmenu('source'), {
                            icon: 'swap',
                          })
                        : null}
                    </>
                  )}
                {targetTrack.source === 'local'
                  ? renderRow(
                      '查看歌手',
                      () => {
                        close();
                        navigation.push({
                          name: 'collection',
                          kind: 'artist',
                          value: targetTrack.artist,
                        });
                      },
                      { icon: 'user' },
                    )
                  : null}
                {targetTrack.source === 'local'
                  ? renderRow(
                      '查看专辑',
                      () => {
                        close();
                        navigation.push({
                          name: 'collection',
                          kind: 'album',
                          value: `${targetTrack.album}__${targetTrack.artist}`,
                        });
                      },
                      { icon: 'disc' },
                    )
                  : null}
                {targetTrack.originalUri
                  ? renderRow(
                      '用浏览器打开原页面',
                      () => {
                        void openExternalUrl(targetTrack.originalUri ?? '').then(
                          ok => {
                            if (!ok) {
                              showNotice('没有可打开网页的浏览器');
                            }
                          },
                        );
                        close();
                      },
                      { icon: 'link' },
                    )
                  : null}
                {activePlaylistId
                  ? renderRow(
                      '从歌单移除',
                      () => {
                        close();
                        removeFromPlaylist(activePlaylistId, targetTrack.id);
                        activeOnRemoved?.();
                      },
                      { danger: true, icon: 'trash' },
                    )
                  : null}
              </>
            )}
          </View>
        ) : null}

        {targetTrack && submenu === 'playlist' ? (
          <View style={styles.section}>
            <View style={styles.createRow}>
              <TextInput
                value={newPlaylistName}
                onChangeText={setNewPlaylistName}
                placeholder="新建歌单名称"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceAlt,
                    color: colors.text,
                    borderColor: colors.border,
                  },
                ]}
              />
              <PrimaryButton
                label="创建并添加"
                compact
                disabled={!newPlaylistName.trim()}
                onPress={handleCreatePlaylist}
              />
            </View>
            {playlists.length === 0 ? (
              <Text style={[styles.blank, { color: colors.textMuted }]}>
                还没有歌单
              </Text>
            ) : (
              playlists.map(playlist => (
                <Pressable
                  key={playlist.id}
                  accessibilityRole="button"
                  accessibilityLabel={`添加到 ${playlist.name}`}
                  onPress={() => {
                    addToPlaylist(playlist.id, targetTrack);
                    showNotice(`已添加到「${playlist.name}」`);
                    close();
                  }}
                  style={({ pressed }) => [
                    styles.row,
                    {
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderTopColor: colors.border,
                      opacity: pressed ? 0.6 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.rowLabel, { color: colors.text }]}>
                    {playlist.name}
                  </Text>
                  <Text style={[styles.rowHint, { color: colors.textMuted }]}>
                    {playlist.tracks.length} 首
                  </Text>
                </Pressable>
              ))
            )}
          </View>
        ) : null}

        {targetTrack && submenu === 'source' ? (
          <View style={styles.section}>
            <View style={styles.createRow}>
              <TextInput
                value={searchKeyword}
                onChangeText={setSearchKeyword}
                placeholder="搜索关键词"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceAlt,
                    color: colors.text,
                    borderColor: colors.border,
                  },
                ]}
              />
              <PrimaryButton
                label="搜索"
                compact
                disabled={
                  !searchKeyword.trim() || sourceLoading || fallbackLoading
                }
                onPress={() => {
                  void loadCandidates(targetTrack, searchKeyword.trim());
                }}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={fallbackLabel}
              disabled={fallbackLoading || sourceLoading}
              onPress={() => {
                void loadManualFallback(
                  targetTrack,
                  searchKeyword.trim() || undefined,
                );
              }}
              style={({ pressed }) => [
                styles.fallbackRow,
                {
                  borderColor: colors.border,
                  opacity:
                    pressed || fallbackLoading || sourceLoading ? 0.6 : 1,
                },
              ]}
            >
              <Icon name="swap" size={18} color={colors.accent} />
              <View style={styles.sourceInfo}>
                <Text style={[styles.rowLabel, { color: colors.text }]}>
                  {fallbackLabel}
                </Text>
                <Text style={[styles.rowHint, { color: colors.textMuted }]}>
                  仅手动触发，每次只搜一轮，避免风控
                </Text>
              </View>
              {fallbackLoading ? (
                <ActivityIndicator size="small" color={colors.accent} />
              ) : null}
            </Pressable>
            {sourceLoading || fallbackLoading ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator color={colors.accent} />
                <Text style={[styles.blank, { color: colors.textMuted }]}>
                  正在搜索…
                </Text>
              </View>
            ) : null}
            {!sourceLoading && sourceError ? (
              <View style={styles.loadingBox}>
                <Text style={[styles.errorText, { color: colors.danger }]}>
                  {sourceError}
                </Text>
                <PrimaryButton
                  label="重试"
                  compact
                  variant="soft"
                  onPress={() => {
                    void loadCandidates(
                      targetTrack,
                      searchKeyword.trim() || undefined,
                    );
                  }}
                />
              </View>
            ) : null}
            {!sourceLoading &&
            !sourceError &&
            candidates &&
            candidates.length === 0 ? (
              <Text style={[styles.blank, { color: colors.textMuted }]}>
                没有找到可替换音源
              </Text>
            ) : null}
            {!sourceLoading &&
            !fallbackLoading &&
            candidates &&
            candidates.length > 0 &&
            hasMore ? (
              <PrimaryButton
                label="加载更多结果"
                compact
                variant="soft"
                onPress={() => {
                  loadMoreCandidates(
                    targetTrack,
                    searchKeyword.trim() || undefined,
                  );
                }}
              />
            ) : null}
            {!sourceLoading && candidates
              ? candidates.map(candidate => (
                  <Pressable
                    key={candidate.id}
                    accessibilityRole="button"
                    accessibilityLabel={`使用 ${candidate.title}`}
                    disabled={busyId !== null}
                    onPress={() => {
                      void handleChooseCandidate(targetTrack, candidate);
                    }}
                    style={({ pressed }) => [
                      styles.sourceRow,
                      {
                        borderTopWidth: StyleSheet.hairlineWidth,
                        borderTopColor: colors.border,
                        opacity: pressed || busyId !== null ? 0.6 : 1,
                      },
                    ]}
                  >
                    <Cover
                      uri={candidate.artworkUri}
                      title={candidate.title}
                      size={40}
                      borderRadius={radius[8]}
                    />
                    <View style={styles.sourceInfo}>
                      <Text
                        numberOfLines={1}
                        style={[styles.rowLabel, { color: colors.text }]}
                      >
                        {candidate.title}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[styles.rowHint, { color: colors.textMuted }]}
                      >
                        {candidate.artist}
                        {candidate.duration > 0
                          ? ` · ${formatTime(candidate.duration)}`
                          : ''}
                      </Text>
                    </View>
                    {busyId === candidate.id ? (
                      <ActivityIndicator size="small" color={colors.accent} />
                    ) : null}
                  </Pressable>
                ))
              : null}
          </View>
        ) : null}
      </BottomSheet>
      <DownloadSheet
        visible={downloadTarget !== null}
        track={downloadTarget}
        onClose={() => setDownloadTarget(null)}
      />
    </TrackMenuContext.Provider>
  );
}

export function useTrackMenu(): TrackMenuContextValue {
  const context = useContext(TrackMenuContext);
  if (!context) {
    throw new Error('useTrackMenu 必须在 TrackMenuProvider 内使用');
  }
  return context;
}

const styles = StyleSheet.create({
  section: {
    paddingBottom: space[8],
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space[16],
    minHeight: 50,
  },
  rowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[10],
  },
  rowLabel: {
    fontSize: 15,
    flexShrink: 1,
  },
  rowHint: {
    fontSize: 13,
    marginLeft: space[12],
  },
  createRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[12],
    paddingBottom: space[12],
  },
  input: {
    flex: 1,
    borderRadius: radius[16],
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space[12],
    paddingVertical: space[8],
    fontSize: 14,
    minHeight: 40,
  },
  blank: {
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    paddingVertical: space[16],
  },
  loadingBox: {
    alignItems: 'center',
    gap: space[12],
    paddingVertical: space[16],
  },
  errorText: {
    fontSize: 13,
    textAlign: 'center',
  },
  sourceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: space[12],
    minHeight: 56,
  },
  sourceInfo: {
    flex: 1,
    marginLeft: space[12],
  },
  fallbackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius[16],
    paddingHorizontal: space[12],
    paddingVertical: space[12],
    minHeight: 56,
    marginBottom: space[12],
  },
});
