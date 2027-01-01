import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { buildOriginLaunch } from '../../core/import/originPlayback';
import { formatDurationLabel } from '../../core/lyrics';
import type { Track } from '../../core/types';
import { radius, space } from '../tokens';
import { useTheme } from '../theme';
import { Cover } from './Cover';
import { EqualizerBars } from './EqualizerBars';
import { Icon } from './Icon';

interface TrackRowProps {
  track: Track;
  index?: number;
  active?: boolean;
  playing?: boolean;
  showCover?: boolean;
  subtitle?: string;
  trailing?: string;
  /** 标题后的小徽标（如「合集」） */
  badge?: string;
  onPress: () => void;
  onMore?: () => void;
}

export function TrackRow({
  track,
  index,
  active = false,
  playing = false,
  showCover = true,
  subtitle,
  trailing,
  badge,
  onPress,
  onMore,
}: TrackRowProps) {
  const { colors } = useTheme();
  const origin = buildOriginLaunch(track);
  const sub =
    subtitle ??
    (track.source === 'pending' && track.matchFailedAt && origin
      ? `点击用${origin.label}播放原曲`
      : `${track.artist}${track.album ? ` · ${track.album}` : ''}`);
  const right = trailing ?? formatDurationLabel(track.duration);
  const hasIndex = typeof index === 'number';
  // 导入歌单里还没匹配过音源的曲目：播放时才自动匹配，这里先标出来避免误以为没导入成功
  const tag =
    badge ??
    (track.source === 'pending'
      ? track.matchFailedAt
        ? '未找到音源'
        : '待匹配'
      : undefined);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${track.title} ${track.artist}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        active
          ? {
              backgroundColor: colors.accentSoft,
              borderRadius: radius[20],
              marginHorizontal: -8,
              paddingHorizontal: 8,
            }
          : null,
        {
          opacity: pressed ? 0.72 : 1,
          transform: [{ scale: pressed ? 0.99 : 1 }],
        },
      ]}
    >
      {hasIndex ? (
        <View style={styles.indexWrap}>
          {active ? (
            <EqualizerBars playing={playing} size={12} barCount={3} />
          ) : (
            <Text style={[styles.index, { color: colors.textMuted }]}>
              {index + 1}
            </Text>
          )}
        </View>
      ) : null}
      {showCover ? (
        <Cover
          uri={track.artworkUri}
          title={track.title}
          size={48}
          borderRadius={radius[16]}
        />
      ) : null}
      <View
        style={[styles.textCol, showCover || hasIndex ? null : styles.noLead]}
      >
        <View style={styles.titleRow}>
          <Text
            numberOfLines={1}
            style={[
              styles.title,
              {
                color: active ? colors.accent : colors.text,
                fontWeight: active ? '700' : '600',
              },
            ]}
          >
            {track.title}
          </Text>
          {tag ? (
            <View style={[styles.badge, { backgroundColor: colors.accentSoft }]}>
              <Text style={[styles.badgeText, { color: colors.accent }]}>
                {tag}
              </Text>
            </View>
          ) : null}
        </View>
        <Text
          numberOfLines={1}
          style={[styles.subtitle, { color: colors.textMuted }]}
        >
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
          style={({ pressed }) => [
            styles.more,
            {
              backgroundColor: pressed ? colors.surfaceAlt : 'transparent',
              transform: [{ scale: pressed ? 0.9 : 1 }],
            },
          ]}
        >
          <Icon name="more" size={18} color={colors.textMuted} />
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
    minHeight: 64,
  },
  indexWrap: {
    width: 26,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  index: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  textCol: {
    flex: 1,
    marginLeft: space[12],
    marginRight: space[8],
  },
  noLead: {
    marginLeft: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    flexShrink: 1,
    fontSize: 15,
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  subtitle: {
    marginTop: 3,
    fontSize: 12,
  },
  duration: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  more: {
    width: 34,
    height: 34,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: space[4],
  },
});
