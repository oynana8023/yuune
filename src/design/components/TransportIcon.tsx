import React from 'react';
import { StyleSheet, View } from 'react-native';

interface TransportIconProps {
  name: 'play' | 'pause' | 'next' | 'prev';
  size?: number;
  color: string;
}

/** 用基础图形绘制播放控制图标，避免引入额外图标依赖。 */
export function TransportIcon({
  name,
  size = 24,
  color,
}: TransportIconProps) {
  if (name === 'play') {
    return (
      <View
        style={[
          styles.triangle,
          {
            borderLeftColor: color,
            borderLeftWidth: size * 0.8,
            borderTopWidth: size * 0.48,
            borderBottomWidth: size * 0.48,
            marginLeft: size * 0.14,
          },
        ]}
      />
    );
  }

  if (name === 'pause') {
    return (
      <View style={[styles.row, { width: size, height: size }]}>
        <View
          style={[
            styles.pauseBar,
            {
              width: size * 0.26,
              height: size * 0.82,
              borderRadius: size * 0.08,
              backgroundColor: color,
            },
          ]}
        />
        <View
          style={[
            styles.pauseBar,
            {
              width: size * 0.26,
              height: size * 0.82,
              borderRadius: size * 0.08,
              backgroundColor: color,
              marginLeft: size * 0.2,
            },
          ]}
        />
      </View>
    );
  }

  if (name === 'next') {
    return (
      <View style={[styles.row, { width: size, height: size }]}>
        <View
          style={[
            styles.triangle,
            {
              borderLeftColor: color,
              borderLeftWidth: size * 0.6,
              borderTopWidth: size * 0.38,
              borderBottomWidth: size * 0.38,
            },
          ]}
        />
        <View
          style={[
            styles.bar,
            {
              width: Math.max(2, size * 0.12),
              height: size * 0.76,
              borderRadius: 2,
              backgroundColor: color,
              marginLeft: size * 0.14,
            },
          ]}
        />
      </View>
    );
  }

  return (
    <View style={[styles.row, { width: size, height: size }]}>
      <View
        style={[
          styles.bar,
          {
            width: Math.max(2, size * 0.12),
            height: size * 0.76,
            borderRadius: 2,
            backgroundColor: color,
            marginRight: size * 0.14,
          },
        ]}
      />
      <View
        style={[
          styles.triangle,
          {
            borderRightColor: color,
            borderRightWidth: size * 0.6,
            borderTopWidth: size * 0.38,
            borderBottomWidth: size * 0.38,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  triangle: {
    width: 0,
    height: 0,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
  },
  bar: {},
  pauseBar: {},
});
