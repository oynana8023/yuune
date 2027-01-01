import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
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

function TrackRowImpl({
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
  const pending = track.source === 'pending';
  const sub =
    subtitle ?? `${track.artist}${track.album ? ` · ${track.album}` : ''}`;
  const right = trailing ?? formatDurationLabel(track.duration);
  const hasIndex = typeof index === 'number';
  // 未匹配曲目不可播放：整行灰显，不再提示「点击用 XX 播放原曲」，
  // 只保留「未匹配 / 无音源」标记，用户可通过右侧「⋯」重新匹配或移除
  const tag =
    badge ??
    (pending
      ? track.matchFailedAt
        ? '无音源'
        : '未匹配'
      : undefined);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${track.title} ${track.artist}${pending ? ' 未匹配' : ''}`}
      accessibilityState={{ disabled: pending }}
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
          opacity: pending ? (pressed ? 0.45 : 0.52) : pressed ? 0.72 : 1,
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
          fallbackUri={track.originCoverUri}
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
                color: active
                  ? colors.accent
                  : pending
                    ? colors.textMuted
                    : colors.text,
                fontWeight: active ? '700' : '600',
              },
            ]}
          >
            {track.title}
          </Text>
          {tag ? (
            <View
              style={[
                styles.badge,
                {
                  backgroundColor: pending
                    ? colors.surfaceAlt
                    : colors.accentSoft,
                },
              ]}
            >
              <Text
                style={[
                  styles.badgeText,
                  { color: pending ? colors.textMuted : colors.accent },
                ]}
              >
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

/** 曲目行：长歌单滚动时只重渲染真正变化的单元格 */
export const TrackRow = React.memo(TrackRowImpl);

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
    fontSize: 13,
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
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  subtitle: {
    marginTop: 3,
    fontSize: 13,
  },
  duration: {
    fontSize: 13,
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
