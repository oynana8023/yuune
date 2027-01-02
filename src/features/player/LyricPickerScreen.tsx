import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { parseLrc } from '../../core/lyrics';
import {
  getLyricBinding,
  loadLyricBindings,
  removeLyricBinding,
  setLyricBinding,
  type LyricBinding,
} from '../../core/lyrics/lyricBindings';
import {
  fetchLyricVersionLrc,
  LYRIC_PLATFORMS,
  searchLyricVersions,
  type LyricPlatformId,
  type LyricVersion,
} from '../../core/lyrics/lyricPlatforms';
import { usePlayer } from '../../core/player/PlayerProvider';
import { withAlpha } from '../../design/color';
import { useCardTint } from '../../design/backdrop/cardTint';
import { CardDecor } from '../../design/components/CardDecor';
import { EmptyState } from '../../design/components/EmptyState';
import { LoadingState } from '../../design/components/StateView';
import { Icon } from '../../design/components/Icon';
import { PageHeader } from '../../design/components/PageHeader';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { useNavigation } from '../navigation/NavigationProvider';

interface PreviewState {
  item: LyricVersion;
  lines: string[];
  loading: boolean;
}

const PLATFORM_COLOR: Record<LyricPlatformId, string> = {
  netease: '#D43C3C',
  kugou: '#2D8CF0',
  qq: '#31C27C',
};

