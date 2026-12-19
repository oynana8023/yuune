import React, { useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  StyleSheet,
  View,
  type DimensionValue,
} from 'react-native';
import { useTheme } from '../../design/theme';

interface SliderProps {
  value: number;
  max: number;
  color: string;
  trackColor: string;
  thumbBorderColor?: string;
  onSlideEnd: (value: number) => void;
}

const THUMB_SIZE = 12;

export function Slider({
  value,
  max,
  color,
  trackColor,
  thumbBorderColor,
  onSlideEnd,
}: SliderProps) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [dragValue, setDragValue] = useState(0);
  const widthRef = useRef(0);
  const maxRef = useRef(max);
  const dragValueRef = useRef(0);
  const grantXRef = useRef(0);
  maxRef.current = max;

  const responder = useMemo(() => {
    const calcFromX = (x: number) => {
      const w = widthRef.current;
      const m = maxRef.current;
      if (w <= 0 || m <= 0) {
        return 0;
      }
      return Math.min(1, Math.max(0, x / w)) * m;
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: event => {
        grantXRef.current = event.nativeEvent.locationX;
        const next = calcFromX(event.nativeEvent.locationX);
        dragValueRef.current = next;
        setDragValue(next);
        setDragging(true);
      },
      onPanResponderMove: (_event, gesture) => {
        const next = calcFromX(grantXRef.current + gesture.dx);
        dragValueRef.current = next;
        setDragValue(next);
      },
      onPanResponderRelease: () => {
        setDragging(false);
        onSlideEnd(dragValueRef.current);
      },
      onPanResponderTerminate: () => {
        setDragging(false);
        onSlideEnd(dragValueRef.current);
      },
    });
  }, [onSlideEnd]);

  const safeMax = max > 0 ? max : 1;
  const shown = dragging ? dragValue : Math.min(Math.max(value, 0), safeMax);
  const ratio = Math.min(1, Math.max(0, shown / safeMax));
  const fillWidth = `${ratio * 100}%` as DimensionValue;
  const clampedShown = Math.min(Math.max(shown, 0), safeMax);
  const step = 5000;
  const thumbScale = dragging ? 1.2 : 1;

  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="播放进度"
      accessibilityValue={{
        min: 0,
        max: Math.round(safeMax),
        now: Math.round(clampedShown),
      }}
      accessibilityActions={[
        { name: 'increment', label: '快进五秒' },
        { name: 'decrement', label: '快退五秒' },
      ]}
      onAccessibilityAction={event => {
        if (event.nativeEvent.actionName === 'increment') {
          onSlideEnd(Math.min(safeMax, clampedShown + step));
        } else if (event.nativeEvent.actionName === 'decrement') {
          onSlideEnd(Math.max(0, clampedShown - step));
        }
      }}
      style={styles.wrap}
      onLayout={event => {
        const nextWidth = event.nativeEvent.layout.width;
        widthRef.current = nextWidth;
        setWidth(nextWidth);
      }}
      {...responder.panHandlers}
    >
      <View
        pointerEvents="none"
        style={[styles.track, { backgroundColor: trackColor }]}
      />
      <View
        pointerEvents="none"
        style={[
          styles.fill,
          {
            backgroundColor: color,
            width: fillWidth,
            opacity: dragging ? 1 : 0.9,
          },
        ]}
      />
      {width > 0 ? (
        <View
          pointerEvents="none"
          style={[
            styles.thumbWrap,
            {
              left: ratio * (width - THUMB_SIZE),
              transform: [{ scale: thumbScale }],
            },
          ]}
        >
          <View
            style={[
              styles.thumbHalo,
              { backgroundColor: color, opacity: dragging ? 0.35 : 0 },
            ]}
          />
          <View
            style={[
              styles.thumb,
              {
                backgroundColor: color,
                borderColor: thumbBorderColor ?? colors.surface,
                shadowColor: colors.shadow,
              },
            ]}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    height: 36,
    justifyContent: 'center',
  },
  track: {
    height: 4,
    borderRadius: 2,
    width: '100%',
    opacity: 0.9,
  },
  fill: {
    position: 'absolute',
    left: 0,
    height: 4,
    borderRadius: 2,
  },
  thumbWrap: {
    position: 'absolute',
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbHalo: {
    position: 'absolute',
    width: THUMB_SIZE * 2.1,
    height: THUMB_SIZE * 2.1,
    borderRadius: THUMB_SIZE,
  },
  thumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    borderWidth: 2,
    shadowOpacity: 0.28,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
});
