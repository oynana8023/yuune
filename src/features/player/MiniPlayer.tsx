import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type DimensionValue,
} from 'react-native';
import { usePlayer, usePlayerProgress } from '../../core/player/PlayerProvider';
import { Cover } from '../../design/components/Cover';
import { EqualizerBars } from '../../design/components/EqualizerBars';
import { TransportIcon } from '../../design/components/TransportIcon';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { useNavigation } from '../navigation/NavigationProvider';

export function MiniPlayer() {
  const { currentTrack, status, togglePlay, next } = usePlayer();
  const { position, duration } = usePlayerProgress();
  const { colors, mode } = useTheme();
  const navigation = useNavigation();

  const progress = useMemo(() => {
    if (!currentTrack || duration <= 0) {
      return 0;
    }
    return Math.min(1, Math.max(0, position / duration));
  }, [currentTrack, duration, position]);

  if (!currentTrack) {
    return null;
  }

  const playing = status === 'playing' || status === 'buffering';
  // 解析音源（尤其是导入歌单首次匹配）需要一点时间，按钮转圈给出明确反馈
  const loading = status === 'loading';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`正在播放 ${currentTrack.title}`}
      onPress={() => navigation.push({ name: 'player' })}
      style={({ pressed }) => [
        styles.shell,
        {
          shadowColor: colors.shadow,
          shadowOpacity: mode === 'dark' ? 0.5 : 0.14,
          transform: [{ scale: pressed ? 0.985 : 1 }],
        },
      ]}
    >
      <View
        style={[
          styles.root,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.content}>
          <Cover
            uri={currentTrack.artworkUri}
            title={currentTrack.title}
            size={44}
            borderRadius={radius[16]}
          />
          <View style={styles.info}>
            <View style={styles.titleRow}>
              <Text
                numberOfLines={1}
                style={[styles.title, { color: colors.text }]}
              >
                {currentTrack.title}
              </Text>
              {playing ? (
                <EqualizerBars playing size={12} barCount={3} />
              ) : null}
            </View>
            <Text
              numberOfLines={1}
              style={[styles.artist, { color: colors.textMuted }]}
            >
              {currentTrack.artist}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={loading ? '正在加载' : playing ? '暂停' : '播放'}
            hitSlop={8}
            onPress={() => {
              void togglePlay();
            }}
            style={({ pressed }) => [
              styles.playButton,
              {
                backgroundColor: colors.accentSoft,
                transform: [{ scale: pressed ? 0.9 : 1 }],
              },
            ]}
          >
            {loading ? (
              <ActivityIndicator size="small" color={colors.accent} />
            ) : (
              <TransportIcon
                name={playing ? 'pause' : 'play'}
                size={18}
                color={colors.accent}
              />
            )}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="下一首"
            hitSlop={8}
            onPress={() => {
              void next();
            }}
            style={({ pressed }) => [
              styles.button,
              { transform: [{ scale: pressed ? 0.88 : 1 }] },
            ]}
          >
            <TransportIcon name="next" size={19} color={colors.text} />
          </Pressable>
        </View>
        <View
          style={[styles.progressTrack, { backgroundColor: colors.border }]}
        >
          <View
            style={[
              styles.progressFill,
              {
                backgroundColor: colors.accent,
                width: `${progress * 100}%` as DimensionValue,
              },
            ]}
          />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  shell: {
    marginHorizontal: space[16],
    marginBottom: space[4],
    borderRadius: radius[24],
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  root: {
    borderRadius: radius[24],
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space[12],
    paddingVertical: space[8],
  },
  info: {
    flex: 1,
    marginHorizontal: space[12],
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[8],
  },
  title: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  artist: {
    marginTop: 2,
    fontSize: 12,
  },
  playButton: {
    width: 38,
    height: 38,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  button: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    height: 2,
    width: '100%',
  },
  progressFill: {
    height: 2,
    borderRadius: radius.full,
  },
});
