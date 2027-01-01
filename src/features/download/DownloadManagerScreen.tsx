import React, { useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDownloads, type DownloadRecord } from '../../core/download/DownloadProvider';
import { usePlayer } from '../../core/player/PlayerProvider';
import type { Track } from '../../core/types';
import { withAlpha } from '../../design/color';
import { ActionSheet } from '../../design/components/ActionSheet';
import { AmbientBackdrop } from '../../design/components/AmbientBackdrop';
import { EmptyState } from '../../design/components/EmptyState';
import { Icon } from '../../design/components/Icon';
import { PageHeader } from '../../design/components/PageHeader';
import { PrimaryButton } from '../../design/components/PrimaryButton';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { useNavigation } from '../navigation/NavigationProvider';

const QUALITY_LABELS: Record<string, string> = {
  standard: '标准',
  high: '高品',
  lossless: '无损',
};

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '未知大小';
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function DownloadManagerScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { downloads, removeDownload, openFolder, clearDownloads } =
    useDownloads();
  const { playTrack, showNotice } = usePlayer();
  const [clearVisible, setClearVisible] = useState(false);
  const [opening, setOpening] = useState(false);

  const totalSize = downloads.reduce((sum, item) => sum + (item.size || 0), 0);

  const handleOpenFolder = async () => {
    if (opening) {
      return;
    }
    setOpening(true);
    try {
      const opened = await openFolder();
      if (!opened) {
        showNotice('未能打开系统文件管理，可到手机「文件 → 音乐 → Yuune」查看');
      }
    } finally {
      setOpening(false);
    }
  };

  const handlePlay = (record: DownloadRecord) => {
    const localTrack: Track = {
      id: `download:${record.id}`,
      source: 'local',
      title: record.title,
      artist: record.artist || '未知歌手',
      album: record.album || '已下载',
      duration: 0,
      uri: record.uri,
      fileName: record.fileName,
      dateAdded: record.createdAt,
    };
    void playTrack(localTrack, downloads.map(item => ({
      id: `download:${item.id}`,
      source: 'local',
      title: item.title,
      artist: item.artist || '未知歌手',
      album: item.album || '已下载',
      duration: 0,
      uri: item.uri,
      fileName: item.fileName,
      dateAdded: item.createdAt,
    })));
  };

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: colors.background, paddingTop: insets.top },
      ]}
    >
      <AmbientBackdrop intensity={0.5} />
      <PageHeader
        title="下载管理"
        subtitle={`${downloads.length} 首 · ${formatSize(totalSize)}`}
        onBack={navigation.pop}
      />

      {downloads.length === 0 ? (
        <View style={styles.emptyWrap}>
          <EmptyState
            icon="file"
            title="还没有下载歌曲"
            description="在曲目菜单或播放页点「下载音频」，即可把已匹配的音频保存到手机 Music/Yuune 目录"
            actionLabel="打开下载文件夹"
            onAction={() => void handleOpenFolder()}
          />
        </View>
      ) : (
        <FlatList
          data={downloads}
          keyExtractor={item => item.id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          ListHeaderComponent={
            <View style={styles.toolbar}>
              <PrimaryButton
                label={opening ? '正在打开…' : '打开手机文件夹'}
                compact
                disabled={opening}
                onPress={() => void handleOpenFolder()}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="清空全部下载"
                onPress={() => setClearVisible(true)}
                style={({ pressed }) => [
                  styles.clearButton,
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <Icon name="trash" size={16} color={colors.danger} />
                <Text style={[styles.clearText, { color: colors.danger }]}>
                  清空
                </Text>
              </Pressable>
            </View>
          }
          renderItem={({ item }) => (
            <View
              style={[
                styles.row,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`播放 ${item.title}`}
                onPress={() => handlePlay(item)}
                style={styles.rowMain}
              >
                <View
                  style={[
                    styles.iconBox,
                    { backgroundColor: withAlpha(colors.accent, 0.14) },
                  ]}
                >
                  <Icon name="music" size={18} color={colors.accent} />
                </View>
                <View style={styles.rowInfo}>
                  <Text
                    numberOfLines={1}
                    style={[styles.rowTitle, { color: colors.text }]}
                  >
                    {item.title}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.rowSub, { color: colors.textMuted }]}
                  >
                    {item.artist || '未知歌手'} · {item.format.toUpperCase()} ·{' '}
                    {QUALITY_LABELS[item.quality] ?? '标准'} ·{' '}
                    {formatSize(item.size)}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.rowPath, { color: colors.textMuted }]}
                  >
                    {item.path}
                  </Text>
                </View>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`删除 ${item.title}`}
                hitSlop={8}
                onPress={() => void removeDownload(item.id)}
                style={styles.deleteButton}
              >
                <Icon name="trash" size={16} color={colors.textMuted} />
              </Pressable>
            </View>
          )}
        />
      )}

      <ActionSheet
        visible={clearVisible}
        title="清空全部下载"
        onClose={() => setClearVisible(false)}
        actions={[
          {
            label: '确认清空',
            hint: '将删除手机里已下载的音频文件，不可恢复',
            danger: true,
            onPress: () => {
              setClearVisible(false);
              void clearDownloads();
              showNotice('已清空下载文件');
            },
          },
          { label: '取消', onPress: () => {} },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  emptyWrap: { flex: 1, justifyContent: 'center' },
  content: {
    paddingHorizontal: space[20],
    paddingBottom: space[32],
    gap: space[10],
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: space[4],
  },
  clearButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[6],
    paddingHorizontal: space[8],
    paddingVertical: space[8],
  },
  clearText: { fontSize: 13, fontWeight: '600' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: space[12],
    borderRadius: radius[18],
    borderWidth: StyleSheet.hairlineWidth,
  },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space[10] },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: radius[12],
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowInfo: { flex: 1, gap: space[2] },
  rowTitle: { fontSize: 14, fontWeight: '700' },
  rowSub: { fontSize: 11 },
  rowPath: { fontSize: 10, opacity: 0.8 },
  deleteButton: { padding: space[8] },
});
