import React, { useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLibrary } from '../../core/library/LibraryProvider';
import { usePlayer } from '../../core/player/PlayerProvider';
import { ActionSheet } from '../../design/components/ActionSheet';
import { Cover } from '../../design/components/Cover';
import { EmptyState } from '../../design/components/EmptyState';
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
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { playlists, renamePlaylist, deletePlaylist } = useLibrary();
  const { playTrack, currentTrack } = usePlayer();
  const { openTrackMenu } = useTrackMenu();
  const [menuVisible, setMenuVisible] = useState(false);
  const [renameVisible, setRenameVisible] = useState(false);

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
          >
            <Text style={[styles.moreButton, { color: colors.text }]}>⋯</Text>
          </Pressable>
        }
      />

      {list.length === 0 ? (
        <View style={styles.emptyWrap}>
          <EmptyState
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
            <View style={styles.hero}>
              <Cover
                uri={coverTrack?.artworkUri}
                title={playlist.name}
                size={92}
                borderRadius={radius[8]}
              />
              <View style={styles.heroInfo}>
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
              onPress={() => {
                void playTrack(track, list);
              }}
              onMore={() =>
                openTrackMenu(track, { playlistId: playlist.id })
              }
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
    fontSize: 22,
    lineHeight: 24,
    paddingHorizontal: space[4],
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
