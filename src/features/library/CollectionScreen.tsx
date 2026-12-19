import React, { useMemo } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { groupAlbums } from '../../core/library/grouping';
import { useLibrary } from '../../core/library/LibraryProvider';
import { usePlayer } from '../../core/player/PlayerProvider';
import type { Track } from '../../core/types';
import { Cover } from '../../design/components/Cover';
import { EmptyState } from '../../design/components/EmptyState';
import { PageHeader } from '../../design/components/PageHeader';
import { PrimaryButton } from '../../design/components/PrimaryButton';
import { TrackRow } from '../../design/components/TrackRow';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { useNavigation } from '../navigation/NavigationProvider';
import { useTrackMenu } from '../track/TrackMenuProvider';

interface CollectionScreenProps {
  kind: 'album' | 'artist' | 'favorites' | 'recent';
  value?: string;
}

export function CollectionScreen({ kind, value }: CollectionScreenProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { tracks, favorites, recentTracks } = useLibrary();
  const { playTrack, currentTrack } = usePlayer();
  const { openTrackMenu } = useTrackMenu();

  const { title, subtitle, list, emptyTitle, emptyDesc } = useMemo(() => {
    if (kind === 'favorites') {
      return {
        title: '我的收藏',
        subtitle: `${favorites.length} 首歌曲`,
        list: favorites,
        emptyTitle: '还没有收藏歌曲',
        emptyDesc: '在曲目菜单里点「收藏」，喜欢的歌会出现在这里',
      };
    }
    if (kind === 'recent') {
      return {
        title: '最近播放',
        subtitle: `${recentTracks.length} 首歌曲`,
        list: recentTracks,
        emptyTitle: '还没有播放记录',
        emptyDesc: '播放过的歌曲会出现在这里，随时可以再听一遍',
      };
    }
    if (kind === 'album') {
      const album = groupAlbums(tracks).find(item => item.key === value);
      return {
        title: album?.name ?? '专辑',
        subtitle: album
          ? `${album.artist} · ${album.tracks.length} 首`
          : '未找到这张专辑',
        list: album?.tracks ?? [],
        emptyTitle: '未找到这张专辑',
        emptyDesc: '它可能已经从曲库中移除',
      };
    }
    const artistTracks = tracks.filter(track => track.artist === value);
    return {
      title: value ?? '歌手',
      subtitle: `${artistTracks.length} 首歌曲`,
      list: artistTracks,
      emptyTitle: '未找到这位歌手',
      emptyDesc: '它可能已经从曲库中移除',
    };
  }, [kind, value, tracks, favorites, recentTracks]);

  const coverTrack: Track | undefined = list[0];

  const handlePlayAll = () => {
    if (list.length > 0) {
      void playTrack(list[0], list);
    }
  };

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: colors.background, paddingTop: insets.top },
      ]}
    >
      <PageHeader title={title} subtitle={subtitle} onBack={navigation.pop} />
      {list.length === 0 ? (
        <View style={styles.emptyWrap}>
          <EmptyState title={emptyTitle} description={emptyDesc} />
        </View>
      ) : (
        <FlatList
          data={list}
          keyExtractor={item => item.id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          extraData={currentTrack?.id ?? null}
          ListHeaderComponent={
            <View style={styles.hero}>
              <Cover
                uri={coverTrack?.artworkUri}
                title={title}
                size={92}
                borderRadius={kind === 'album' ? radius[8] : radius[16]}
              />
              <View style={styles.heroInfo}>
                <Text
                  numberOfLines={2}
                  style={[styles.heroTitle, { color: colors.text }]}
                >
                  {title}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[styles.heroSub, { color: colors.textMuted }]}
                >
                  {subtitle}
                </Text>
                <View style={styles.heroAction}>
                  <PrimaryButton
                    label="播放全部"
                    compact
                    onPress={handlePlayAll}
                  />
                </View>
              </View>
            </View>
          }
          renderItem={({ item: track, index }) => (
            <TrackRow
              track={track}
              index={index}
              active={currentTrack?.id === track.id}
              onPress={() => {
                void playTrack(track, list);
              }}
              onMore={() => openTrackMenu(track)}
            />
          )}
        />
      )}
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
  content: {
    paddingHorizontal: space[20],
    paddingBottom: space[32],
  },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: space[16],
  },
  heroInfo: {
    flex: 1,
    marginLeft: space[16],
  },
  heroTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  heroSub: {
    marginTop: space[4],
    fontSize: 12,
  },
  heroAction: {
    marginTop: space[12],
    flexDirection: 'row',
  },
});
