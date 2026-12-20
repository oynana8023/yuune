import React, { useRef } from 'react';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

interface BrandLogoProps {
  size?: number;
}

let logoSeed = 0;

/**
 * 予音 Yuune 产品标志「声晕 · Orbit」。
 * 深梅子色夜空里一颗暖珊瑚色光球，斜掠一圈轨道与一颗小卫星：
 * 既是声晕，也是唱片与落日，呼应「把喜欢留给耳朵」的温柔夜听定位。
 */
export function BrandLogo({ size = 48 }: BrandLogoProps) {
  const seedRef = useRef<number>(0);
  if (seedRef.current === 0) {
    logoSeed += 1;
    seedRef.current = logoSeed;
  }
  const bgId = `yuuneLogoBg${seedRef.current}`;
  const haloId = `yuuneLogoHalo${seedRef.current}`;
  const orbId = `yuuneLogoOrb${seedRef.current}`;
  return (
    <Svg width={size} height={size} viewBox="0 0 108 108">
      <Defs>
        <LinearGradient id={bgId} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#1F141C" />
          <Stop offset="0.55" stopColor="#3A1F2A" />
          <Stop offset="1" stopColor="#582C3A" />
        </LinearGradient>
        <RadialGradient id={haloId} cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor="#F6A27E" stopOpacity="0.42" />
          <Stop offset="0.65" stopColor="#F6A27E" stopOpacity="0.12" />
          <Stop offset="1" stopColor="#F6A27E" stopOpacity="0" />
        </RadialGradient>
        <RadialGradient id={orbId} cx="0.31" cy="0.245" r="0.66">
          <Stop offset="0" stopColor="#FFF4E4" />
          <Stop offset="0.32" stopColor="#FBC29B" />
          <Stop offset="0.62" stopColor="#EE8D78" />
          <Stop offset="0.84" stopColor="#C46068" />
          <Stop offset="1" stopColor="#8E3E52" />
        </RadialGradient>
      </Defs>
      <Rect
        x="0"
        y="0"
        width="108"
        height="108"
        rx="27"
        fill={`url(#${bgId})`}
      />
      <Circle cx="54" cy="54" r="38" fill={`url(#${haloId})`} />
      <G transform="rotate(-26 54 54)">
        <Ellipse
          cx="54"
          cy="54"
          rx="32"
          ry="10.5"
          fill="none"
          stroke="#FFD9B8"
          strokeWidth="1.5"
          opacity="0.45"
        />
      </G>
      <Circle cx="54" cy="54" r="23.5" fill={`url(#${orbId})`} />
      <Circle
        cx="54"
        cy="54"
        r="19"
        fill="none"
        stroke="#6B2A3A"
        strokeWidth="1"
        opacity="0.16"
      />
      <Circle
        cx="54"
        cy="54"
        r="14.5"
        fill="none"
        stroke="#6B2A3A"
        strokeWidth="1"
        opacity="0.12"
      />
      <Path
        d="M36 49 A20 20 0 0 1 49 31"
        fill="none"
        stroke="#FFF4E4"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.4"
      />
      <G transform="rotate(-26 54 54)">
        <Ellipse
          cx="54"
          cy="54"
          rx="32"
          ry="10.5"
          fill="none"
          stroke="#FFE7D0"
          strokeWidth="1.6"
          opacity="0.82"
        />
      </G>
      <Circle cx="73.1" cy="37.2" r="4.8" fill="#FFD9B8" opacity="0.22" />
      <Circle cx="73.1" cy="37.2" r="2.4" fill="#FFE7CD" />
      <Path
        d="M29 33 L30.2 36.2 L33.4 37.4 L30.2 38.6 L29 41.8 L27.8 38.6 L24.6 37.4 L27.8 36.2 Z"
        fill="#FFE7CD"
        opacity="0.55"
      />
    </Svg>
  );
}
