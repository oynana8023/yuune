import React, { useMemo } from 'react';
import {
  Linking,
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
import { withAlpha } from '../../design/color';
import { floatingText } from '../../design/floatingText';
import { useCardTint } from '../../design/backdrop/cardTint';
import { BrandLogo } from '../../design/components/BrandLogo';
import { Cover } from '../../design/components/Cover';
import { EqualizerBars } from '../../design/components/EqualizerBars';
import { Icon } from '../../design/components/Icon';
import { PrimaryButton } from '../../design/components/PrimaryButton';
import { LoadingState } from '../../design/components/StateView';
import { TransportIcon } from '../../design/components/TransportIcon';
import { contentMaxWidth, radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { useNavigation } from '../navigation/NavigationProvider';

export function MusicScreen() {
  const { colors, mode } = useTheme();
  const cardTint = useCardTint();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const {
    tracks,
    scanning,
    permissionGranted,
    recentTracks,
    playlists,
    refreshLibrary,
    matchJob,
  } = useLibrary();
  const { currentTrack, status, playTrack, togglePlay } = usePlayer();

  const playing = status === 'playing' || status === 'buffering';
  const heroTrack: Track | null = useMemo(
    () => currentTrack ?? recentTracks[0] ?? null,
    [currentTrack, recentTracks],
  );
  const heroContext = useMemo(() => {
    if (!heroTrack) {
      return [];
    }
    return recentTracks.some(item => item.id === heroTrack.id)
      ? recentTracks
      : [heroTrack, ...recentTracks];
  }, [heroTrack, recentTracks]);
  const isCurrent = Boolean(
    currentTrack && heroTrack && currentTrack.id === heroTrack.id,
  );
  const textGlow = floatingText(mode);

  const handleHeroPress = () => {
    if (isCurrent) {
      navigation.push({ name: 'player' });
      return;
    }
    if (heroTrack) {
      void playTrack(heroTrack, heroContext);
      navigation.push({ name: 'player' });
    }
  };

  const handleHeroToggle = () => {
    if (isCurrent) {
      void togglePlay();
      return;
    }
    if (heroTrack) {
      void playTrack(heroTrack, heroContext);
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: 'transparent' }]}>
      <ScrollView
        style={styles.scroll}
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
            <View style={styles.brandRow}>
              <BrandLogo size={34} />
              <Text style={[styles.brand, { color: colors.text }]}>予音</Text>
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="搜索"
            onPress={() => navigation.setTab('search')}
            style={({ pressed }) => [
              styles.searchPill,
              {
                opacity: pressed ? 0.6 : 1,
                transform: [{ scale: pressed ? 0.94 : 1 }],
              },
            ]}
          >
            <Icon name="search" size={16} color={colors.text} />
            <Text style={[styles.searchPillText, textGlow, { color: colors.text }]}>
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
                borderBottomColor: colors.border,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <View style={styles.heroLabelRow}>
              {isCurrent && playing ? (
                <EqualizerBars playing size={12} barCount={3} />
              ) : (
                <Icon name="sparkle" size={13} color={cardTint.ink} />
              )}
              <Text style={[styles.heroLabel, textGlow, { color: cardTint.ink }]}>
                {isCurrent ? '正在播放' : '继续听'}
              </Text>
            </View>
            <View style={styles.heroMain}>
              <View
                style={[
                  styles.heroCoverWrap,
                  {
                    shadowColor: cardTint.ink,
                  },
                ]}
              >
                <Cover
                  uri={heroTrack.artworkUri}
                  title={heroTrack.title}
                  size={88}
                  borderRadius={radius[24]}
                />
              </View>
              <View style={styles.heroInfo}>
                <Text
                  numberOfLines={1}
                  style={[styles.heroTitle, textGlow, { color: colors.text }]}
                >
                  {heroTrack.title}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[styles.heroArtist, textGlow, { color: colors.textMuted }]}
                >
                  {heroTrack.artist}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={isCurrent && playing ? '暂停' : '播放'}
                hitSlop={8}
                onPress={handleHeroToggle}
                style={({ pressed }) => [
                  styles.heroButton,
                  {
                    backgroundColor: cardTint.ink,
                    shadowColor: cardTint.ink,
                    transform: [{ scale: pressed ? 0.9 : 1 }],
                  },
                ]}
              >
                <TransportIcon
                  name={isCurrent && playing ? 'pause' : 'play'}
                  size={22}
                  color={colors.onAccent}
                />
              </Pressable>
            </View>
          </Pressable>
        ) : (
          <View
            style={[
              styles.emptyCard,
              {
                borderTopColor: colors.border,
              },
            ]}
          >
            <View style={styles.emptyTop}>
              <View
                style={[
                  styles.emptyIcon,
                  {
                    backgroundColor: withAlpha(cardTint.ink, 0.16),
                    borderColor: colors.border,
                  },
                ]}
              >
                <Icon name="music" size={24} color={cardTint.ink} />
              </View>
              <View style={styles.emptyTextCol}>
                <Text style={[styles.emptyTitle, textGlow, { color: colors.text }]}>
                  把喜欢的音乐放进来
                </Text>
              </View>
            </View>
            <View style={styles.emptyAction}>
              {scanning ? (
                <LoadingState label="正在扫描…" style={styles.emptyLoading} />
              ) : (
                <PrimaryButton
                  label={
                    permissionGranted === false
                      ? '去系统设置授权'
                      : '扫描本地音乐'
                  }
                  onPress={() => {
                    if (permissionGranted === false) {
                      void Linking.openSettings();
                      return;
                    }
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
              borderBottomColor: colors.border,
              opacity: pressed ? 0.7 : 1,
            },
          ]}
        >
          <View
            style={[styles.entryIcon, { backgroundColor: cardTint.inkSoft }]}
          >
            <Icon name="library" size={22} color={cardTint.ink} />
          </View>
          <View style={styles.entryInfo}>
            <Text style={[styles.entryTitle, textGlow, { color: colors.text }]}>
              本地曲库
            </Text>
            {scanning ? (
              <Text style={[styles.entryDesc, textGlow, { color: colors.textMuted }]}>
                扫描中…
              </Text>
            ) : tracks.length > 0 ? (
              <Text style={[styles.entryDesc, textGlow, { color: colors.textMuted }]}>
                {tracks.length} 首歌曲
              </Text>
            ) : null}
          </View>
          <Icon name="chevronRight" size={16} color={colors.textMuted} />
        </Pressable>

        {recentTracks.length > 0 ? (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, textGlow, { color: colors.text }]}>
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
                style={styles.sectionMoreRow}
              >
                <Text style={[styles.sectionMore, textGlow, { color: colors.textMuted }]}>
                  全部
                </Text>
                <Icon name="chevronRight" size={13} color={colors.textMuted} />
              </Pressable>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.horizontalList}
            >
              {recentTracks.slice(0, 12).map(track => {
                const active = currentTrack?.id === track.id;
                return (
                  <Pressable
                    key={track.id}
                    accessibilityRole="button"
                    accessibilityLabel={`播放 ${track.title}`}
                    onPress={() => {
                      void playTrack(track, recentTracks);
                    }}
                    style={({ pressed }) => [
                      styles.recentItem,
                      {
                        opacity: pressed ? 0.8 : 1,
                        transform: [{ scale: pressed ? 0.96 : 1 }],
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.recentCoverWrap,
                        {
                          shadowColor: colors.shadow,
                        },
                      ]}
                    >
                      <Cover
                        uri={track.artworkUri}
                        title={track.title}
                        size={130}
                        borderRadius={radius[24]}
                      />
                      {active ? (
                        <View
                          style={[
                            styles.playingBadge,
                            {
                              backgroundColor:
                                mode === 'dark'
                                  ? 'rgba(18, 16, 14, 0.68)'
                                  : 'rgba(255, 255, 255, 0.82)',
                              borderColor: colors.border,
                            },
                          ]}
                        >
                          <EqualizerBars
                            playing={playing}
                            size={12}
                            barCount={3}
                          />
                        </View>
                      ) : null}
                    </View>
                    <Text
                      numberOfLines={1}
                      style={[styles.recentTitle, textGlow, { color: colors.text }]}
                    >
                      {track.title}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[styles.recentArtist, textGlow, { color: colors.textMuted }]}
                    >
                      {track.artist}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {playlists.length > 0 ? (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, textGlow, { color: colors.text }]}>
                歌单
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="管理歌单"
                hitSlop={8}
                onPress={() => navigation.setTab('me')}
                style={styles.sectionMoreRow}
              >
                <Text style={[styles.sectionMore, textGlow, { color: colors.textMuted }]}>
                  管理
                </Text>
                <Icon name="chevronRight" size={13} color={colors.textMuted} />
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
                      opacity: pressed ? 0.7 : 1,
                      transform: [{ scale: pressed ? 0.96 : 1 }],
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.playlistCover,
                      { backgroundColor: cardTint.inkSoft },
                    ]}
                  >
                    <View
                      pointerEvents="none"
                      style={[
                        styles.playlistBlob,
                        { backgroundColor: withAlpha(cardTint.ink, 0.2) },
                      ]}
                    />
                    <View
                      pointerEvents="none"
                      style={[
                        styles.playlistSheen,
                        {
                          backgroundColor: withAlpha(
                            '#FFFFFF',
                            mode === 'dark' ? 0.08 : 0.34,
                          ),
                        },
                      ]}
                    />
                    <Text
                      style={[styles.playlistLetter, { color: cardTint.ink }]}
                    >
                      {playlist.name.slice(0, 1)}
                    </Text>
                  </View>
                  <Text
                    numberOfLines={1}
                    style={[styles.recentTitle, textGlow, { color: colors.text }]}
                  >
                    {playlist.name}
                  </Text>
                  <Text
                    style={[styles.recentArtist, textGlow, { color: colors.textMuted }]}
                  >
                    {matchJob?.playlistId === playlist.id
                      ? `匹配中 ${matchJob.progress.done}/${matchJob.progress.total}`
                      : `${playlist.tracks.length} 首`}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: space[20],
    paddingBottom: space[32],
    // Android 16 大屏（平板 / 折叠屏展开）下限制内容宽度并居中，避免卡片横向拉满变形
    width: '100%',
    maxWidth: contentMaxWidth,
    alignSelf: 'center',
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
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[10],
  },
  brand: {
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: 2,
  },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[6],
    paddingHorizontal: space[4],
    minHeight: 42,
  },
  searchPillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  heroCard: {
    paddingTop: space[16],
    paddingBottom: space[16],
    paddingHorizontal: space[4],
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  heroLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[6],
    marginBottom: space[12],
  },
  heroLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  heroMain: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  heroCoverWrap: {
    borderRadius: radius[24],
    shadowOpacity: 0.3,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  heroInfo: {
    flex: 1,
    marginLeft: space[16],
    marginRight: space[12],
  },
  heroTitle: {
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  heroArtist: {
    marginTop: space[4],
    fontSize: 13,
  },
  heroButton: {
    width: 54,
    height: 54,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.4,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  emptyCard: {
    paddingTop: space[18],
    paddingBottom: space[18],
    paddingHorizontal: space[4],
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  emptyTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: radius[20],
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTextCol: {
    flex: 1,
    marginLeft: space[14],
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  emptyAction: {
    marginTop: space[16],
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  emptyLoading: {
    paddingVertical: 0,
    paddingHorizontal: 0,
    alignItems: 'flex-start',
  },
  entryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: space[8],
    paddingVertical: space[14],
    paddingHorizontal: space[4],
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  entryIcon: {
    width: 46,
    height: 46,
    borderRadius: radius[16],
    alignItems: 'center',
    justifyContent: 'center',
  },
  entryInfo: {
    flex: 1,
    marginLeft: space[14],
  },
  entryTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  entryDesc: {
    marginTop: space[3],
    fontSize: 12,
  },
  section: {
    marginTop: space[28],
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: space[14],
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  sectionMoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[4],
  },
  sectionMore: {
    fontSize: 12,
    fontWeight: '500',
  },
  horizontalList: {
    gap: space[14],
    paddingRight: space[12],
    paddingVertical: space[2],
  },
  recentItem: {
    width: 130,
  },
  recentCoverWrap: {
    borderRadius: radius[24],
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  playingBadge: {
    position: 'absolute',
    right: space[8],
    bottom: space[8],
    width: 32,
    height: 26,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentTitle: {
    marginTop: space[10],
    fontSize: 13,
    fontWeight: '600',
  },
  recentArtist: {
    marginTop: 3,
    fontSize: 12,
  },
  playlistCard: {
    width: 140,
    padding: space[4],
  },
  playlistCover: {
    width: '100%',
    height: 112,
    borderRadius: radius[18],
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space[8],
    overflow: 'hidden',
  },
  playlistBlob: {
    position: 'absolute',
    width: 110,
    height: 110,
    borderRadius: 55,
    top: -44,
    right: -34,
  },
  playlistSheen: {
    position: 'absolute',
    width: 34,
    height: 180,
    borderRadius: radius.full,
    left: 88,
    top: -30,
    transform: [{ rotate: '22deg' }],
  },
  playlistLetter: {
    fontSize: 38,
    fontWeight: '800',
  },
});
