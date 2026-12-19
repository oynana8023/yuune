import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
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
  const { colors } = useTheme();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [uri]);

  const showImage = Boolean(uri) && !failed;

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
        <Image
          source={{ uri }}
          style={{ width: size, height: size, borderRadius }}
          onError={() => setFailed(true)}
        />
      ) : (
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
          {(title || '予').trim().slice(0, 1).toUpperCase()}
        </Text>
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
    fontWeight: '700',
    letterSpacing: 1,
  },
});
