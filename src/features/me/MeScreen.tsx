import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLibrary } from '../../core/library/LibraryProvider';
import { usePlugins } from '../../core/plugins/PluginProvider';
import { PromptModal } from '../../design/components/PromptModal';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { useNavigation } from '../navigation/NavigationProvider';

export function MeScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const {
    favorites,
    playlists,
    recentTracks,
    recap,
    createPlaylist,
  } = useLibrary();
  const { plugins } = usePlugins();
  const [createVisible, setCreateVisible] = useState(false);

  const enabledCount = plugins.filter(item => item.enabled).length;

  const renderEntry = (
    label: string,
    hint: string,
    onPress: () => void,
    first = false,
  ) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.entryRow,
        {
          borderTopWidth: first ? 0 : StyleSheet.hairlineWidth,
          borderTopColor: colors.border,
          opacity: pressed ? 0.6 : 1,
        },
      ]}
    >
      <Text style={[styles.entryLabel, { color: colors.text }]}>{label}</Text>
      <Text style={[styles.entryHint, { color: colors.textMuted }]}>
        {hint ? `${hint}  ›` : '›'}
      </Text>
    </Pressable>
  );

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + space[16] },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Text style={[styles.heading, { color: colors.text }]}>我的</Text>
        <Text style={[styles.sub, { color: colors.textMuted }]}>
          所有数据只保存在本机
        </Text>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="查看听歌回顾"
          onPress={() => navigation.push({ name: 'recap' })}
          style={({ pressed }) => [
            styles.statsCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <View style={styles.statItem}>
            <Text style={[styles.statValue, { color: colors.text }]}>
              {recap.totalPlays}
            </Text>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>
              播放次数
            </Text>
          </View>
          <View style={[styles.statDivider, { backgroundColor: colors.border }]} />
          <View style={styles.statItem}>
            <Text style={[styles.statValue, { color: colors.text }]}>
              {recap.totalMinutes}
            </Text>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>
              听歌分钟
            </Text>
          </View>
          <View style={[styles.statDivider, { backgroundColor: colors.border }]} />
          <View style={styles.statItem}>
            <Text style={[styles.statValue, { color: colors.text }]}>
              {favorites.length}
            </Text>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>
              收藏
            </Text>
          </View>
        </Pressable>

        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          {renderEntry(
            '我的收藏',
            `${favorites.length} 首`,
            () =>
              navigation.push({
                name: 'collection',
                kind: 'favorites',
              }),
            true,
          )}
          {renderEntry('最近播放', `${recentTracks.length} 首`, () =>
            navigation.push({ name: 'collection', kind: 'recent' }),
          )}
          {renderEntry('听歌回顾', '本地统计', () =>
            navigation.push({ name: 'recap' }),
          )}
          {renderEntry(
            '音源插件',
            `${enabledCount}/${plugins.length} 启用`,
            () => navigation.push({ name: 'plugins' }),
          )}
          {renderEntry('设置', '', () =>
            navigation.push({ name: 'settings' }),
          )}
        </View>

        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            歌单
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="新建歌单"
            hitSlop={8}
            onPress={() => setCreateVisible(true)}
          >
            <Text style={[styles.createText, { color: colors.accent }]}>
              ＋ 新建
            </Text>
          </Pressable>
        </View>

        {playlists.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.emptyText, { color: colors.textMuted }]}>
              还没有歌单。新建一个，再从曲目菜单里把喜欢的歌加进来。
            </Text>
          </View>
        ) : (
          playlists.map(playlist => (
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
                styles.playlistRow,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  opacity: pressed ? 0.7 : 1,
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
              <View style={styles.playlistInfo}>
                <Text
                  numberOfLines={1}
                  style={[styles.playlistName, { color: colors.text }]}
                >
                  {playlist.name}
                </Text>
                <Text
                  style={[styles.playlistCount, { color: colors.textMuted }]}
                >
                  {playlist.tracks.length} 首歌曲
                </Text>
              </View>
              <Text style={[styles.chevron, { color: colors.textMuted }]}>
                ›
              </Text>
            </Pressable>
          ))
        )}
      </ScrollView>

      <PromptModal
        visible={createVisible}
        title="新建歌单"
        placeholder="给歌单起个名字"
        confirmLabel="创建"
        onCancel={() => setCreateVisible(false)}
        onConfirm={name => {
          const playlist = createPlaylist(name);
          if (playlist) {
            navigation.push({
              name: 'playlist',
              playlistId: playlist.id,
            });
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    paddingHorizontal: space[20],
    paddingBottom: space[32],
  },
  heading: {
    fontSize: 20,
    fontWeight: '600',
  },
  sub: {
    marginTop: space[4],
    fontSize: 12,
  },
  statsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: space[20],
    paddingVertical: space[16],
    borderRadius: radius[24],
    borderWidth: StyleSheet.hairlineWidth,
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
  },
  statValue: {
    fontSize: 24,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    marginTop: space[4],
    fontSize: 11,
  },
  statDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
  },
  card: {
    marginTop: space[16],
    paddingHorizontal: space[16],
    borderRadius: radius[16],
    borderWidth: StyleSheet.hairlineWidth,
  },
  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space[16],
    minHeight: 52,
  },
  entryLabel: {
    fontSize: 15,
  },
  entryHint: {
    fontSize: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: space[24],
    marginBottom: space[12],
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  createText: {
    fontSize: 13,
    fontWeight: '600',
  },
  emptyCard: {
    padding: space[16],
    borderRadius: radius[16],
    borderWidth: StyleSheet.hairlineWidth,
  },
  emptyText: {
    fontSize: 13,
    lineHeight: 20,
  },
  playlistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: space[12],
    borderRadius: radius[16],
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: space[8],
  },
  playlistCover: {
    width: 44,
    height: 44,
    borderRadius: radius[8],
    alignItems: 'center',
    justifyContent: 'center',
  },
  playlistLetter: {
    fontSize: 18,
    fontWeight: '700',
  },
  playlistInfo: {
    flex: 1,
    marginLeft: space[12],
  },
  playlistName: {
    fontSize: 15,
    fontWeight: '500',
  },
  playlistCount: {
    marginTop: 2,
    fontSize: 12,
  },
  chevron: {
    fontSize: 20,
    marginLeft: space[8],
  },
});
