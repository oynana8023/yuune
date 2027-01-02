import React, { useMemo, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { withAlpha } from '../color';
import { radius as radiusTokens } from '../tokens';
import { useTheme } from '../theme';

interface CoverProps {
  /** 首选封面（音源 / 本地标签 / 导入封面） */
  uri?: string;
  /** 加载失败时的兜底封面（如导入平台自带的原始封面） */
  fallbackUri?: string;
  title: string;
  size: number;
  borderRadius?: number;
}

/**
 * 会话级失效封面缓存：同一个防盗链 / 死链在长列表里滚动时只尝试一次，
 * 避免每次单元格复用都重新发起网络请求与图片解码造成掉帧。
 * 5 分钟后自动过期，网络或临时风控恢复后可重试。
 */
const FAILED_URI_TTL_MS = 5 * 60_000;
const FAILED_URI_CACHE = new Map<string, number>();

function isUriFailed(uri: string): boolean {
  const failedAt = FAILED_URI_CACHE.get(uri);
  return (
    failedAt !== undefined && Date.now() - failedAt < FAILED_URI_TTL_MS
  );
}

function CoverImpl({
  uri,
  fallbackUri,
  title,
  size,
  borderRadius = radiusTokens[16],
}: CoverProps) {
  const { colors, mode } = useTheme();
  const [failed, setFailed] = useState<string[]>([]);

  const candidates = useMemo(() => {
    const list: string[] = [];
    for (const item of [uri, fallbackUri]) {
      if (item && !isUriFailed(item) && !list.includes(item)) {
        list.push(item);
      }
    }
    return list;
  }, [uri, fallbackUri]);

  const activeUri = candidates.find(item => !failed.includes(item));
  const showImage = Boolean(activeUri);
  const letter = (title || '予').trim().slice(0, 1).toUpperCase();

  // 占位装饰的样式只依赖 size 与主题色，缓存后避免每行渲染都重建 6 个对象
  const decor = useMemo(() => {
    const dark = mode === 'dark';
    return {
      blobTop: {
        position: 'absolute' as const,
        width: size * 0.96,
        height: size * 0.96,
        borderRadius: size * 0.48,
        right: -size * 0.32,
        top: -size * 0.34,
        backgroundColor: withAlpha(colors.accent, dark ? 0.26 : 0.3),
      },
      blobBottom: {
        position: 'absolute' as const,
        width: size * 0.74,
        height: size * 0.74,
        borderRadius: size * 0.37,
        left: -size * 0.26,
        bottom: -size * 0.28,
        backgroundColor: withAlpha(colors.accent, dark ? 0.18 : 0.2),
      },
      sheen: {
        position: 'absolute' as const,
        width: size * 0.3,
        height: size * 1.4,
        left: size * 0.58,
        top: -size * 0.22,
        borderRadius: size * 0.15,
        backgroundColor: withAlpha('#FFFFFF', dark ? 0.07 : 0.36),
        transform: [{ rotate: '22deg' }],
      },
      frame: {
        position: 'absolute' as const,
        width: size * 0.36,
        height: size * 0.36,
        borderRadius: size * 0.18,
        borderWidth: Math.max(1, size * 0.02),
        borderColor: withAlpha(colors.accent, 0.32),
        left: size * 0.12,
        top: size * 0.12,
      },
      letter: {
        color: colors.accent,
        fontSize: Math.max(12, size * 0.34),
      },
      dot: {
        position: 'absolute' as const,
        right: size * 0.14,
        bottom: size * 0.14,
        width: Math.max(3, size * 0.05),
        height: Math.max(3, size * 0.05),
        borderRadius: size * 0.03,
        backgroundColor: withAlpha(colors.accent, 0.7),
      },
    };
  }, [size, mode, colors.accent]);

  return (
    <View
      accessibilityElementsHidden={true}
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.wrap,
        {
          width: size,
          height: size,
          borderRadius,
          backgroundColor: colors.accentSoft,
        },
      ]}
    >
      {showImage && activeUri ? (
        <Image
          source={{ uri: activeUri }}
          resizeMode="cover"
          style={{ width: size, height: size, borderRadius }}
          onError={() => {
            FAILED_URI_CACHE.set(activeUri, Date.now());
            setFailed(prev =>
              prev.includes(activeUri) ? prev : [...prev, activeUri],
            );
          }}
        />
      ) : (
        <>
          <View pointerEvents="none" style={decor.blobTop} />
          <View pointerEvents="none" style={decor.blobBottom} />
          <View pointerEvents="none" style={decor.sheen} />
          <View pointerEvents="none" style={decor.frame} />
          <Text numberOfLines={1} style={[styles.letter, decor.letter]}>
            {letter}
          </Text>
          <View pointerEvents="none" style={decor.dot} />
        </>
      )}
    </View>
  );
}

/** 封面单元格：列表滚动时避免与曲目状态无关的重复渲染 */
export const Cover = React.memo(CoverImpl);

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  letter: {
    fontWeight: '800',
    letterSpacing: 1,
  },
});
