import React from 'react';
import { StyleSheet, View } from 'react-native';
import { withAlpha } from '../../design/color';
import type { LandscapeLayout } from '../../core/settings/SettingsProvider';
import type { PlayerLayout } from '../../core/types';

interface ThumbProps {
  /** 主装饰色（卡片主题色） */
  ink: string;
  /** 卡片底色，用于反白与留白 */
  surface: string;
}

/** 竖屏四个舞台的布局示意：用抽象色块表达封面、歌词、玻璃卡、圆盘的位置关系。 */
export function StageThumb({
  kind,
  ink,
  surface,
}: ThumbProps & { kind: PlayerLayout }) {
  const line = (key: string, width: string, opacity: number, color = ink) => (
    <View
      key={key}
      style={[
        styles.bar,
        { width, backgroundColor: withAlpha(color, opacity) },
      ]}
    />
  );

  if (kind === 'minimal') {
    // 清透：左上小封面 + 左对齐歌词
    return (
      <View style={[styles.vRoot, { backgroundColor: withAlpha(ink, 0.07) }]}>
        <View
          style={[
            styles.coverSmall,
            { backgroundColor: withAlpha(ink, 0.34) },
          ]}
        />
        <View style={styles.lines}>
          {line('a', '84%', 0.5)}
          {line('b', '64%', 0.34)}
          {line('c', '44%', 0.22)}
        </View>
      </View>
    );
  }

  if (kind === 'theater') {
    // 封面：满幅封面压暗 + 底部大歌词
    return (
      <View style={[styles.vRoot, { backgroundColor: withAlpha(ink, 0.78) }]}>
        <View
          style={[
            styles.vFull,
            { backgroundColor: withAlpha(surface, 0.12) },
          ]}
        />
        <View style={styles.linesBottom}>
          {line('a', '88%', 0.92, surface)}
          {line('b', '66%', 0.7, surface)}
          {line('c', '42%', 0.45, surface)}
        </View>
      </View>
    );
  }

  if (kind === 'cover') {
    // 玻璃：模糊底 + 居中玻璃歌词卡
    return (
      <View style={[styles.vRoot, { backgroundColor: withAlpha(ink, 0.4) }]}>
        <View
          style={[
            styles.glassCard,
            {
              backgroundColor: withAlpha(surface, 0.34),
              borderColor: withAlpha(surface, 0.5),
            },
          ]}
        >
          {line('a', '82%', 0.85, surface)}
          {line('b', '58%', 0.62, surface)}
          {line('c', '38%', 0.4, surface)}
        </View>
      </View>
    );
  }

  // 圆盘：左上旋转唱片 + 错落歌词
  return (
    <View style={[styles.vRoot, { backgroundColor: withAlpha(ink, 0.08) }]}>
      <View style={[styles.disc, { backgroundColor: withAlpha(ink, 0.55) }]}>
        <View
          style={[
            styles.discHole,
            { backgroundColor: withAlpha(surface, 0.85) },
          ]}
        />
      </View>
      <View style={styles.linesRight}>
        {line('a', '78%', 0.55)}
        {line('b', '96%', 0.4)}
        {line('c', '58%', 0.26)}
      </View>
    </View>
  );
}

/** 横屏四个布局的示意：双栏 / 抽屉 / 三栏 / 沉浸。 */
export function LandscapeThumb({
  kind,
  ink,
  surface,
}: ThumbProps & { kind: LandscapeLayout }) {
  if (kind === 'split') {
    return (
      <View style={[styles.hRoot, { backgroundColor: withAlpha(ink, 0.07) }]}>
        <View
          style={[styles.hPane, { backgroundColor: withAlpha(ink, 0.32) }]}
        />
        <View
          style={[styles.hPane, { backgroundColor: withAlpha(ink, 0.16) }]}
        />
      </View>
    );
  }
  if (kind === 'drawer') {
    return (
      <View style={[styles.hRoot, { backgroundColor: withAlpha(ink, 0.07) }]}>
        <View
          style={[
            styles.hPaneWide,
            { backgroundColor: withAlpha(ink, 0.3) },
          ]}
        />
        <View
          style={[
            styles.hRail,
            { backgroundColor: withAlpha(surface, 0.9), borderColor: withAlpha(ink, 0.25) },
          ]}
        />
      </View>
    );
  }
  if (kind === 'threepane') {
    return (
      <View style={[styles.hRoot, { backgroundColor: withAlpha(ink, 0.07) }]}>
        <View
          style={[styles.hCol, { backgroundColor: withAlpha(ink, 0.3) }]}
        />
        <View
          style={[styles.hCol, { backgroundColor: withAlpha(ink, 0.16) }]}
        />
        <View
          style={[styles.hCol, { backgroundColor: withAlpha(ink, 0.3) }]}
        />
      </View>
    );
  }
  // 沉浸：整屏封面 + 底部一条歌词
  return (
    <View style={[styles.hRoot, { backgroundColor: withAlpha(ink, 0.74) }]}>
      <View
        style={[
          styles.hCaption,
          { backgroundColor: withAlpha(surface, 0.8) },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  vRoot: {
    width: 44,
    height: 58,
    borderRadius: 10,
    padding: 6,
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  vFull: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
  },
  coverSmall: { width: 14, height: 14, borderRadius: 4 },
  lines: { gap: 4 },
  linesBottom: { gap: 4, marginTop: 'auto' },
  linesRight: { gap: 4, marginTop: 26 },
  bar: { height: 3, borderRadius: 2 },
  glassCard: {
    marginTop: 'auto',
    marginBottom: 'auto',
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 5,
    paddingVertical: 6,
    gap: 4,
  },
  disc: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  discHole: { width: 6, height: 6, borderRadius: 3 },

  hRoot: {
    width: 62,
    height: 42,
    borderRadius: 8,
    padding: 4,
    overflow: 'hidden',
    flexDirection: 'row',
    gap: 3,
    alignItems: 'stretch',
  },
  hPane: { flex: 1, borderRadius: 4 },
  hPaneWide: { flex: 1, borderRadius: 4 },
  hRail: {
    width: 12,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
  },
  hCol: { flex: 1, borderRadius: 4 },
  hCaption: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 8,
    height: 3,
    borderRadius: 2,
  },
});
