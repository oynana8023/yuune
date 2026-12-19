import React, { useMemo } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type DimensionValue,
} from 'react-native';
import { usePlayer } from '../../core/player/PlayerProvider';
import { Cover } from '../../design/components/Cover';
import { TransportIcon } from '../../design/components/TransportIcon';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { useNavigation } from '../navigation/NavigationProvider';

export function MiniPlayer() {
  const { currentTrack, status, position, duration, togglePlay, next } =
    usePlayer();
  const { colors } = useTheme();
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

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`正在播放 ${currentTrack.title}`}
      onPress={() => navigation.push({ name: 'player' })}
      style={[
        styles.root,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={[styles.progressTrack, { backgroundColor: colors.border }]}>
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
      <View style={styles.content}>
        <Cover
          uri={currentTrack.artworkUri}
          title={currentTrack.title}
          size={42}
          borderRadius={radius[8]}
        />
        <View style={styles.info}>
          <Text
            numberOfLines={1}
            style={[styles.title, { color: colors.text }]}
          >
            {currentTrack.title}
          </Text>
          <Text
            numberOfLines={1}
            style={[styles.artist, { color: colors.textMuted }]}
          >
            {currentTrack.artist}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={playing ? '暂停' : '播放'}
          hitSlop={8}
          onPress={() => {
            void togglePlay();
          }}
          style={styles.button}
        >
          <TransportIcon
            name={playing ? 'pause' : 'play'}
            size={22}
            color={colors.text}
          />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="下一首"
          hitSlop={8}
          onPress={() => {
            void next();
          }}
          style={styles.button}
        >
          <TransportIcon name="next" size={20} color={colors.text} />
        </Pressable>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    marginHorizontal: space[12],
    marginBottom: space[8],
    borderRadius: radius[16],
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  progressTrack: {
    height: 2,
    width: '100%',
  },
  progressFill: {
    height: 2,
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
  title: {
    fontSize: 14,
    fontWeight: '600',
  },
  artist: {
    marginTop: 2,
    fontSize: 12,
  },
  button: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
