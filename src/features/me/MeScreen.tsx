import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLibrary } from '../../core/library/LibraryProvider';
import { usePlugins } from '../../core/plugins/PluginProvider';
import { withAlpha } from '../../design/color';
import { useCardTint } from '../../design/backdrop/cardTint';
import { AmbientBackdrop } from '../../design/components/AmbientBackdrop';
import { CardDecor } from '../../design/components/CardDecor';
import { Icon, type IconName } from '../../design/components/Icon';
import { PromptModal } from '../../design/components/PromptModal';
import { contentMaxWidth, radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { haptic } from '../../design/haptics';
import { clearCrashLog, readCrashLog } from '../../native/bridge';
import { useNavigation } from '../navigation/NavigationProvider';
import { CrashLogModal } from './CrashLogModal';

export function MeScreen() {
  const { colors, mode } = useTheme();
  const cardTint = useCardTint();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { favorites, playlists, recentTracks, recap, createPlaylist } =
    useLibrary();
  const { plugins } = usePlugins();
  const [createVisible, setCreateVisible] = useState(false);
  const [crashVisible, setCrashVisible] = useState(false);
  const [crashLog, setCrashLog] = useState('');

  const enabledCount = plugins.filter(item => item.enabled).length;
  const shadowStyle =
    mode === 'dark' ? { shadowOpacity: 0.42 } : { shadowOpacity: 0.1 };

  const renderEntry = (
    label: string,
    hint: string,
    icon: IconName,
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
          backgroundColor: pressed ? withAlpha(cardTint.ink, 0.1) : 'transparent',
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <View
        style={[
          styles.entryIcon,
          { backgroundColor: cardTint.inkSoft },
        ]}
      >
        <Icon name={icon} size={18} color={cardTint.ink} />
      </View>
      <Text style={[styles.entryLabel, { color: colors.text }]}>{label}</Text>
      {hint ? (
        <Text style={[styles.entryHint, { color: colors.textMuted }]}>
          {hint}
        </Text>
      ) : null}
      <Icon name="chevronRight" size={13} color={colors.textMuted} />
    </Pressable>
  );

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <AmbientBackdrop />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + space[16] },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Text style={[styles.heading, { color: colors.text }]}>我的</Text>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="查看听歌回顾"
          onPress={() => navigation.push({ name: 'recap' })}
          style={({ pressed }) => [
            styles.statsCard,
            {
              backgroundColor: cardTint.wash,
              borderColor: colors.border,
              shadowColor: colors.shadow,
              ...shadowStyle,
              transform: [{ scale: pressed ? 0.985 : 1 }],
            },
          ]}
        >
          <CardDecor borderRadius={radius[28]} blobSize={200} />
          <View style={styles.statsHead}>
            <View style={styles.statsHeadLabel}>
              <Icon name="chart" size={14} color={cardTint.ink} />
              <Text style={[styles.statsHeadText, { color: cardTint.ink }]}>
                听歌回顾
              </Text>
            </View>
            <Icon name="chevronRight" size={14} color={colors.textMuted} />
          </View>
          <View style={styles.statsRow}>
            <View style={styles.statItem}>
              <Text style={[styles.statValue, { color: colors.text }]}>
                {recap.totalPlays}
              </Text>
              <Text style={[styles.statLabel, { color: colors.textMuted }]}>
                播放次数
              </Text>
            </View>
            <View
              style={[styles.statDivider, { backgroundColor: colors.border }]}
            />
            <View style={styles.statItem}>
              <Text style={[styles.statValue, { color: colors.text }]}>
                {recap.totalMinutes}
              </Text>
              <Text style={[styles.statLabel, { color: colors.textMuted }]}>
                听歌分钟
              </Text>
            </View>
            <View
              style={[styles.statDivider, { backgroundColor: colors.border }]}
            />
            <View style={styles.statItem}>
              <Text style={[styles.statValue, { color: cardTint.ink }]}>
                {favorites.length}
              </Text>
              <Text style={[styles.statLabel, { color: colors.textMuted }]}>
                收藏
              </Text>
            </View>
          </View>
        </Pressable>

        <View
          style={[
            styles.card,
            {
              backgroundColor: cardTint.wash,
              borderColor: colors.border,
              shadowColor: colors.shadow,
              ...shadowStyle,
            },
          ]}
        >
          <CardDecor borderRadius={radius[24]} blobSize={160} wash={0.7} />
          {renderEntry(
            '我的收藏',
            `${favorites.length} 首`,
            'heart',
            () =>
              navigation.push({
                name: 'collection',
                kind: 'favorites',
              }),
            true,
          )}
          {renderEntry('最近播放', `${recentTracks.length} 首`, 'clock', () =>
            navigation.push({ name: 'collection', kind: 'recent' }),
          )}
          {renderEntry(
            '音源插件',
            `${enabledCount}/${plugins.length} 启用`,
            'sparkle',
            () => navigation.push({ name: 'plugins' }),
          )}
          {renderEntry('设置', '', 'settings', () =>
            navigation.push({ name: 'settings' }),
          )}
          {renderEntry('运行日志', '', 'info', () => {
            void (async () => {
              const log = await readCrashLog();
              setCrashLog(log);
              setCrashVisible(true);
            })();
          })}
        </View>

        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            歌单
          </Text>
          <View style={styles.sectionActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="从分享链接导入歌单"
              hitSlop={8}
              onPress={() => {
                haptic('light');
                navigation.push({ name: 'linkImport' });
              }}
              style={({ pressed }) => [
                styles.createPill,
                {
                  backgroundColor: cardTint.inkSoft,
                  opacity: pressed ? 0.75 : 1,
                },
              ]}
            >
              <Icon name="link" size={13} color={cardTint.ink} />
              <Text style={[styles.createText, { color: cardTint.ink }]}>
                导入
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="新建歌单"
              hitSlop={8}
              onPress={() => setCreateVisible(true)}
              style={({ pressed }) => [
                styles.createPill,
                {
                  backgroundColor: cardTint.inkSoft,
                  opacity: pressed ? 0.75 : 1,
                },
              ]}
            >
              <Icon name="plus" size={13} color={cardTint.ink} />
              <Text style={[styles.createText, { color: cardTint.ink }]}>
                新建
              </Text>
            </Pressable>
          </View>
        </View>

        {playlists.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              {
                backgroundColor: cardTint.wash,
                borderColor: colors.border,
              },
            ]}
          >
            <CardDecor borderRadius={radius[22]} blobSize={140} wash={0.6} />
            <Text style={[styles.emptyText, { color: colors.textMuted }]}>
              还没有歌单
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
                  backgroundColor: cardTint.wash,
                  borderColor: colors.border,
                  shadowColor: colors.shadow,
                  ...shadowStyle,
                  transform: [{ scale: pressed ? 0.985 : 1 }],
                },
              ]}
            >
              <CardDecor borderRadius={radius[22]} blobSize={120} wash={0.5} secondary={false} />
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
                <Text style={[styles.playlistLetter, { color: cardTint.ink }]}>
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
              <View
                style={[
                  styles.playlistArrow,
                  { backgroundColor: colors.surfaceAlt },
                ]}
              >
                <Icon name="chevronRight" size={13} color={colors.textMuted} />
              </View>
            </Pressable>
          ))
        )}
      </ScrollView>

      <CrashLogModal
        visible={crashVisible}
        log={crashLog}
        onClose={() => setCrashVisible(false)}
        onClear={() => {
          void clearCrashLog();
          setCrashLog('');
        }}
      />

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
    // Android 16 大屏（平板 / 折叠屏展开）下限制内容宽度并居中，避免卡片横向拉满变形
    width: '100%',
    maxWidth: contentMaxWidth,
    alignSelf: 'center',
  },
  heading: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: 1,
  },
  statsCard: {
    marginTop: space[20],
    paddingVertical: space[16],
    paddingHorizontal: space[18],
    borderRadius: radius[28],
    borderWidth: StyleSheet.hairlineWidth,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 9 },
    elevation: 8,
  },
  statsHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: space[12],
    paddingHorizontal: space[2],
  },
  statsHeadLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[6],
  },
  statsHeadText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statsDecor: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: radius[28],
    overflow: 'hidden',
  },
  statsBlob: {
    position: 'absolute',
    width: 180,
    height: 180,
    borderRadius: 90,
    top: -110,
    right: -50,
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
  },
  statValue: {
    fontSize: 26,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    letterSpacing: 0.5,
  },
  statLabel: {
    marginTop: space[5],
    fontSize: 12,
  },
  statDivider: {
    width: StyleSheet.hairlineWidth,
    height: 30,
  },
  card: {
    marginTop: space[16],
    paddingHorizontal: space[12],
    borderRadius: radius[24],
    borderWidth: StyleSheet.hairlineWidth,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: space[12],
    paddingHorizontal: space[4],
    borderRadius: radius[16],
    minHeight: 60,
  },
  entryIcon: {
    width: 36,
    height: 36,
    borderRadius: radius[12],
    alignItems: 'center',
    justifyContent: 'center',
  },
  entryLabel: {
    flex: 1,
    marginLeft: space[12],
    fontSize: 15,
    fontWeight: '600',
  },
  entryHint: {
    fontSize: 12,
    marginRight: space[6],
  },
  sectionActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[8],
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: space[26],
    marginBottom: space[12],
    paddingHorizontal: space[4],
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  createPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[4],
    paddingHorizontal: space[12],
    paddingVertical: space[6],
    borderRadius: radius.full,
  },
  createText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyCard: {
    padding: space[18],
    borderRadius: radius[22],
    borderWidth: StyleSheet.hairlineWidth,
  },
  emptyText: {
    fontSize: 13,
    lineHeight: 20,
  },
  playlistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: space[10],
    borderRadius: radius[22],
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: space[10],
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 7 },
    elevation: 5,
  },
  playlistCover: {
    width: 50,
    height: 50,
    borderRadius: radius[16],
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  playlistBlob: {
    position: 'absolute',
    width: 56,
    height: 56,
    borderRadius: 28,
    top: -22,
    right: -18,
  },
  playlistLetter: {
    fontSize: 20,
    fontWeight: '800',
  },
  playlistInfo: {
    flex: 1,
    marginLeft: space[12],
  },
  playlistName: {
    fontSize: 15,
    fontWeight: '600',
  },
  playlistCount: {
    marginTop: 3,
    fontSize: 12,
  },
  playlistArrow: {
    width: 28,
    height: 28,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: space[8],
  },
});
