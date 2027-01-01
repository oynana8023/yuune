import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useDownloads } from '../../core/download/DownloadProvider';
import {
  buildDownloadFileName,
  normalizeDownloadMetadata,
} from '../../core/download/naming';
import {
  getQualityOptions,
  normalizeAudioFormat,
  type AudioQuality,
} from '../../core/download/quality';
import { usePlayer } from '../../core/player/PlayerProvider';
import type { Track } from '../../core/types';
import { withAlpha } from '../../design/color';
import { BottomSheet } from '../../design/components/BottomSheet';
import { Icon } from '../../design/components/Icon';
import { PrimaryButton } from '../../design/components/PrimaryButton';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';

interface DownloadSheetProps {
  visible: boolean;
  track: Track | null;
  onClose: () => void;
}

export function DownloadSheet({
  visible,
  track,
  onClose,
}: DownloadSheetProps) {
  const { colors, mode } = useTheme();
  const { startDownload } = useDownloads();
  const { showNotice } = usePlayer();
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [quality, setQuality] = useState<AudioQuality>('standard');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || !track) {
      return;
    }
    const initial = normalizeDownloadMetadata(track);
    setTitle(initial.title);
    setArtist(initial.artist);
    setQuality(getQualityOptions(track)[0]?.value ?? 'standard');
    setError(null);
    setBusy(false);
  }, [visible, track]);

  if (!track) {
    return null;
  }

  const qualities = getQualityOptions(track);
  const format = normalizeAudioFormat(track.uri, undefined, quality);
  const fileName = buildDownloadFileName(title, artist, format);

  const handleConfirm = async () => {
    if (busy || !title.trim()) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const record = await startDownload(track, {
        title: title.trim(),
        artist: artist.trim(),
        quality,
        format,
      });
      showNotice(`已下载：${record.fileName}`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '下载失败，请重试');
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet visible={visible} title="下载音频" onClose={onClose}>
      <View style={styles.body}>
        <Text style={[styles.hint, { color: colors.textMuted }]}>
          已匹配音源可直接下载到手机 Music/Yuune 目录；歌名与歌手可先修改。
        </Text>

        <Text style={[styles.label, { color: colors.text }]}>歌名</Text>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="输入歌名"
          placeholderTextColor={colors.textMuted}
          style={[
            styles.input,
            {
              backgroundColor: colors.surfaceAlt,
              borderColor: colors.border,
              color: colors.text,
            },
          ]}
        />

        <Text style={[styles.label, { color: colors.text }]}>歌手</Text>
        <TextInput
          value={artist}
          onChangeText={setArtist}
          placeholder="输入歌手（可留空）"
          placeholderTextColor={colors.textMuted}
          style={[
            styles.input,
            {
              backgroundColor: colors.surfaceAlt,
              borderColor: colors.border,
              color: colors.text,
            },
          ]}
        />

        <Text style={[styles.label, { color: colors.text }]}>音质</Text>
        {qualities.length > 1 ? (
          <View style={styles.qualityRow}>
            {qualities.map(option => {
              const active = option.value === quality;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="button"
                  accessibilityLabel={option.label}
                  accessibilityState={{ selected: active }}
                  onPress={() => setQuality(option.value)}
                  style={[
                    styles.qualityChip,
                    {
                      backgroundColor: active
                        ? withAlpha(colors.accent, mode === 'dark' ? 0.28 : 0.16)
                        : colors.surfaceAlt,
                      borderColor: active ? colors.accent : 'transparent',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.qualityText,
                      { color: active ? colors.accent : colors.textMuted },
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <Text style={[styles.hint, { color: colors.textMuted }]}>
            当前音源仅提供标准音质，无需选择
          </Text>
        )}

        <View
          style={[
            styles.fileBox,
            {
              backgroundColor: colors.surfaceAlt,
              borderColor: colors.border,
            },
          ]}
        >
          <Icon name="file" size={16} color={colors.accent} />
          <Text style={[styles.fileName, { color: colors.text }]} numberOfLines={2}>
            {fileName}
          </Text>
        </View>
        <Text style={[styles.hint, { color: colors.textMuted }]}>
          格式按音频实际内容标准化（常见为 MP3），可在设置 → 下载管理查看并打开所在文件夹。
        </Text>

        {error ? (
          <Text style={[styles.errorText, { color: colors.danger }]}>
            {error}
          </Text>
        ) : null}

        <PrimaryButton
          label={busy ? '正在下载…' : '确认下载'}
          disabled={busy || !title.trim()}
          onPress={() => void handleConfirm()}
        />
        {busy ? (
          <ActivityIndicator
            size="small"
            color={colors.accent}
            style={styles.spinner}
          />
        ) : null}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[8], paddingBottom: space[10] },
  hint: { fontSize: 12, lineHeight: 18 },
  label: { fontSize: 13, fontWeight: '700', marginTop: space[6] },
  input: {
    borderRadius: radius[14],
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space[12],
    paddingVertical: space[10],
    fontSize: 14,
    minHeight: 44,
  },
  qualityRow: { flexDirection: 'row', gap: space[8] },
  qualityChip: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: space[10],
    borderRadius: radius[14],
    borderWidth: StyleSheet.hairlineWidth,
  },
  qualityText: { fontSize: 13, fontWeight: '600' },
  fileBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[8],
    padding: space[10],
    borderRadius: radius[14],
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: space[6],
  },
  fileName: { flex: 1, fontSize: 13, fontWeight: '600' },
  errorText: { fontSize: 12, color: '#ef4444' },
  spinner: { marginTop: space[6] },
});
