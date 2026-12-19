import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { withAlpha } from '../color';
import { radius as radiusTokens } from '../tokens';
import { useTheme } from '../theme';

interface CoverProps {
  uri?: string;
  title: string;
  size: number;
  borderRadius?: number;
}

export function Cover({
  uri,
  title,
  size,
  borderRadius = radiusTokens[16],
}: CoverProps) {
  const { colors, mode } = useTheme();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [uri]);

  const showImage = Boolean(uri) && !failed;
  const letter = (title || '予').trim().slice(0, 1).toUpperCase();
  const dark = mode === 'dark';

  return (
    <View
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
      {showImage ? (
        <>
          <Image
            source={{ uri }}
            style={{ width: size, height: size, borderRadius }}
            onError={() => setFailed(true)}
          />
          <View
            pointerEvents="none"
            style={[
              styles.sheen,
              {
                left: size * 0.56,
                top: -size * 0.2,
                width: size * 0.24,
                height: size * 1.4,
                backgroundColor: withAlpha('#FFFFFF', dark ? 0.08 : 0.16),
              },
            ]}
          />
          <View
            pointerEvents="none"
            style={[
              styles.rim,
              { borderRadius, borderColor: withAlpha('#FFFFFF', 0.18) },
            ]}
          />
        </>
      ) : (
        <>
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: size * 0.96,
              height: size * 0.96,
              borderRadius: size * 0.48,
              right: -size * 0.32,
              top: -size * 0.34,
              backgroundColor: withAlpha(colors.accent, dark ? 0.26 : 0.3),
            }}
          />
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: size * 0.74,
              height: size * 0.74,
              borderRadius: size * 0.37,
              left: -size * 0.26,
              bottom: -size * 0.28,
              backgroundColor: withAlpha(colors.accent, dark ? 0.18 : 0.2),
            }}
          />
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: size * 0.3,
              height: size * 1.4,
              left: size * 0.58,
              top: -size * 0.22,
              borderRadius: size * 0.15,
              backgroundColor: withAlpha('#FFFFFF', dark ? 0.07 : 0.36),
              transform: [{ rotate: '22deg' }],
            }}
          />
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: size * 0.36,
              height: size * 0.36,
              borderRadius: size * 0.18,
              borderWidth: Math.max(1, size * 0.02),
              borderColor: withAlpha(colors.accent, 0.32),
              left: size * 0.12,
              top: size * 0.12,
            }}
          />
          <Text
            numberOfLines={1}
            style={[
              styles.letter,
              {
                color: colors.accent,
                fontSize: Math.max(12, size * 0.34),
              },
            ]}
          >
            {letter}
          </Text>
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              right: size * 0.14,
              bottom: size * 0.14,
              width: Math.max(3, size * 0.05),
              height: Math.max(3, size * 0.05),
              borderRadius: size * 0.03,
              backgroundColor: withAlpha(colors.accent, 0.7),
            }}
          />
        </>
      )}
    </View>
  );
}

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
  sheen: {
    position: 'absolute',
    borderRadius: 999,
    transform: [{ rotate: '22deg' }],
  },
  rim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
