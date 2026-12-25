import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

interface BrandLogoProps {
  size?: number;
}

/**
 * 予音 Yuune 产品标志「雨中的猫」（方案②：白底墨猫）。
 * 白圆底上一只坐在伞下、眯眼笑的猫：耳朵与脸颊连成一条轮廓，尾巴从身后卷起，
 * 三滴雨用 GitHub 蓝点缀。图形与 Android 图标（ic_launcher / ic_stat_yuune /
 * ic_brand_badge）共用同一套路径，保证桌面、启动页、应用内、通知栏是同一个标。
 */
export function BrandLogo({ size = 48 }: BrandLogoProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 108 108">
      <Circle cx="54" cy="54" r="54" fill="#FFFFFF" />
      <Path
        d="M26 42 A30 30 0 0 1 86 42 Q80.7 37.4 75.3 42 Q70 37.4 64.7 42 Q59.3 37.4 54 42 Q48.7 37.4 43.3 42 Q38 37.4 32.7 42 Q27.3 37.4 26 42 Z"
        fill="#24292F"
      />
      <Path
        d="M56 12 V6"
        fill="none"
        stroke="#24292F"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <Path
        d="M56 42 V80 q0 4 4 4 q4 0 4 -4"
        fill="none"
        stroke="#24292F"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <Path
        d="M25.0 86.5 C18.4 87.2 14.4 83.4 14.2 78.2 C14.0 74.2 16.8 71.6 19.8 73.6"
        fill="none"
        stroke="#24292F"
        strokeWidth="4.4"
        strokeLinecap="round"
      />
      <Path
        d="M27.2 73.6            C21.4 77.6 19.2 84.4 20.2 89.8            C21.2 94.2 24.8 96.0 29.2 96.0            L34.0 96.2            C35.2 97.4 37.2 97.6 38.4 97.0            C39.2 96.6 40.0 96.6 40.8 97.0            C42.0 97.6 44.0 97.4 45.2 96.2            L46.6 94.8            L46.8 84.0            C46.8 80.6 46.0 77.2 45.0 74.2            Z"
        fill="#24292F"
      />
      <Path
        d="M40.0 93.6 L40.0 96.6"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <Path
        d="M22.8 46.4            C22.2 52.6 22.3 57.8 23.0 62.2            C21.9 65.2 21.9 68.4 23.4 70.8            C25.6 74.2 29.6 76.6 34.0 77.0            C35.2 77.1 36.4 77.1 37.6 76.9            C41.8 76.4 45.6 74.2 47.6 71.0            C49.0 68.6 49.0 65.4 47.8 62.4            C47.3 57.9 47.2 52.6 46.6 46.6            C44.0 47.6 41.4 50.6 39.4 54.4            C37.4 53.2 34.0 53.2 32.0 54.4            C29.8 50.8 27.2 47.8 22.8 46.4 Z"
        fill="#24292F"
      />
      <Path
        d="M25.6 50.8 C27.6 52.8 29.2 55.4 30.0 58.0 C28.2 57.4 26.4 56.2 25.4 54.6 Z"
        fill="#FFFFFF"
      />
      <Path
        d="M43.8 50.9 C42.0 53.0 40.6 55.6 39.8 58.0 C41.6 57.2 43.2 56.0 44.2 54.4 Z"
        fill="#FFFFFF"
      />
      <Path
        d="M27.8 65.8 Q31.0 62.6 34.2 65.8"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <Path
        d="M37.4 65.8 Q40.6 62.6 43.8 65.8"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <Path
        d="M34.4 68.6 L37.4 68.6 L35.9 70.4 Z"
        fill="#FFFFFF"
      />
      <Path
        d="M35.9 70.4 V71.4"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M35.9 71.4 Q34.3 73.2 32.7 71.8"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M35.9 71.4 Q37.5 73.2 39.1 71.8"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M29.2 69.8 L25.0 68.6"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="1.0"
        strokeLinecap="round"
        strokeOpacity="0.75"
      />
      <Path
        d="M29.4 71.6 L25.2 72.4"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="1.0"
        strokeLinecap="round"
        strokeOpacity="0.75"
      />
      <Path
        d="M42.6 69.8 L46.8 68.6"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="1.0"
        strokeLinecap="round"
        strokeOpacity="0.75"
      />
      <Path
        d="M42.4 71.6 L46.6 72.4"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="1.0"
        strokeLinecap="round"
        strokeOpacity="0.75"
      />
      <Path
        d="M70 58 v6"
        fill="none"
        stroke="#0969DA"
        strokeWidth="3"
        strokeLinecap="round"
        strokeOpacity="0.85"
      />
      <Path
        d="M78 52 v6"
        fill="none"
        stroke="#0969DA"
        strokeWidth="3"
        strokeLinecap="round"
        strokeOpacity="0.85"
      />
      <Path
        d="M74 72 v5"
        fill="none"
        stroke="#0969DA"
        strokeWidth="3"
        strokeLinecap="round"
        strokeOpacity="0.85"
      />
    </Svg>
  );
}
