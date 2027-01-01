import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { withAlpha } from '../../design/color';
import { useCardTint } from '../../design/backdrop/cardTint';
import { haptic } from '../../design/haptics';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { CardDecor } from '../../design/components/CardDecor';
import { Icon, type IconName } from '../../design/components/Icon';

interface SettingsGroupProps {
  icon: IconName;
  title: string;
  /** 折叠时显示在标题右侧的当前配置摘要，如「樱粉」「飘雪 · 清透」 */
  summary?: string;
  /** 标题右侧红点角标（如发现新版本） */
  badge?: boolean;
  expanded: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

/**
 * 设置分组：标题行可点击折叠，右侧显示当前配置摘要。
 * 展开时才渲染卡片内容，收起时整组只占一行，避免设置页被拉得很长。
 */
export function SettingsGroup({
  icon,
  title,
  summary,
  badge = false,
  expanded,
  onToggle,
  children,
}: SettingsGroupProps) {
  const { colors } = useTheme();
  const cardTint = useCardTint();
  const progress = useRef(new Animated.Value(expanded ? 1 : 0)).current;
  const fade = useRef(new Animated.Value(expanded ? 1 : 0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(progress, {
        toValue: expanded ? 1 : 0,
        duration: 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(fade, {
        toValue: expanded ? 1 : 0,
        duration: expanded ? 220 : 120,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();
  }, [expanded, progress, fade]);

  const rotate = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });

  return (
    <View style={styles.group}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded }}
        onPress={() => {
          haptic('light');
          onToggle();
        }}
        style={({ pressed }) => [
          styles.header,
          { opacity: pressed ? 0.7 : 1 },
        ]}
      >
        <View
          style={[
            styles.icon,
            { backgroundColor: withAlpha(cardTint.ink, 0.16) },
          ]}
        >
          <Icon name={icon} size={15} color={cardTint.ink} />
        </View>
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        {badge ? <View style={styles.badge} /> : null}
        {summary ? (
          <Text
            numberOfLines={1}
            style={[styles.summary, { color: colors.textMuted }]}
          >
            {summary}
          </Text>
        ) : null}
        <Animated.View style={[styles.chevron, { transform: [{ rotate }] }]}>
          <Icon name="chevronDown" size={18} color={colors.textMuted} />
        </Animated.View>
      </Pressable>

      {expanded ? (
        <Animated.View
          style={[
            styles.card,
            {
              backgroundColor: cardTint.wash,
              borderColor: colors.border,
              opacity: fade,
            },
          ]}
        >
          <CardDecor borderRadius={radius[24]} blobSize={180} wash={0.1} />
          {children}
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { marginTop: space[10] },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[8],
    paddingVertical: space[10],
    paddingHorizontal: space[2],
  },
  icon: {
    width: 26,
    height: 26,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 15, fontWeight: '800', letterSpacing: 0.4 },
  badge: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#ef4444',
  },
  summary: {
    flex: 1,
    textAlign: 'right',
    fontSize: 13,
    fontWeight: '500',
    marginRight: space[2],
  },
  // 没有摘要文字时同样把箭头推到最右侧，保证所有分组箭头对齐
  chevron: { marginLeft: 'auto' },
  card: {
    position: 'relative',
    borderRadius: radius[24],
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space[16],
    paddingVertical: space[4],
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.07,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
});
