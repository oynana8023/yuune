import React, { useRef } from 'react';
import Svg, {
  Circle,
  ClipPath,
  Defs,
  G,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';

interface BrandLogoProps {
  size?: number;
}

let logoSeed = 0;

/**
 * 予音 Yuune 产品标志。
 * 暖棕红渐变徽章内是一道由声波曲线构成的「Y」与音符点：
 * 既代表 Yuune，也像声波在耳畔交汇，呼应「把喜欢留给耳朵」的温柔听歌定位。
 */
export function BrandLogo({ size = 48 }: BrandLogoProps) {
  const seedRef = useRef<number>(0);
  if (seedRef.current === 0) {
    logoSeed += 1;
    seedRef.current = logoSeed;
  }
  const bgId = `yuuneLogoBg${seedRef.current}`;
  const clipId = `yuuneLogoClip${seedRef.current}`;
  return (
    <Svg width={size} height={size} viewBox="0 0 108 108">
      <Defs>
        <LinearGradient id={bgId} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#7A3B43" />
          <Stop offset="0.55" stopColor="#9A4D52" />
          <Stop offset="1" stopColor="#BE6660" />
        </LinearGradient>
        <ClipPath id={clipId}>
          <Rect x="0" y="0" width="108" height="108" rx="27" ry="27" />
        </ClipPath>
      </Defs>
      <G clipPath={`url(#${clipId})`}>
        <Rect x="0" y="0" width="108" height="108" fill={`url(#${bgId})`} />
        <Circle cx="80" cy="20" r="34" fill="#FFFFFF" opacity="0.07" />
        <Circle
          cx="54"
          cy="54"
          r="38"
          stroke="#FFF7F1"
          strokeWidth="1.2"
          opacity="0.10"
          fill="none"
        />
        <Circle
          cx="54"
          cy="54"
          r="27"
          stroke="#FFF7F1"
          strokeWidth="1.2"
          opacity="0.15"
          fill="none"
        />
        <Path
          d="M54 57 C46 53 40 47 38.5 36"
          stroke="#FFF7F1"
          strokeWidth="6.4"
          strokeLinecap="round"
          fill="none"
        />
        <Path
          d="M54 57 C62 53 68 47 69.5 36"
          stroke="#FFF7F1"
          strokeWidth="6.4"
          strokeLinecap="round"
          fill="none"
        />
        <Path
          d="M54 57 L54 75"
          stroke="#FFF7F1"
          strokeWidth="6.4"
          strokeLinecap="round"
          fill="none"
        />
        <Circle cx="71.5" cy="31" r="3.4" fill="#FFD9CF" />
      </G>
    </Svg>
  );
}
