import React, { useMemo } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { groupAlbums } from '../../core/library/grouping';
import { useLibrary } from '../../core/library/LibraryProvider';
import { usePlayer } from '../../core/player/PlayerProvider';
import type { Track } from '../../core/types';
import { AmbientBackdrop } from '../../design/components/AmbientBackdrop';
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

const KICKERS: Record<CollectionScreenProps['kind'], string> = {
  favorites: '我的收藏',
  recent: '最近播放',
  album: '专辑',
  artist: '歌手',
};

export function CollectionScreen({ kind, value }: CollectionScreenProps) {
  const { colors, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { tracks, favorites, recentTracks } = useLibrary();
  const { playTrack, currentTrack, status } = usePlayer();
  const { openTrackMenu } = useTrackMenu();
  const playing = status === 'playing' || status === 'buffering';
  const shadowStyle =
    mode === 'dark' ? { shadowOpacity: 0.42 } : { shadowOpacity: 0.1 };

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
      <AmbientBackdrop intensity={0.65} />
      <PageHeader title={title} subtitle={subtitle} onBack={navigation.pop} />
      {list.length === 0 ? (
        <View style={styles.emptyWrap}>
          <EmptyState
            icon={kind === 'favorites' ? 'heart' : 'music'}
            title={emptyTitle}
            description={emptyDesc}
          />
        </View>
      ) : (
        <FlatList
          data={list}
          keyExtractor={item => item.id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          extraData={currentTrack?.id ?? null}
          ListHeaderComponent={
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
                  title={title}
                  size={104}
                  borderRadius={kind === 'album' ? radius[20] : radius[28]}
                />
              </View>
              <View style={styles.heroInfo}>
                <Text style={[styles.heroKicker, { color: colors.accent }]}>
                  {KICKERS[kind]}
                </Text>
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
              playing={playing}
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
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: space[8],
    marginBottom: space[12],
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
  },
  heroKicker: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.4,
    marginBottom: space[4],
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 0.2,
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
