import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { formatDurationLabel } from '../../core/lyrics';
import type { RepeatMode, Track } from '../../core/types';
import { Cover } from '../../design/components/Cover';
import { Icon } from '../../design/components/Icon';

/** 横屏详情 / 待播面板的主题色，由 PlayerLandscape 按舞台注入。 */
export interface PanelPalette {
  title: string;
  muted: string;
  accent: string;
  divider: string;
  surface: string;
  surfaceBorder: string;
}

/** 歌手名可点：点击后跳到搜索并直接搜索该歌手。 */
export function ArtistLink({
  artist,
  color,
  size,
  numberOfLines = 1,
  style,
  onPress,
}: {
  artist: string;
  color: string;
  size: number;
  numberOfLines?: number;
  style?: object;
  onPress: (artist: string) => void;
}) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`搜索歌手 ${artist}`}
      hitSlop={8}
      onPress={() => onPress(artist)}
      style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1 }, style]}
    >
      <Text
        numberOfLines={numberOfLines}
        style={{ fontSize: size, fontWeight: '600', color }}
      >
        {artist}
        <Text style={{ fontSize: Math.max(9, size - 2), fontWeight: '700' }}>
          {'  ↗'}
        </Text>
      </Text>
    </Pressable>
  );
}

/** 将队列从当前曲目之后切出待播条目；列表循环时从队头补齐。 */
function buildUpNext(
  queue: Track[],
  currentIndex: number,
  repeat: RepeatMode,
  limit: number,
): { track: Track; index: number }[] {
  const total = queue.length;
  if (total <= 1 || currentIndex < 0) {
    return [];
  }
  const result: { track: Track; index: number }[] = [];
  // 队列循环时最多绕一圈，避免重复展示同一首
  const maxSteps = repeat === 'all' ? total - 1 : total - currentIndex - 1;
  for (
    let step = 1;
    step <= Math.min(maxSteps, limit);
    step += 1
  ) {
    const index = (currentIndex + step) % total;
    result.push({ track: queue[index], index });
  }
  return result;
}

export function TrackDetails({
  track,
  sourceLabel,
  palette,
  titleScale,
  compact,
  onSearchArtist,
}: {
  track: Track;
  sourceLabel: string;
  palette: PanelPalette;
  titleScale: number;
  compact: boolean;
  onSearchArtist: (artist: string) => void;
}) {
  const labelSize = compact ? 10 : 11;
  const valueSize = Math.round((compact ? 12 : 13) * titleScale);
  const rows: { label: string; value: string; artist?: boolean }[] = [];
  if (track.album) {
    rows.push({ label: '专辑', value: track.album });
  }
  rows.push({ label: '歌手', value: track.artist, artist: true });
  rows.push({ label: '来源', value: sourceLabel });
  rows.push({
    label: '时长',
    value: formatDurationLabel(track.duration),
  });
  return (
    <View style={styles.details}>
      {rows.map(row => (
        <View key={row.label} style={styles.detailRow}>
          <Text
            style={[
              styles.detailLabel,
              { fontSize: labelSize, color: palette.muted },
            ]}
          >
            {row.label}
          </Text>
          {row.artist ? (
            <ArtistLink
              artist={row.value}
              color={palette.accent}
              size={valueSize}
              numberOfLines={1}
              style={styles.detailValue}
              onPress={onSearchArtist}
            />
          ) : (
            <Text
              numberOfLines={1}
              style={[
                styles.detailValue,
                { fontSize: valueSize, color: palette.title },
              ]}
            >
              {row.value}
            </Text>
          )}
        </View>
      ))}
    </View>
  );
}

