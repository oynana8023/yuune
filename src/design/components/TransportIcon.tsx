import React from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

export type TransportIconName = 'prev' | 'play' | 'pause' | 'next';

interface TransportIconProps {
  name: TransportIconName;
  size?: number;
  color: string;
}

/** 与 Icon 同一套 24 网格与圆角语言的播控图标。 */
export function TransportIcon({ name, size = 26, color }: TransportIconProps) {
  if (name === 'pause') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Rect x={6.2} y={5} width={4} height={14} rx={1.8} fill={color} />
        <Rect x={13.8} y={5} width={4} height={14} rx={1.8} fill={color} />
      </Svg>
    );
  }
  if (name === 'next') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M5.5 6.2v11.6c0 .8.9 1.3 1.6.8l8.6-5.8c.6-.4.6-1.2 0-1.6L7.1 5.4c-.7-.5-1.6 0-1.6.8z"
          fill={color}
        />
        <Rect x={16.6} y={5.5} width={2.8} height={13} rx={1.4} fill={color} />
      </Svg>
    );
  }
  if (name === 'prev') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M18.5 6.2v11.6c0 .8-.9 1.3-1.6.8L8.3 12.8c-.6-.4-.6-1.2 0-1.6l8.6-5.8c.7-.5 1.6 0 1.6.8z"
          fill={color}
        />
        <Rect x={4.6} y={5.5} width={2.8} height={13} rx={1.4} fill={color} />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M8 5.2v13.6c0 .8.9 1.3 1.6.9l10.4-6.8c.6-.4.6-1.4 0-1.8L9.6 4.3c-.7-.4-1.6.1-1.6.9z"
        fill={color}
      />
    </Svg>
  );
}
