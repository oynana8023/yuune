import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLibrary } from '../../core/library/LibraryProvider';
import { usePlayer } from '../../core/player/PlayerProvider';
import type { Track } from '../../core/types';
import { Cover } from '../../design/components/Cover';
import { PrimaryButton } from '../../design/components/PrimaryButton';
import { TransportIcon } from '../../design/components/TransportIcon';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { useNavigation } from '../navigation/NavigationProvider';

export function MusicScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const {
    tracks,
    scanning,
    permissionGranted,
    recentTracks,
    playlists,
    refreshLibrary,
  } = useLibrary();
  const { currentTrack, status, playTrack, togglePlay } = usePlayer();

  const playing = status === 'playing' || status === 'buffering';
  const heroTrack: Track | null = useMemo(
    () => currentTrack ?? recentTracks[0] ?? null,
    [currentTrack, recentTracks],
  );
  const isCurrent = Boolean(
    currentTrack && heroTrack && currentTrack.id === heroTrack.id,
  );

  const handleHeroPress = () => {
    if (isCurrent) {
      navigation.push({ name: 'player' });
      return;
    }
    if (heroTrack) {
      void playTrack(heroTrack, recentTracks.length > 0 ? recentTracks : [heroTrack]);
      navigation.push({ name: 'player' });
    }
  };

  const handleHeroToggle = () => {
    if (isCurrent) {
      void togglePlay();
      return;
    }
    if (heroTrack) {
      void playTrack(
        heroTrack,
        recentTracks.length > 0 ? recentTracks : [heroTrack],
      );
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: insets.top + space[16],
        },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <View style={styles.brandCol}>
          <Text style={[styles.brand, { color: colors.text }]}>予音</Text>
          <Text style={[styles.slogan, { color: colors.textMuted }]}>
            你喜欢音乐，我喜欢你~
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="搜索"
          onPress={() => navigation.setTab('search')}
          style={[
            styles.searchPill,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          <Text style={[styles.searchPillText, { color: colors.textMuted }]}>
            搜索
          </Text>
        </Pressable>
      </View>

      {heroTrack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`继续听 ${heroTrack.title}`}
          onPress={handleHeroPress}
          style={({ pressed }) => [
            styles.heroCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <Cover
            uri={heroTrack.artworkUri}
            title={heroTrack.title}
            size={64}
            borderRadius={radius[16]}
          />
          <View style={styles.heroInfo}>
            <Text style={[styles.heroLabel, { color: colors.accent }]}>
              {isCurrent ? '正在播放' : '继续听'}
            </Text>
            <Text
              numberOfLines={1}
              style={[styles.heroTitle, { color: colors.text }]}
            >
              {heroTrack.title}
            </Text>
            <Text
              numberOfLines={1}
              style={[styles.heroArtist, { color: colors.textMuted }]}
            >
              {heroTrack.artist}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isCurrent && playing ? '暂停' : '播放'}
            hitSlop={8}
            onPress={handleHeroToggle}
            style={[
              styles.heroButton,
              { backgroundColor: colors.accent },
            ]}
          >
            <TransportIcon
              name={isCurrent && playing ? 'pause' : 'play'}
              size={22}
              color={colors.onAccent}
            />
          </Pressable>
        </Pressable>
      ) : (
        <View
          style={[
            styles.emptyCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.emptyTitle, { color: colors.text }]}>
            把喜欢的音乐放进来
          </Text>
          <Text style={[styles.emptyDesc, { color: colors.textMuted }]}>
            {permissionGranted === false
              ? '已拒绝读取音频权限。可再次授权；若系统不再弹出授权框，请到系统设置中为「予音」开启读取音频权限'
              : '授予读取音频权限后，予音会扫描出本机歌曲'}
          </Text>
          <View style={styles.emptyAction}>
            {scanning ? (
              <ActivityIndicator color={colors.accent} />
            ) : (
              <PrimaryButton
                label={permissionGranted === false ? '授权并扫描' : '扫描本地音乐'}
                onPress={() => {
                  void refreshLibrary(true);
                }}
                compact
              />
            )}
          </View>
        </View>
      )}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="本地曲库"
        onPress={() =>
          navigation.push({
            name: 'library',
          })
        }
        style={({ pressed }) => [
          styles.entryCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            opacity: pressed ? 0.8 : 1,
          },
        ]}
      >
        <View style={styles.entryInfo}>
          <Text style={[styles.entryTitle, { color: colors.text }]}>
            本地曲库
          </Text>
          <Text style={[styles.entryDesc, { color: colors.textMuted }]}>
            {scanning
              ? '正在扫描本地音乐…'
              : permissionGranted === false
              ? '尚未授权读取本地音乐'
              : `${tracks.length} 首歌曲`}
          </Text>
        </View>
        <Text style={[styles.entryChevron, { color: colors.textMuted }]}>
          ›
        </Text>
      </Pressable>

      {recentTracks.length > 0 ? (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              最近播放
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="查看全部最近播放"
              hitSlop={8}
              onPress={() =>
                navigation.push({
                  name: 'collection',
                  kind: 'recent',
                })
              }
            >
              <Text style={[styles.sectionMore, { color: colors.textMuted }]}>
                全部 ›
              </Text>
            </Pressable>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.horizontalList}
          >
            {recentTracks.slice(0, 12).map((track, index) => (
              <Pressable
                key={track.id}
                accessibilityRole="button"
                accessibilityLabel={`播放 ${track.title}`}
                onPress={() => {
                  void playTrack(track, recentTracks);
                }}
                style={({ pressed }) => [
                  styles.recentItem,
                  { opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <Cover
                  uri={track.artworkUri}
                  title={track.title}
                  size={118}
                  borderRadius={radius[16]}
                />
                <Text
                  numberOfLines={1}
                  style={[styles.recentTitle, { color: colors.text }]}
                >
                  {track.title}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[styles.recentArtist, { color: colors.textMuted }]}
                >
                  {track.artist}
                </Text>
                {index === 0 && currentTrack?.id === track.id ? (
                  <View
                    style={[
                      styles.playingDot,
                      { backgroundColor: colors.accent },
                    ]}
                  />
                ) : null}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {playlists.length > 0 ? (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>
              歌单
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="管理歌单"
              hitSlop={8}
              onPress={() => navigation.setTab('me')}
            >
              <Text style={[styles.sectionMore, { color: colors.textMuted }]}>
                管理 ›
              </Text>
            </Pressable>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.horizontalList}
          >
            {playlists.map(playlist => (
              <Pressable
                key={playlist.id}
                accessibilityRole="button"
                accessibilityLabel={`打开歌单 ${playlist.name}`}
                onPress={() =>
                  navigation.push({
                    name: 'playlist',
                    playlistId: playlist.id,
                  })
                }
                style={({ pressed }) => [
                  styles.playlistCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}
              >
                <View
                  style={[
                    styles.playlistCover,
                    { backgroundColor: colors.accentSoft },
                  ]}
                >
                  <Text
                    style={[styles.playlistLetter, { color: colors.accent }]}
                  >
                    {playlist.name.slice(0, 1)}
                  </Text>
                </View>
                <Text
                  numberOfLines={1}
                  style={[styles.recentTitle, { color: colors.text }]}
                >
                  {playlist.name}
                </Text>
                <Text
                  style={[styles.recentArtist, { color: colors.textMuted }]}
                >
                  {playlist.tracks.length} 首
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: space[20],
    paddingBottom: space[24],
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: space[24],
  },
  brandCol: {
    flex: 1,
  },
  brand: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: 2,
  },
  slogan: {
    marginTop: space[4],
    fontSize: 12,
    letterSpacing: 1,
  },
  searchPill: {
    paddingHorizontal: space[16],
    paddingVertical: space[8],
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 36,
    justifyContent: 'center',
  },
  searchPillText: {
    fontSize: 13,
  },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: space[16],
    borderRadius: radius[24],
    borderWidth: StyleSheet.hairlineWidth,
  },
  heroInfo: {
    flex: 1,
    marginLeft: space[16],
    marginRight: space[12],
  },
  heroLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1,
  },
  heroTitle: {
    marginTop: space[4],
    fontSize: 18,
    fontWeight: '600',
  },
  heroArtist: {
    marginTop: 2,
    fontSize: 12,
  },
  heroButton: {
    width: 46,
    height: 46,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCard: {
    padding: space[20],
    borderRadius: radius[24],
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'flex-start',
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
  },
  emptyDesc: {
    marginTop: space[8],
    fontSize: 13,
    lineHeight: 20,
  },
  emptyAction: {
    marginTop: space[16],
    minHeight: 36,
    justifyContent: 'center',
  },
  entryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: space[12],
    paddingVertical: space[16],
    paddingHorizontal: space[20],
    borderRadius: radius[16],
    borderWidth: StyleSheet.hairlineWidth,
  },
  entryInfo: {
    flex: 1,
  },
  entryTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  entryDesc: {
    marginTop: space[4],
    fontSize: 12,
  },
  entryChevron: {
    fontSize: 22,
    marginLeft: space[12],
  },
  section: {
    marginTop: space[24],
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: space[12],
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  sectionMore: {
    fontSize: 12,
  },
  horizontalList: {
    gap: space[12],
    paddingRight: space[8],
  },
  recentItem: {
    width: 118,
  },
  recentTitle: {
    marginTop: space[8],
    fontSize: 13,
    fontWeight: '500',
  },
  recentArtist: {
    marginTop: 2,
    fontSize: 11,
  },
  playingDot: {
    position: 'absolute',
    top: space[8],
    right: space[8],
    width: 8,
    height: 8,
    borderRadius: radius.full,
  },
  playlistCard: {
    width: 132,
    padding: space[12],
    borderRadius: radius[16],
    borderWidth: StyleSheet.hairlineWidth,
  },
  playlistCover: {
    width: '100%',
    height: 92,
    borderRadius: radius[8],
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space[8],
  },
  playlistLetter: {
    fontSize: 28,
    fontWeight: '700',
  },
});
