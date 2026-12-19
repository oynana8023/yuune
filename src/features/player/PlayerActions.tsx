import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon, type IconName } from '../../design/components/Icon';
import { useTheme } from '../../design/theme';

export interface PlayerActionItem {
  key: string;
  icon: IconName;
  label: string;
  active?: boolean;
  onPress: () => void;
}

interface PlayerActionsProps {
  items: PlayerActionItem[];
  compact?: boolean;
}

/** 播放页底部的小动作栏：歌词 / 队列 / 定时 / 换源。 */
export function PlayerActions({ items, compact = false }: PlayerActionsProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.row, compact ? styles.rowCompact : null]}>
      {items.map(item => {
        const tint = item.active ? colors.accent : colors.textMuted;
        return (
          <Pressable
            key={item.key}
            accessibilityRole="button"
            accessibilityLabel={item.label}
            onPress={item.onPress}
            style={({ pressed }) => [
              styles.item,
              compact ? styles.itemCompact : null,
              { backgroundColor: pressed ? colors.accentSoft : 'transparent' },
            ]}
          >
            <Icon name={item.icon} size={compact ? 19 : 22} color={tint} />
            <Text
              numberOfLines={1}
              style={[
                styles.label,
                compact ? styles.labelCompact : null,
                { color: tint },
              ]}
            >
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
  },
  rowCompact: {
    marginTop: 8,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 18,
    gap: 5,
    minHeight: 48,
  },
  itemCompact: {
    paddingVertical: 6,
    minHeight: 42,
  },
  label: {
    fontSize: 11,
    fontWeight: '500',
  },
  labelCompact: {
    fontSize: 10,
  },
});
