import React, { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLibrary } from '../../core/library/LibraryProvider';
import { usePlayer } from '../../core/player/PlayerProvider';
import { ActionSheet } from '../../design/components/ActionSheet';
import { AmbientBackdrop } from '../../design/components/AmbientBackdrop';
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

export function PlaylistScreen({ playlistId }: PlaylistScreenProps) {
  const { colors, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { playlists, renamePlaylist, deletePlaylist } = useLibrary();
  const { playTrack, currentTrack, status } = usePlayer();
  const { openTrackMenu } = useTrackMenu();
  const [menuVisible, setMenuVisible] = useState(false);
  const [renameVisible, setRenameVisible] = useState(false);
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
            description="它可能已经被删除"
            actionLabel="返回"
            onAction={navigation.pop}
          />
        </View>
      </View>
    );
  }

  const list = playlist.tracks;
  const coverTrack = list[0];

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
        subtitle={`${list.length} 首歌曲`}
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
            description="在任意曲目的菜单里选择「添加到歌单」，把喜欢的歌放进来"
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
                  title={playlist.name}
                  size={104}
                  borderRadius={radius[28]}
                />
              </View>
              <View style={styles.heroInfo}>
                <Text style={[styles.heroKicker, { color: colors.accent }]}>
                  歌单
                </Text>
                <Text
                  numberOfLines={2}
                  style={[styles.heroTitle, { color: colors.text }]}
                >
                  {playlist.name}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[styles.heroSub, { color: colors.textMuted }]}
                >
                  {list.length} 首歌曲
                </Text>
                <View style={styles.heroAction}>
                  <PrimaryButton
                    label="播放全部"
                    compact
                    onPress={() => {
                      void playTrack(list[0], list);
                    }}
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
              onMore={() => openTrackMenu(track, { playlistId: playlist.id })}
            />
          )}
        />
      )}

      <ActionSheet
        visible={menuVisible}
        title={playlist.name}
        onClose={() => setMenuVisible(false)}
        actions={[
          {
            label: '重命名',
            onPress: () => setRenameVisible(true),
          },
          {
            label: '删除歌单',
            hint: '不会删除本地音乐文件',
            danger: true,
            onPress: () => {
              deletePlaylist(playlist.id);
              navigation.pop();
            },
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