function formatDuration(ms?: number): string {
  if (!ms || ms <= 0) {
    return '';
  }
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${(total % 60).toString().padStart(2, '0')}`;
}

/** 歌词版本选择器：直接搜索网易云 / 酷狗 / QQ 音乐等正规平台的歌词版本。 */
export function LyricPickerScreen() {
  const { colors } = useTheme();
  const cardTint = useCardTint();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { currentTrack, showNotice } = usePlayer();

  const initialQuery = useMemo(() => {
    if (!currentTrack) {
      return '';
    }
    const artist =
      currentTrack.artist && currentTrack.artist !== '未知歌手'
        ? currentTrack.artist
        : '';
    return `${currentTrack.title}${artist ? ` ${artist}` : ''}`;
  }, [currentTrack]);

  const [query, setQuery] = useState(initialQuery);
  const [searching, setSearching] = useState(false);
  const [versions, setVersions] = useState<LyricVersion[]>([]);
  const [searched, setSearched] = useState(false);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [bindingTick, setBindingTick] = useState(0);
  const requestIdRef = useRef(0);

  useEffect(() => {
    void loadLyricBindings().then(() => setBindingTick(tick => tick + 1));
  }, []);

  const bindingKey = currentTrack?.id ?? '';
  const currentBinding = bindingTick >= 0 && bindingKey ? getLyricBinding(bindingKey) : null;

  const runSearch = useCallback(async (keyword: string) => {
    const trimmed = keyword.trim();
    if (!trimmed) {
      return;
    }
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setSearching(true);
    setSearched(true);
    try {
      const result = await searchLyricVersions(trimmed);
      if (requestIdRef.current === requestId) {
        setVersions(result.versions);
      }
    } catch {
      if (requestIdRef.current === requestId) {
        setVersions([]);
      }
    } finally {
      if (requestIdRef.current === requestId) {
        setSearching(false);
      }
    }
  }, []);

  // 进入页面即按当前曲目自动搜索一次正规平台歌词版本
  useEffect(() => {
    if (initialQuery) {
      void runSearch(initialQuery);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  const openPreview = useCallback(async (item: LyricVersion) => {
    setPreview({ item, lines: [], loading: true });
    try {
      const lrc = await fetchLyricVersionLrc(item);
      const parsed = parseLrc(lrc);
      const previewLines =
        parsed.length > 0
          ? parsed.slice(0, 10).map(line => line.text)
          : lrc
              .split('\n')
              .map(line => line.trim())
              .filter(Boolean)
              .slice(0, 10);
      setPreview({ item, lines: previewLines, loading: false });
    } catch {
      setPreview({ item, lines: [], loading: false });
    }
  }, []);

  const confirmBinding = useCallback(
    async (item: LyricVersion) => {
      if (!currentTrack) {
        return;
      }
      try {
        const lrc = await fetchLyricVersionLrc(item);
        const parsed = parseLrc(lrc);
        if (parsed.length === 0) {
          showNotice('该版本没有可用歌词，请换一个版本');
          return;
        }
        const binding: LyricBinding = {
          trackId: item.id,
          pluginId: item.platform,
          pluginName: item.platformName,
          platform: item.platform,
          title: item.title,
          artist: item.artist,
          lrc,
          boundAt: Date.now(),
        };
        await setLyricBinding(currentTrack.id, binding);
        setBindingTick(tick => tick + 1);
        setPreview(null);
        showNotice(`已关联${item.platformName}歌词：${item.title}`);
        navigation.pop();
      } catch {
        showNotice('关联失败，请稍后重试');
      }
    },
    [currentTrack, navigation, showNotice],
  );

  const unbind = useCallback(async () => {
    if (!bindingKey) {
      return;
    }
    await removeLyricBinding(bindingKey);
    setBindingTick(tick => tick + 1);
    showNotice('已恢复自动匹配歌词');
  }, [bindingKey, showNotice]);

  const renderVersion = useCallback(
    ({ item }: { item: LyricVersion }) => {
      const isBound =
        currentBinding?.platform === item.platform &&
        currentBinding?.trackId === item.id;
      return (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`预览歌词版本 ${item.title} ${item.artist}`}
          onPress={() => void openPreview(item)}
          style={({ pressed }) => [
            styles.versionRow,
            {
              backgroundColor: isBound
                ? cardTint.inkSoft
                : colors.glass,
              borderColor: isBound ? cardTint.ink : colors.border,
              opacity: pressed ? 0.72 : 1,
            },
          ]}
        >
          <View
            style={[
              styles.platformBadge,
              { backgroundColor: PLATFORM_COLOR[item.platform] },
            ]}
          >
            <Text style={styles.platformText}>
              {item.platform === 'qq' ? 'Q' : item.platform === 'kugou' ? '酷' : '云'}
            </Text>
          </View>
          <View style={styles.versionInfo}>
            <Text numberOfLines={1} style={[styles.versionTitle, { color: colors.text }]}>
              {item.title}
            </Text>
            <Text numberOfLines={1} style={[styles.versionSub, { color: colors.textMuted }]}>
              {item.artist}
              {item.album ? ` · ${item.album}` : ''}
            </Text>
          </View>
          <Text style={[styles.versionDuration, { color: colors.textMuted }]}>
            {formatDuration(item.duration)}
          </Text>
          {isBound ? (
            <View style={[styles.boundBadge, { backgroundColor: cardTint.ink }]}>
              <Text style={[styles.boundText, { color: colors.onAccent }]}>已关联</Text>
            </View>
          ) : (
            <Icon name="chevronRight" size={14} color={colors.textMuted} />
          )}
        </Pressable>
      );
    },
    [cardTint, colors, currentBinding, openPreview],
  );

  return (
    <View style={[styles.root, { backgroundColor: 'transparent' }]}>
      <View style={{ paddingTop: insets.top }}>
        <PageHeader title="更换歌词版本" onBack={navigation.pop} />
      </View>

      <View style={[styles.searchWrap, { paddingHorizontal: space[20] }]}>
        <View
          style={[
            styles.searchBox,
            {
              backgroundColor: cardTint.washGlass,
              borderColor: colors.border,
            },
          ]}
        >
          <CardDecor borderRadius={radius.full} blobSize={100} wash={0.5} particles={false} />
          <Icon name="search" size={18} color={cardTint.ink} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => void runSearch(query)}
            placeholder="搜索歌曲或歌手"
            placeholderTextColor={colors.textMuted}
            returnKeyType="search"
            autoCorrect={false}
            autoCapitalize="none"
            style={[styles.input, { color: colors.text }]}
          />
          {query.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="清空搜索"
              onPress={() => setQuery('')}
              hitSlop={8}
            >
              <Icon name="close" size={16} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="搜索歌词版本"
          onPress={() => void runSearch(query)}
          disabled={searching || !query.trim()}
          style={({ pressed }) => [
            styles.searchButton,
            {
              backgroundColor: cardTint.ink,
              opacity: searching || !query.trim() ? 0.5 : pressed ? 0.8 : 1,
            },
          ]}
        >
          {searching ? (
            <ActivityIndicator color={colors.onAccent} />
          ) : (
            <Text style={[styles.searchButtonText, { color: colors.onAccent }]}>
              搜索正规平台歌词
            </Text>
          )}
        </Pressable>
      </View>

      <View style={styles.sourceRow}>
        {LYRIC_PLATFORMS.map(platform => (
          <View
            key={platform.id}
            style={[
              styles.sourcePill,
              { backgroundColor: withAlpha(platform.color, 0.12) },
            ]}
          >
            <View
              style={[
                styles.sourceDot,
                { backgroundColor: platform.color },
              ]}
            />
            <Text style={[styles.sourceText, { color: platform.color }]}>
              {platform.shortName}
            </Text>
          </View>
        ))}
      </View>

      {currentBinding ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="恢复自动匹配歌词"
          onPress={() => void unbind()}
          style={({ pressed }) => [
            styles.unbindRow,
            {
              backgroundColor: withAlpha(colors.danger, 0.08),
              opacity: pressed ? 0.7 : 1,
            },
          ]}
        >
          <Icon name="swap" size={15} color={colors.danger} />
          <Text style={[styles.unbindText, { color: colors.danger }]}>
            已关联「{currentBinding.title}」，点此恢复自动匹配
          </Text>
        </Pressable>
      ) : null}

      {versions.length > 0 ? (
        <FlatList
          data={versions}
          keyExtractor={item => item.key}
          renderItem={renderVersion}
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + space[24] }]}
          showsVerticalScrollIndicator={false}
        />
      ) : searched && !searching ? (
        <View style={styles.stateWrap}>
          <EmptyState icon="search" title="没有找到可用版本" />
        </View>
      ) : null}

      {preview ? (
        <View style={styles.sheetMask}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="关闭歌词预览"
            style={StyleSheet.absoluteFill}
            onPress={() => setPreview(null)}
          />
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: cardTint.washGlass,
                borderColor: colors.border,
                paddingBottom: insets.bottom + space[16],
              },
            ]}
          >
            <CardDecor borderRadius={radius[28]} blobSize={180} />
            <View style={styles.sheetHead}>
              <View style={styles.sheetTitleCol}>
                <Text style={[styles.sheetTitle, { color: colors.text }]} numberOfLines={1}>
                  {preview.item.title}
                </Text>
                <Text style={[styles.sheetSub, { color: cardTint.ink }]} numberOfLines={1}>
                  {preview.item.artist} · {preview.item.platformName}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="关闭歌词预览"
                onPress={() => setPreview(null)}
                hitSlop={8}
              >
                <Icon name="close" size={20} color={colors.textMuted} />
              </Pressable>
            </View>
            <ScrollView style={styles.lyricPreview} showsVerticalScrollIndicator={false}>
              {preview.loading ? (
                <LoadingState
                  label="正在加载歌词预览…"
                  style={styles.previewLoading}
                />
              ) : preview.lines.length > 0 ? (
                preview.lines.map((line, index) => (
                  <Text key={index} style={[styles.lyricLine, { color: colors.text }]}>
                    {line}
                  </Text>
                ))
              ) : (
                <Text style={[styles.lyricLine, { color: colors.textMuted }]}>
                  该版本没有可预览的歌词
                </Text>
              )}
            </ScrollView>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="使用这个版本的歌词"
              onPress={() => void confirmBinding(preview.item)}
              disabled={preview.loading}
              style={({ pressed }) => [
                styles.confirmButton,
                { backgroundColor: cardTint.ink, opacity: preview.loading ? 0.5 : pressed ? 0.8 : 1 },
              ]}
            >
              <Text style={[styles.confirmText, { color: colors.onAccent }]}>
                使用这个版本的歌词
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  searchWrap: { gap: space[10], marginTop: space[4] },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space[16],
    minHeight: 48,
  },
  input: {
    flex: 1,
    marginLeft: space[10],
    fontSize: 14,
    paddingVertical: space[10],
  },
  searchButton: {
    minHeight: 42,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchButtonText: { fontSize: 14, fontWeight: '700' },
  sourceRow: {
    flexDirection: 'row',
    gap: space[8],
    paddingHorizontal: space[20],
    marginTop: space[10],
  },
  sourcePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[5],
    paddingHorizontal: space[10],
    paddingVertical: space[4],
    borderRadius: radius.full,
  },
  sourceDot: { width: 6, height: 6, borderRadius: 3 },
  sourceText: { fontSize: 12, fontWeight: '700' },
  unbindRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[8],
    marginHorizontal: space[20],
    marginTop: space[12],
    paddingHorizontal: space[14],
    paddingVertical: space[10],
    borderRadius: radius[16],
  },
  unbindText: { flex: 1, fontSize: 12, lineHeight: 17 },
  list: { paddingHorizontal: space[20], paddingTop: space[12] },
  versionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[12],
    padding: space[12],
    borderRadius: radius[20],
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: space[10],
  },
  platformBadge: {
    width: 34,
    height: 34,
    borderRadius: radius[12],
    alignItems: 'center',
    justifyContent: 'center',
  },
  platformText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  versionInfo: { flex: 1, minWidth: 0 },
  versionTitle: { fontSize: 15, fontWeight: '700' },
  versionSub: { marginTop: 3, fontSize: 12 },
  versionDuration: { fontSize: 12, fontVariant: ['tabular-nums'] },
  boundBadge: { paddingHorizontal: space[10], paddingVertical: space[4], borderRadius: radius.full },
  boundText: { fontSize: 12, fontWeight: '700' },
  stateWrap: { flex: 1, justifyContent: 'center' },
  sheetMask: {
    position: 'absolute',
    inset: 0,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.42)',
  },
  sheet: {
    borderTopLeftRadius: radius[28],
    borderTopRightRadius: radius[28],
    borderWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 0,
    paddingHorizontal: space[20],
    paddingTop: space[16],
    maxHeight: '70%',
  },
  sheetHead: { flexDirection: 'row', alignItems: 'center', marginBottom: space[12] },
  sheetTitleCol: { flex: 1 },
  sheetTitle: { fontSize: 18, fontWeight: '800' },
  sheetSub: { marginTop: 2, fontSize: 12, fontWeight: '700' },
  previewLoading: {
    paddingVertical: space[20],
    paddingHorizontal: 0,
  },
  lyricPreview: { maxHeight: 260 },
  lyricLine: { fontSize: 15, lineHeight: 26, marginBottom: space[2] },
  confirmButton: {
    minHeight: 48,
    borderRadius: radius[18],
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space[14],
  },
  confirmText: { fontSize: 15, fontWeight: '700' },
});
