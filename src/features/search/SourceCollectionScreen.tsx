import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePlayer } from '../../core/player/PlayerProvider';
import { usePlugins } from '../../core/plugins/PluginProvider';
import type { Track } from '../../core/types';
import { AmbientBackdrop } from '../../design/components/AmbientBackdrop';
import { Cover } from '../../design/components/Cover';
import { Icon } from '../../design/components/Icon';
import { PrimaryButton } from '../../design/components/PrimaryButton';
import { TrackRow } from '../../design/components/TrackRow';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { useNavigation, type Route } from '../navigation/NavigationProvider';
import { MiniPlayer } from '../player/MiniPlayer';
import { useTrackMenu } from '../track/TrackMenuProvider';

type CollectionRoute = Extract<Route, { name: 'sourceCollection' }>;

/** 总时长文案：超过 1 小时显示「x 小时 y 分钟」。 */
function formatTotalDuration(ms: number): string {
  const totalMinutes = Math.max(0, Math.round(ms / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) {
    return minutes > 0 ? `${hours} 小时 ${minutes} 分钟` : `${hours} 小时`;
  }
  return `${minutes} 分钟`;
}

/**
 * 音源合集二级页（类似文件夹展开）：
 * 搜索结果里合集只占一行，点进来再按需拉取该合集的全部分P曲目。
 * 点歌以整个合集为播放队列，可继续挑选；底部常驻迷你播放条。
 */
export function SourceCollectionScreen({ route }: { route: CollectionRoute }) {
  const { colors, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { fetchCollection } = usePlugins();
  const { playTrack, currentTrack, status } = usePlayer();
  const { openTrackMenu } = useTrackMenu();
  const parent = route.track;

  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const playing = status === 'playing' || status === 'buffering';

  const load = useCallback(() => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    fetchCollection(parent)
      .then(list => {
        if (requestIdRef.current !== requestId) {
          return;
        }
        setTracks(list);
      })
      .catch(err => {
        if (requestIdRef.current !== requestId) {
          return;
        }
        setTracks(null);
        setError(
          err instanceof Error && err.message
            ? err.message
            : '读取合集曲目失败，请稍后重试',
        );
      })
      .finally(() => {
        if (requestIdRef.current === requestId) {
          setLoading(false);
        }
      });
  }, [fetchCollection, parent]);

  useEffect(() => {
    load();
    return () => {
      requestIdRef.current += 1;
    };
  }, [load]);

  const totalDuration = useMemo(
    () => (tracks ?? []).reduce((sum, item) => sum + (item.duration || 0), 0),
    [tracks],
  );

  const handlePlay = (index: number) => {
    if (!tracks || !tracks[index]) {
      return;
    }
    void playTrack(tracks[index], tracks);
    // 从播放页点歌手进来（播放页 → 搜索 → 合集）：选歌后直接回到正在播放
    if (route.fromPlayer) {
      navigation.pop();
      navigation.pop();
    }
  };

  const metaText = loading
    ? '正在读取曲目…'
    : error
    ? '读取失败'
    : `共 ${tracks?.length ?? 0} 首 · ${formatTotalDuration(totalDuration)}`;

  const headerCard = (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          shadowColor: colors.shadow,
          shadowOpacity: mode === 'dark' ? 0.4 : 0.1,
        },
      ]}
    >
      <View style={styles.cardTop}>
        <Cover
          uri={parent.artworkUri}
          title={parent.title}
          size={76}
          borderRadius={radius[16]}
        />
        <View style={styles.cardInfo}>
          <Text
            numberOfLines={2}
            style={[styles.cardTitle, { color: colors.text }]}
          >
            {parent.title}
          </Text>
          <Text
            numberOfLines={1}
            style={[styles.cardArtist, { color: colors.textMuted }]}
          >
            {parent.artist}
          </Text>
          <Text style={[styles.cardMeta, { color: colors.textMuted }]}>
            {metaText}
          </Text>
        </View>
      </View>
      {tracks && tracks.length > 0 ? (
        <View style={styles.playAll}>
          <PrimaryButton
            label="播放全部"
            compact
            onPress={() => handlePlay(0)}
          />
        </View>
      ) : null}
    </View>
  );

  const emptyNode = loading ? (
    <View style={styles.stateBox}>
      <ActivityIndicator color={colors.accent} />
      <Text style={[styles.stateText, { color: colors.textMuted }]}>
        正在读取合集曲目…
      </Text>
    </View>
  ) : error ? (
    <View style={styles.stateBox}>
      <Text style={[styles.stateText, { color: colors.textMuted }]}>
        {error}
      </Text>
      <PrimaryButton label="重试" variant="soft" compact onPress={load} />
    </View>
  ) : (
    <View style={styles.stateBox}>
      <Text style={[styles.stateText, { color: colors.textMuted }]}>
        这个合集里还没有可播放的歌曲
      </Text>
    </View>
  );

  const bottomPad = currentTrack
    ? 104 + insets.bottom
    : space[32] + insets.bottom;

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <AmbientBackdrop intensity={0.8} />
      <View
        style={[
          styles.safe,
          {
            paddingLeft: insets.left,
            paddingRight: insets.right,
          },
        ]}
      >
        <View
          style={[styles.header, { paddingTop: insets.top + space[12] }]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="返回搜索"
            hitSlop={8}
            onPress={navigation.pop}
            style={({ pressed }) => [
              styles.backButton,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                shadowColor: colors.shadow,
                shadowOpacity: mode === 'dark' ? 0.35 : 0.1,
                transform: [{ scale: pressed ? 0.92 : 1 }],
              },
            ]}
          >
            <Icon name="back" size={19} color={colors.text} />
          </Pressable>
          <Text style={[styles.heading, { color: colors.text }]}>合集</Text>
          <View style={styles.headingSpacer} />
        </View>

        <FlatList
          data={tracks ?? []}
          keyExtractor={(item, index) => `${item.id}-${index}`}
          renderItem={({ item, index }) => {
            const active = currentTrack?.id === item.id;
            return (
              <TrackRow
                track={item}
                index={index}
                showCover={false}
                subtitle={item.artist}
                active={active}
                playing={playing}
                onPress={() => handlePlay(index)}
                onMore={() => openTrackMenu(item)}
              />
            );
          }}
          ListHeaderComponent={headerCard}
          ListEmptyComponent={emptyNode}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.content,
            { paddingBottom: bottomPad },
          ]}
        />
      </View>
      {currentTrack ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.miniWrap,
            {
              paddingBottom: insets.bottom + space[8],
              paddingLeft: space[16] + insets.left,
              paddingRight: space[16] + insets.right,
            },
          ]}
        >
          <MiniPlayer />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  safe: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space[20],
    paddingBottom: space[8],
  },
  backButton: {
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
  heading: {
    flex: 1,
    textAlign: 'center',
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: 1,
  },
  headingSpacer: {
    width: 38,
  },
  content: {
    paddingHorizontal: space[20],
    paddingTop: space[8],
  },
  card: {
    borderRadius: radius[20],
    borderWidth: StyleSheet.hairlineWidth,
    padding: space[14],
    marginBottom: space[12],
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cardInfo: {
    flex: 1,
    minWidth: 0,
    marginLeft: space[14],
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  cardArtist: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: '600',
  },
  cardMeta: {
    marginTop: 4,
    fontSize: 12,
    fontWeight: '600',
  },
  playAll: {
    marginTop: space[12],
    alignItems: 'flex-start',
  },
  stateBox: {
    alignItems: 'center',
    gap: space[12],
    paddingVertical: space[32],
  },
  stateText: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  miniWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
});
