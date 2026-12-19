import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { groupAlbums, groupArtists } from '../../core/library/grouping';
import { useLibrary } from '../../core/library/LibraryProvider';
import { usePlayer } from '../../core/player/PlayerProvider';
import type { Track } from '../../core/types';
import { Cover } from '../../design/components/Cover';
import { EmptyState } from '../../design/components/EmptyState';
import { PageHeader } from '../../design/components/PageHeader';
import { TrackRow } from '../../design/components/TrackRow';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { useNavigation } from '../navigation/NavigationProvider';
import { useTrackMenu } from '../track/TrackMenuProvider';

type Segment = 'songs' | 'albums' | 'artists';
type SortKey = 'date' | 'title' | 'artist';

const SEGMENTS: { key: Segment; label: string }[] = [
  { key: 'songs', label: '歌曲' },
  { key: 'albums', label: '专辑' },
  { key: 'artists', label: '歌手' },
];

const SORTS: { key: SortKey; label: string }[] = [
  { key: 'date', label: '最近添加' },
  { key: 'title', label: '歌名' },
  { key: 'artist', label: '歌手' },
];

export function LibraryScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { tracks, scanning, permissionGranted, refreshLibrary } = useLibrary();
  const { playTrack, currentTrack } = usePlayer();
  const { openTrackMenu } = useTrackMenu();
  const [segment, setSegment] = useState<Segment>('songs');
  const [sortKey, setSortKey] = useState<SortKey>('date');

  const sortedTracks = useMemo(() => {
    const list = [...tracks];
    if (sortKey === 'title') {
      list.sort((a, b) => a.title.localeCompare(b.title, 'zh-CN'));
    } else if (sortKey === 'artist') {
      list.sort((a, b) => a.artist.localeCompare(b.artist, 'zh-CN'));
    } else {
      list.sort((a, b) => (b.dateAdded ?? 0) - (a.dateAdded ?? 0));
    }
    return list;
  }, [tracks, sortKey]);

  const albums = useMemo(() => groupAlbums(tracks), [tracks]);
  const artists = useMemo(() => groupArtists(tracks), [tracks]);

  const handlePlay = (track: Track, list: Track[]) => {
    void playTrack(track, list);
  };

  const sortHeader = (
    <View style={styles.sortRow}>
      {SORTS.map(item => {
        const active = sortKey === item.key;
        return (
          <Pressable
            key={item.key}
            accessibilityRole="button"
            accessibilityLabel={`按${item.label}排序`}
            onPress={() => setSortKey(item.key)}
            style={[
              styles.sortPill,
              {
                backgroundColor: active ? colors.accentSoft : colors.surface,
                borderColor: active ? colors.accent : colors.border,
              },
            ]}
          >
            <Text
              style={[
                styles.sortText,
                { color: active ? colors.accent : colors.textMuted },
              ]}
            >
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );

  const renderSongs = () => (
    <FlatList
      data={sortedTracks}
      keyExtractor={item => item.id}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.content}
      initialNumToRender={20}
      extraData={currentTrack?.id ?? null}
      ListHeaderComponent={sortHeader}
      renderItem={({ item: track, index }) => (
        <TrackRow
          track={track}
          index={index}
          active={currentTrack?.id === track.id}
          onPress={() => handlePlay(track, sortedTracks)}
          onMore={() => openTrackMenu(track)}
        />
      )}
    />
  );

  const renderAlbums = () => (
    <FlatList
      data={albums}
      keyExtractor={item => item.key}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.content}
      initialNumToRender={12}
      renderItem={({ item: album }) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`专辑 ${album.name}`}
          onPress={() =>
            navigation.push({
              name: 'collection',
              kind: 'album',
              value: album.key,
            })
          }
          style={({ pressed }) => [
            styles.groupRow,
            { opacity: pressed ? 0.65 : 1 },
          ]}
        >
          <Cover
            uri={album.artworkUri}
            title={album.name}
            size={52}
            borderRadius={radius[8]}
          />
          <View style={styles.groupInfo}>
            <Text
              numberOfLines={1}
              style={[styles.groupTitle, { color: colors.text }]}
            >
              {album.name}
            </Text>
            <Text
              numberOfLines={1}
              style={[styles.groupSub, { color: colors.textMuted }]}
            >
              {album.artist} · {album.tracks.length} 首
            </Text>
          </View>
          <Text style={[styles.chevron, { color: colors.textMuted }]}>›</Text>
        </Pressable>
      )}
    />
  );

  const renderArtists = () => (
    <FlatList
      data={artists}
      keyExtractor={item => item.key}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.content}
      initialNumToRender={12}
      renderItem={({ item: artist }) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`歌手 ${artist.name}`}
          onPress={() =>
            navigation.push({
              name: 'collection',
              kind: 'artist',
              value: artist.name,
            })
          }
          style={({ pressed }) => [
            styles.groupRow,
            { opacity: pressed ? 0.65 : 1 },
          ]}
        >
          <Cover
            uri={artist.artworkUri}
            title={artist.name}
            size={52}
            borderRadius={radius.full}
          />
          <View style={styles.groupInfo}>
            <Text
              numberOfLines={1}
              style={[styles.groupTitle, { color: colors.text }]}
            >
              {artist.name}
            </Text>
            <Text
              numberOfLines={1}
              style={[styles.groupSub, { color: colors.textMuted }]}
            >
              {artist.trackCount} 首歌曲 · {artist.albumCount} 张专辑
            </Text>
          </View>
          <Text style={[styles.chevron, { color: colors.textMuted }]}>›</Text>
        </Pressable>
      )}
    />
  );

  const renderBody = () => {
    if (scanning && tracks.length === 0) {
      return (
        <View style={styles.centerBox}>
          <ActivityIndicator color={colors.accent} />
          <Text style={[styles.centerText, { color: colors.textMuted }]}>
            正在扫描本地音乐…
          </Text>
        </View>
      );
    }
    if (permissionGranted === false || tracks.length === 0) {
      return (
        <View style={styles.emptyWrap}>
          <EmptyState
            title={
              permissionGranted === false
                ? '需要读取本地音乐权限'
                : '还没有发现本地音乐'
            }
            description={
              permissionGranted === false
                ? '予音只读取本机音频文件用于播放，不会上传任何内容。若系统不再弹出授权框，请到系统设置中为「予音」开启读取音频权限'
                : '把音频文件放进手机后，点击重新扫描'
            }
            actionLabel={
              permissionGranted === false ? '授权并扫描' : '重新扫描'
            }
            onAction={() => {
              void refreshLibrary(true);
            }}
          />
        </View>
      );
    }
    if (segment === 'albums') {
      return albums.length > 0 ? (
        renderAlbums()
      ) : (
        <View style={styles.emptyWrap}>
          <EmptyState title="暂无专辑" />
        </View>
      );
    }
    if (segment === 'artists') {
      return artists.length > 0 ? (
        renderArtists()
      ) : (
        <View style={styles.emptyWrap}>
          <EmptyState title="暂无歌手" />
        </View>
      );
    }
    return renderSongs();
  };

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: colors.background, paddingTop: insets.top },
      ]}
    >
      <PageHeader
        title="本地曲库"
        subtitle={`${tracks.length} 首歌曲`}
        onBack={navigation.pop}
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="重新扫描"
            hitSlop={8}
            disabled={scanning}
            onPress={() => {
              void refreshLibrary(false);
            }}
          >
            <Text
              style={[
                styles.headerAction,
                { color: scanning ? colors.textMuted : colors.accent },
              ]}
            >
              扫描
            </Text>
          </Pressable>
        }
      />
      {tracks.length > 0 ? (
        <View style={styles.segmentRow}>
          {SEGMENTS.map(item => {
            const active = segment === item.key;
            return (
              <Pressable
                key={item.key}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                onPress={() => setSegment(item.key)}
                style={[
                  styles.segment,
                  {
                    backgroundColor: active ? colors.surface : 'transparent',
                    borderColor: active ? colors.border : 'transparent',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    { color: active ? colors.text : colors.textMuted },
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {renderBody()}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  headerAction: {
    fontSize: 13,
    fontWeight: '600',
  },
  segmentRow: {
    flexDirection: 'row',
    marginHorizontal: space[20],
    marginBottom: space[8],
    padding: space[4],
    borderRadius: radius.full,
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: space[8],
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '500',
  },
  content: {
    paddingHorizontal: space[20],
    paddingBottom: space[32],
  },
  sortRow: {
    flexDirection: 'row',
    gap: space[8],
    paddingVertical: space[12],
  },
  sortPill: {
    paddingHorizontal: space[12],
    paddingVertical: space[4],
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  sortText: {
    fontSize: 12,
  },
  groupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: space[8],
    minHeight: 68,
  },
  groupInfo: {
    flex: 1,
    marginLeft: space[12],
  },
  groupTitle: {
    fontSize: 15,
    fontWeight: '500',
  },
  groupSub: {
    marginTop: 2,
    fontSize: 12,
  },
  chevron: {
    fontSize: 20,
    marginLeft: space[8],
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: space[32],
    gap: space[12],
  },
  centerText: {
    fontSize: 13,
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: space[20],
  },
});
