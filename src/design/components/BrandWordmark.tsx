import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { withAlpha } from '../color';
import { floatingText } from '../floatingText';
import { space } from '../tokens';
import { useTheme } from '../theme';

export interface GreetingCopy {
  greeting: string;
  mood: string;
}

/**
 * 按时段生成一句克制的问候，配合固定的品牌 slogan 字标。
 * 纯函数，便于按小时边界做确定性测试。
 */
export function greetingForHour(hour: number): GreetingCopy {
  const h = ((Math.trunc(hour) % 24) + 24) % 24;
  if (h >= 5 && h < 11) {
    return { greeting: '早上好', mood: '把清晨交给歌' };
  }
  if (h >= 11 && h < 14) {
    return { greeting: '中午好', mood: '慢慢听一会儿' };
  }
  if (h >= 14 && h < 18) {
    return { greeting: '下午好', mood: '让旋律透气' };
  }
  if (h >= 18 && h < 23) {
    return { greeting: '晚上好', mood: '今晚听喜欢的' };
  }
  return { greeting: '夜深了', mood: '安静听自己' };
}

/**
 * 发现页品牌字标：把 slogan「你喜欢音乐，我喜欢你～」排成错落的视觉标识，
 * 取代过去与 Logo 并排的两个大号应用名。
 *
 * 结构只有三层：时段问候（小字）→ slogan 主字标（大小字重对比 + 波浪线）→ 心形音符，
 * 高对比字重与细装饰线制造「标志感」，不做花哨堆砌，保持大面积留白。
 */
export function BrandWordmark() {
  const { colors, mode } = useTheme();
  const textGlow = floatingText(mode);
  const [copy, setCopy] = useState<GreetingCopy>(() =>
    greetingForHour(new Date().getHours()),
  );

  // 只在小时边界跨档时更新，不做每分钟 setState，避免无谓重渲染
  useEffect(() => {
    const timer = setInterval(() => {
      const next = greetingForHour(new Date().getHours());
      setCopy(prev =>
        prev.greeting === next.greeting && prev.mood === next.mood
          ? prev
          : next,
      );
    }, 60_000);
    return () => clearInterval(timer);
  }, []);

  const accentLine = useMemo(
    () => ({ backgroundColor: withAlpha(colors.accent, 0.55) }),
    [colors.accent],
  );

  return (
    <View
      style={styles.root}
      accessibilityLabel={`予音 · ${copy.greeting}。你喜欢音乐，我喜欢你`}
    >
      <View style={styles.greetingRow}>
        <Text style={[styles.greeting, textGlow, { color: colors.text }]}>
          {copy.greeting}
        </Text>
        <View style={[styles.dot, accentLine]} />
        <Text
          numberOfLines={1}
          style={[styles.mood, textGlow, { color: colors.textMuted }]}
        >
          {copy.mood}
        </Text>
      </View>

      <View style={styles.sloganRow}>
        <Text style={[styles.sloganLead, textGlow, { color: colors.textMuted }]}>
          你喜欢
        </Text>
        <View style={styles.accentWord}>
          <Text style={[styles.sloganAccent, textGlow, { color: colors.accent }]}>
            音乐
          </Text>
          <Svg width={38} height={5} style={styles.wave}>
            <Path
              d="M1 3 Q 6 0.5 10 3 T 19 3 T 28 3 T 37 3"
              fill="none"
              stroke={colors.accent}
              strokeWidth={1.25}
              strokeLinecap="round"
            />
          </Svg>
        </View>
      </View>

      <View style={styles.sloganRow}>
        <Text style={[styles.sloganLead, textGlow, { color: colors.textMuted }]}>
          我喜欢
        </Text>
        <Text style={[styles.sloganAccent, textGlow, { color: colors.text }]}>
          你
        </Text>
        <Text style={[styles.tilde, textGlow, { color: colors.accent }]}>～</Text>
        <Svg width={14} height={14} style={styles.heart}>
          <Path
            d="M7 12 C2.6 8.8 1.8 6 3.4 4.4 C4.6 3.2 6.3 3.6 7 5 C7.7 3.6 9.4 3.2 10.6 4.4 C12.2 6 11.4 8.8 7 12 Z"
            fill="none"
            stroke={colors.accent}
            strokeWidth={1.2}
            strokeLinejoin="round"
          />
        </Svg>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    gap: 2,
  },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[6],
    marginBottom: 1,
  },
  greeting: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  dot: {
    width: 3,
    height: 3,
    borderRadius: 2,
  },
  mood: {
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 0.4,
  },
  sloganRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[4],
  },
  sloganLead: {
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 1.4,
  },
  accentWord: {
    alignItems: 'flex-start',
  },
  sloganAccent: {
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: 1.6,
    lineHeight: 23,
  },
  wave: {
    marginTop: -2,
  },
  tilde: {
    fontSize: 14,
    fontWeight: '700',
    marginLeft: -space[2],
  },
  heart: {
    marginLeft: space[2],
  },
});
