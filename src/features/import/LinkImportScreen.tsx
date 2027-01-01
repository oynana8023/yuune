import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { extractUrl, resolveShareLink } from '../../core/import/linkImport';
import { useLibrary } from '../../core/library/LibraryProvider';
import { usePlayer } from '../../core/player/PlayerProvider';
import type { Track } from '../../core/types';
import { BackButton } from '../../design/components/BackButton';
import { Icon } from '../../design/components/Icon';
import { PrimaryButton } from '../../design/components/PrimaryButton';
import { ErrorState, LoadingState } from '../../design/components/StateView';
import { haptic } from '../../design/haptics';
import { useTheme } from '../../design/theme';
import { radius, space } from '../../design/tokens';
import { useNavigation } from '../navigation/NavigationProvider';
import { getClipboardText } from '../../native/bridge';

/**
 * 链接导入页：解析第三方分享链接后直接创建本地歌单，整批保存为待匹配曲目。
 * 音源匹配推迟到播放时按需进行，避免大歌单在导入阶段逐首搜索。
 */
export function LinkImportScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { createPlaylistWithTracks } = useLibrary();
  const { showNotice } = usePlayer();

  const [text, setText] = useState('');
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  // 进入页面时若剪贴板里正好是分享链接，直接填入，省一次长按粘贴
  useEffect(() => {
    let cancelled = false;
    getClipboardText().then(raw => {
      if (cancelled) {
        return;
      }
      const url = extractUrl(raw);
      if (url && url.length > 12) {
        setText(url);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const startImport = useCallback(async () => {
    const trimmed = text.trim();
    if (!trimmed || parsing) {
      return;
    }
    haptic('light');
    const requestId = ++requestIdRef.current;
    setParsing(true);
    setError(null);
    try {
      const resolved = await resolveShareLink(trimmed);
      if (requestIdRef.current !== requestId) {
        return;
      }
      if (resolved.kind === 'unsupported') {
        setError(resolved.reason);
        return;
      }
      if (resolved.songs.length === 0) {
        setError('链接里没有可识别的歌曲');
        return;
      }
      const baseName = resolved.name || '导入的歌单';
      // 每次导入用独立前缀：同一链接导入两次时曲目 id 不能撞，否则回填 / 移除会串歌单
      const batch = Date.now().toString(36);
      const tracks: Track[] = resolved.songs.map((song, index) => ({
        id: `pending:${batch}:${index}`,
        source: 'pending',
        title: song.title,
        artist: song.artist,
        album: '',
        // Track.duration 全应用统一为毫秒（与插件音源、本地曲库一致）
        duration: Number.isFinite(song.durationMs)
          ? Math.max(0, Math.round(song.durationMs))
          : 0,
        uri: '',
        artworkUri: song.cover,
        // 导入平台自带的封面永不参与匹配覆盖，作为音源无封面时的兜底
        originCoverUri: song.cover,
        // 记住导入来源（平台 + 曲 id + 原曲页）
        originPlatform: song.platform,
        originId: song.originId,
        originalUri: song.originalUri,
      }));
      const playlist = createPlaylistWithTracks(
        baseName,
        tracks,
        resolved.kind === 'playlist' ? resolved.cover : undefined,
      );
      if (!playlist) {
        setError('创建歌单失败');
        return;
      }
      showNotice(`已导入 ${tracks.length} 首到「${baseName}」`);
      navigation.pop();
      navigation.push({ name: 'playlist', playlistId: playlist.id });
    } catch {
      if (requestIdRef.current === requestId) {
        setError('解析失败，请检查链接与网络后重试');
      }
    } finally {
      if (requestIdRef.current === requestId) {
        setParsing(false);
      }
    }
  }, [text, parsing, createPlaylistWithTracks, showNotice, navigation]);

  return (
    <View style={styles.flex}>
      <View
        style={[
          styles.root,
          {
            paddingTop: insets.top + space[16],
            paddingLeft: insets.left + space[20],
            paddingRight: insets.right + space[20],
            paddingBottom: insets.bottom,
          },
        ]}
      >
        <View style={styles.headingRow}>
          <BackButton onPress={navigation.pop} />
          <Text style={[styles.heading, { color: colors.text }]}>链接导入</Text>
        </View>

        <View style={styles.body}>
          <View
            style={[
              styles.inputBox,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Icon name="search" size={18} color={colors.textMuted} />
            <TextInput
              value={text}
              onChangeText={value => {
                setText(value);
                if (error) {
                  setError(null);
                }
              }}
              multiline
              accessibilityLabel="分享链接输入框"
              placeholder="https://t1.kugou.com/…"
              placeholderTextColor={colors.textMuted}
              autoCorrect={false}
              autoCapitalize="none"
              style={[styles.input, { color: colors.text }]}
            />
          </View>
          {parsing ? (
            <LoadingState
              label="正在读取链接里的歌曲…"
              style={styles.stateBox}
            />
          ) : error ? (
            <ErrorState
              title="链接解析失败"
              description={error}
              onAction={() => setError(null)}
              style={styles.stateBox}
            />
          ) : (
            <PrimaryButton
              label="导入歌单"
              onPress={startImport}
              disabled={!text.trim()}
              icon="check"
            />
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  root: { flex: 1 },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: space[12] },
  heading: { fontSize: 22, fontWeight: '800' },
  body: { marginTop: space[24], gap: space[20] },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[12],
    borderRadius: radius[20],
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space[16],
    paddingVertical: space[12],
  },
  input: { flex: 1, fontSize: 14, minHeight: 40, textAlignVertical: 'top' },
  stateBox: { paddingVertical: space[32] },
});
