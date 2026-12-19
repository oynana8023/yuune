import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatDurationLabel } from '../../core/lyrics';
import type { Track } from '../../core/types';
import { radius, space } from '../tokens';
import { useTheme } from '../theme';
import { Cover } from './Cover';

interface TrackRowProps {
  track: Track;
  index?: number;
  active?: boolean;
  showCover?: boolean;
  subtitle?: string;
  trailing?: string;
  onPress: () => void;
  onMore?: () => void;
}

export function TrackRow({
  track,
  index,
  active = false,
  showCover = false,
  subtitle,
  trailing,
  onPress,
  onMore,
}: TrackRowProps) {
  const { colors } = useTheme();
  const sub = subtitle ?? `${track.artist}${track.album ? ` · ${track.album}` : ''}`;
  const right = trailing ?? formatDurationLabel(track.duration);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${track.title} ${track.artist}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.62 : 1 }]}
    >
      {typeof index === 'number' ? (
        <Text
          style={[
            styles.index,
            { color: active ? colors.accent : colors.textMuted },
          ]}
        >
          {index + 1}
        </Text>
      ) : null}
      {showCover ? (
        <Cover
          uri={track.artworkUri}
          title={track.title}
          size={44}
          borderRadius={radius[8]}
        />
      ) : null}
      <View style={styles.textCol}>
        <Text
          numberOfLines={1}
          style={[styles.title, { color: active ? colors.accent : colors.text }]}
        >
          {track.title}
        </Text>
        <Text numberOfLines={1} style={[styles.subtitle, { color: colors.textMuted }]}>
          {sub}
        </Text>
      </View>
      {right ? (
        <Text style={[styles.duration, { color: colors.textMuted }]}>
          {right}
        </Text>
      ) : null}
      {onMore ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="更多操作"
          hitSlop={8}
          onPress={onMore}
          style={styles.more}
        >
          <Text style={[styles.moreText, { color: colors.textMuted }]}>⋯</Text>
        </Pressable>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: space[8],
    minHeight: 52,
  },
  index: {
    width: 26,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  textCol: {
    flex: 1,
    marginLeft: space[4],
    marginRight: space[8],
  },
  title: {
    fontSize: 15,
    fontWeight: '500',
  },
  subtitle: {
    marginTop: 2,
    fontSize: 12,
  },
  duration: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  more: {
    width: 36,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: space[4],
  },
  moreText: {
    fontSize: 20,
    lineHeight: 22,
  },
});