export function UpNextList({
  queue,
  currentIndex,
  repeat,
  shuffle,
  palette,
  compact,
  limit,
  onJumpTo,
  onOpenQueue,
}: {
  queue: Track[];
  currentIndex: number;
  repeat: RepeatMode;
  shuffle: boolean;
  palette: PanelPalette;
  compact: boolean;
  limit: number;
  onJumpTo: (index: number) => void;
  onOpenQueue: () => void;
}) {
  const items = buildUpNext(queue, currentIndex, repeat, limit);
  const total = queue.length;
  return (
    <View style={styles.upNext}>
      <View style={styles.sectionHead}>
        <Text
          style={[
            styles.sectionTitle,
            { fontSize: compact ? 11 : 12, color: palette.title },
          ]}
        >
          接下来播放
        </Text>
        <Text style={[styles.sectionMeta, { color: palette.muted }]}>
          {shuffle ? '随机' : `顺序 · ${Math.max(0, total - 1)} 首`}
        </Text>
      </View>
      {items.length === 0 ? (
        <Text
          style={[
            styles.emptyUpNext,
            { fontSize: compact ? 11 : 12, color: palette.muted },
          ]}
        >
          {repeat === 'one' ? '单曲循环中' : '已经是最后一首了'}
        </Text>
      ) : (
        items.map(({ track, index }) => (
          <Pressable
            key={`${track.id}-${index}`}
            accessibilityRole="button"
            accessibilityLabel={`播放 ${track.title}`}
            onPress={() => onJumpTo(index)}
            style={({ pressed }) => [
              styles.upNextRow,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Cover
              uri={track.artworkUri}
              title={track.title}
              size={compact ? 28 : 32}
              borderRadius={8}
            />
            <View style={styles.upNextInfo}>
              <Text
                numberOfLines={1}
                style={[
                  styles.upNextTitle,
                  { fontSize: compact ? 12 : 13, color: palette.title },
                ]}
              >
                {track.title}
              </Text>
              <Text
                numberOfLines={1}
                style={[
                  styles.upNextArtist,
                  { fontSize: compact ? 10 : 11, color: palette.muted },
                ]}
              >
                {track.artist}
              </Text>
            </View>
          </Pressable>
        ))
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="查看全部播放队列"
        onPress={onOpenQueue}
        style={({ pressed }) => [
          styles.queueLink,
          { borderTopColor: palette.divider, opacity: pressed ? 0.6 : 1 },
        ]}
      >
        <Text
          style={[
            styles.queueLinkText,
            { fontSize: compact ? 11 : 12, color: palette.accent },
          ]}
        >
          播放队列 · {total} 首
        </Text>
        <Icon name="chevronRight" size={14} color={palette.accent} />
      </Pressable>
    </View>
  );
}

/** 三栏右栏 / 右侧抽屉共用的详情 + 待播面板。 */
export function LandscapeInfoPanel({
  track,
  queue,
  currentIndex,
  repeat,
  shuffle,
  sourceLabel,
  palette,
  titleScale,
  compact,
  upNextLimit,
  showHeader,
  onSearchArtist,
  onJumpTo,
  onOpenQueue,
  onCloseDrawer,
}: {
  track: Track;
  queue: Track[];
  currentIndex: number;
  repeat: RepeatMode;
  shuffle: boolean;
  sourceLabel: string;
  palette: PanelPalette;
  titleScale: number;
  compact: boolean;
  upNextLimit: number;
  showHeader?: boolean;
  onSearchArtist: (artist: string) => void;
  onJumpTo: (index: number) => void;
  onOpenQueue: () => void;
  onCloseDrawer?: () => void;
}) {
  return (
    <View style={styles.panel}>
      {showHeader ? (
        <View style={[styles.panelHeader, { borderBottomColor: palette.divider }]}>
          <Text
            style={[
              styles.panelTitle,
              { color: palette.title, fontSize: compact ? 14 : 16 },
            ]}
          >
            歌曲详情
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="关闭详情抽屉"
            hitSlop={10}
            onPress={onCloseDrawer}
            style={({ pressed }) => [
              styles.panelClose,
              {
                borderColor: palette.surfaceBorder,
                opacity: pressed ? 0.55 : 1,
              },
            ]}
          >
            <Icon name="close" size={15} color={palette.title} />
          </Pressable>
        </View>
      ) : null}
      <Text
        numberOfLines={2}
        style={[
          styles.panelTrackTitle,
          {
            color: palette.title,
            fontSize: Math.round((compact ? 15 : 18) * titleScale),
          },
        ]}
      >
        {track.title}
      </Text>
      <ArtistLink
        artist={track.artist}
        color={palette.accent}
        size={Math.round((compact ? 12 : 13) * titleScale)}
        style={{ marginTop: 2, marginBottom: compact ? 8 : 12 }}
        onPress={onSearchArtist}
      />
      <TrackDetails
        track={track}
        sourceLabel={sourceLabel}
        palette={palette}
        titleScale={titleScale}
        compact={compact}
        onSearchArtist={onSearchArtist}
      />
      <View style={[styles.panelDivider, { backgroundColor: palette.divider }]} />
      <UpNextList
        queue={queue}
        currentIndex={currentIndex}
        repeat={repeat}
        shuffle={shuffle}
        palette={palette}
        compact={compact}
        limit={upNextLimit}
        onJumpTo={onJumpTo}
        onOpenQueue={onOpenQueue}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    flex: 1,
    minWidth: 0,
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 10,
    marginBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  panelTitle: {
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  panelClose: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  panelTrackTitle: {
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  panelDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 10,
  },
  details: {
    gap: 4,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 20,
  },
  detailLabel: {
    width: 36,
    fontWeight: '600',
    letterSpacing: 0.4,
  },
  detailValue: {
    flex: 1,
    fontWeight: '600',
  },
  upNext: {
    flex: 1,
    minHeight: 0,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  sectionTitle: {
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  sectionMeta: {
    fontSize: 10,
    fontWeight: '600',
  },
  emptyUpNext: {
    paddingVertical: 8,
    fontWeight: '500',
  },
  upNextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 5,
  },
  upNextInfo: {
    flex: 1,
    minWidth: 0,
  },
  upNextTitle: {
    fontWeight: '700',
  },
  upNextArtist: {
    fontWeight: '500',
    marginTop: 1,
  },
  queueLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 8,
    paddingTop: 9,
    paddingBottom: 2,
  },
  queueLinkText: {
    fontWeight: '700',
    letterSpacing: 0.3,
  },
});
