import React from 'react';
import Svg, {
  Circle,
  Line,
  Path,
  Polygon,
  Polyline,
  Rect,
} from 'react-native-svg';

export type IconName =
  | 'search'
  | 'music'
  | 'user'
  | 'heart'
  | 'more'
  | 'back'
  | 'chevronRight'
  | 'chevronDown'
  | 'close'
  | 'check'
  | 'queue'
  | 'lyrics'
  | 'timer'
  | 'repeat'
  | 'repeatOne'
  | 'shuffle'
  | 'plus'
  | 'library'
  | 'sparkle'
  | 'settings'
  | 'chart'
  | 'disc'
  | 'clock'
  | 'swap'
  | 'play'
  | 'file'
  | 'link'
  | 'repo'
  | 'folder'
  | 'trash'
  | 'info'
  | 'lock'
  | 'stage'
  | 'refresh'
  | 'image'
  | 'alert'
  | 'download';

interface IconProps {
  name: IconName;
  size?: number;
  color: string;
  /** 仅心形图标支持填充状态 */
  filled?: boolean;
}

const HEART_PATH =
  'M20.8 5.1a5.4 5.4 0 0 0-7.6 0L12 6.3l-1.2-1.2a5.4 5.4 0 0 0-7.6 7.6l1.2 1.2L12 21.4l7.6-7.5 1.2-1.2a5.4 5.4 0 0 0 0-7.6z';

/** 统一线性图标：24 网格、圆角端点、同一线宽，替换旧的 View 拼接图标。 */
export function Icon({ name, size = 22, color, filled = false }: IconProps) {
  const stroke = color;
  const strokeProps = {
    stroke,
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none' as const,
  };

  const render = () => {
    switch (name) {
      case 'alert':
        return (
          <>
            <Circle cx={12} cy={12} r={8.5} {...strokeProps} />
            <Line x1={12} y1={7.6} x2={12} y2={12.8} {...strokeProps} />
            <Circle cx={12} cy={16.2} r={1.1} fill={color} />
          </>
        );
      case 'search':
        return (
          <>
            <Circle cx={11} cy={11} r={7} {...strokeProps} />
            <Line x1={20} y1={20} x2={16.2} y2={16.2} {...strokeProps} />
          </>
        );
      case 'music':
        return (
          <>
            <Path d="M9 18V5l11-2v13" {...strokeProps} />
            <Circle cx={6.5} cy={18} r={2.5} {...strokeProps} />
            <Circle cx={17.5} cy={16} r={2.5} {...strokeProps} />
          </>
        );
      case 'user':
        return (
          <>
            <Circle cx={12} cy={8} r={4} {...strokeProps} />
            <Path d="M4 21c0-4 3.6-6 8-6s8 2 8 6" {...strokeProps} />
          </>
        );
      case 'heart':
        return (
          <Path
            d={HEART_PATH}
            {...strokeProps}
            fill={filled ? color : 'none'}
          />
        );
      case 'more':
        return (
          <>
            <Circle cx={5} cy={12} r={1.6} fill={color} />
            <Circle cx={12} cy={12} r={1.6} fill={color} />
            <Circle cx={19} cy={12} r={1.6} fill={color} />
          </>
        );
      case 'back':
        return <Path d="M15 5l-7 7 7 7" {...strokeProps} />;
      case 'chevronRight':
        return <Path d="M9 5l7 7-7 7" {...strokeProps} />;
      case 'chevronDown':
        return <Path d="M5 9l7 7 7-7" {...strokeProps} />;
      case 'close':
        return (
          <>
            <Line x1={6} y1={6} x2={18} y2={18} {...strokeProps} />
            <Line x1={18} y1={6} x2={6} y2={18} {...strokeProps} />
          </>
        );
      case 'check':
        return <Path d="M4 12.5l5 5L20 6.5" {...strokeProps} />;
      case 'queue':
        return (
          <>
            <Line x1={8} y1={6} x2={20} y2={6} {...strokeProps} />
            <Line x1={8} y1={12} x2={20} y2={12} {...strokeProps} />
            <Line x1={8} y1={18} x2={20} y2={18} {...strokeProps} />
            <Circle cx={3.8} cy={6} r={1.2} fill={color} />
            <Circle cx={3.8} cy={12} r={1.2} fill={color} />
            <Circle cx={3.8} cy={18} r={1.2} fill={color} />
          </>
        );
      case 'lyrics':
        return (
          <>
            <Line x1={4} y1={7} x2={20} y2={7} {...strokeProps} />
            <Line x1={4} y1={12} x2={14} y2={12} {...strokeProps} />
            <Line x1={4} y1={17} x2={17} y2={17} {...strokeProps} />
          </>
        );
      case 'timer':
        return (
          <>
            <Circle cx={12} cy={13.5} r={7.5} {...strokeProps} />
            <Path d="M12 10v3.8l2.5 1.8" {...strokeProps} />
            <Line x1={9.5} y1={3} x2={14.5} y2={3} {...strokeProps} />
            <Line x1={12} y1={3} x2={12} y2={5.5} {...strokeProps} />
          </>
        );
      case 'repeat':
        return (
          <>
            <Polyline points="17 3 21 7 17 11" {...strokeProps} />
            <Path d="M3 12V10a3 3 0 0 1 3-3h15" {...strokeProps} />
            <Polyline points="7 21 3 17 7 13" {...strokeProps} />
            <Path d="M21 12v2a3 3 0 0 1-3 3H3" {...strokeProps} />
          </>
        );
      case 'repeatOne':
        return (
          <>
            <Polyline points="17 3 21 7 17 11" {...strokeProps} />
            <Path d="M3 12V10a3 3 0 0 1 3-3h15" {...strokeProps} />
            <Polyline points="7 21 3 17 7 13" {...strokeProps} />
            <Path d="M21 12v2a3 3 0 0 1-3 3H3" {...strokeProps} />
            <Path d="M11.6 11l1.4-1v5" {...strokeProps} />
          </>
        );
      case 'shuffle':
        return (
          <>
            <Path d="M3 7h3.2c3.8 0 5.6 10 9.6 10H21" {...strokeProps} />
            <Path
              d="M3 17h3.2c2.2 0 3.6-3.2 5.2-5.8C13 8.7 14.4 7 16.2 7H21"
              {...strokeProps}
            />
            <Polyline points="18 4 21 7 18 10" {...strokeProps} />
            <Polyline points="18 14 21 17 18 20" {...strokeProps} />
          </>
        );
      case 'plus':
        return (
          <>
            <Line x1={12} y1={5} x2={12} y2={19} {...strokeProps} />
            <Line x1={5} y1={12} x2={19} y2={12} {...strokeProps} />
          </>
        );
      case 'library':
        return (
          <>
            <Line x1={4} y1={4} x2={4} y2={20} {...strokeProps} />
            <Line x1={8.5} y1={6} x2={8.5} y2={20} {...strokeProps} />
            <Line x1={13} y1={4} x2={13} y2={20} {...strokeProps} />
            <Path d="M17 5l3.5 14" {...strokeProps} />
          </>
        );
      case 'sparkle':
        return (
          <>
            <Path
              d="M11 3l1.8 5.2L18 10l-5.2 1.8L11 17l-1.8-5.2L4 10l5.2-1.8L11 3z"
              {...strokeProps}
            />
            <Path
              d="M19 14l.7 2.3L22 17l-2.3.7L19 20l-.7-2.3L16 17l2.3-.7L19 14z"
              {...strokeProps}
            />
          </>
        );
      case 'settings':
        return (
          <>
            <Path d="M20 7h-8" {...strokeProps} />
            <Path d="M16 17H4" {...strokeProps} />
            <Circle cx={8} cy={7} r={3} {...strokeProps} />
            <Circle cx={16} cy={17} r={3} {...strokeProps} />
          </>
        );
      case 'chart':
        return (
          <>
            <Line
              x1={6}
              y1={20}
              x2={6}
              y2={14}
              {...strokeProps}
              strokeWidth={2.2}
            />
            <Line
              x1={12}
              y1={20}
              x2={12}
              y2={4}
              {...strokeProps}
              strokeWidth={2.2}
            />
            <Line
              x1={18}
              y1={20}
              x2={18}
              y2={10}
              {...strokeProps}
              strokeWidth={2.2}
            />
          </>
        );
      case 'disc':
        return (
          <>
            <Circle cx={12} cy={12} r={9} {...strokeProps} />
            <Circle cx={12} cy={12} r={2.2} fill={color} />
          </>
        );
      case 'clock':
        return (
          <>
            <Circle cx={12} cy={12} r={9} {...strokeProps} />
            <Path d="M12 7v5l3.5 2" {...strokeProps} />
          </>
        );
      case 'swap':
        return (
          <>
            <Path d="M4 7h15" {...strokeProps} />
            <Polyline points="15 3 19 7 15 11" {...strokeProps} />
            <Path d="M20 17H5" {...strokeProps} />
            <Polyline points="9 13 5 17 9 21" {...strokeProps} />
          </>
        );
      case 'play':
        return (
          <Polygon
            points="7,4.5 20,12 7,19.5"
            fill={color}
            stroke={color}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
        );
      case 'file':
        return (
          <>
            <Path
              d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5z"
              {...strokeProps}
            />
            <Path d="M14 3v5h5" {...strokeProps} />
            <Line x1={9} y1={13} x2={15} y2={13} {...strokeProps} />
            <Line x1={9} y1={17} x2={13} y2={17} {...strokeProps} />
          </>
        );
      case 'link':
        return (
          <>
            <Path
              d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"
              {...strokeProps}
            />
            <Path
              d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"
              {...strokeProps}
            />
          </>
        );
      case 'repo':
        return (
          <>
            <Line x1={6} y1={3} x2={6} y2={15} {...strokeProps} />
            <Circle cx={18} cy={6} r={3} {...strokeProps} />
            <Circle cx={6} cy={18} r={3} {...strokeProps} />
            <Path d="M18 9a9 9 0 0 1-9 9" {...strokeProps} />
          </>
        );
      case 'folder':
        return (
          <Path
            d="M3 7a2 2 0 0 1 2-2h4.5l2 2.5H19a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"
            {...strokeProps}
          />
        );
      case 'trash':
        return (
          <>
            <Polyline points="4 7 20 7" {...strokeProps} />
            <Path
              d="M18 7l-1 13a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L6 7"
              {...strokeProps}
            />
            <Path
              d="M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7"
              {...strokeProps}
            />
            <Line x1={10} y1={11} x2={10} y2={17} {...strokeProps} />
            <Line x1={14} y1={11} x2={14} y2={17} {...strokeProps} />
          </>
        );
      case 'info':
        return (
          <>
            <Circle cx={12} cy={12} r={9} {...strokeProps} />
            <Line x1={12} y1={11} x2={12} y2={16} {...strokeProps} />
            <Circle cx={12} cy={8} r={0.9} fill={color} />
          </>
        );
      case 'lock':
        return (
          <>
            <Rect
              x={4}
              y={10.5}
              width={16}
              height={10.5}
              rx={2.5}
              {...strokeProps}
            />
            <Path d="M8 10.5V7a4 4 0 0 1 8 0v3.5" {...strokeProps} />
          </>
        );
      case 'stage':
        return (
          <>
            <Rect x={3} y={5} width={18} height={14} rx={3} {...strokeProps} />
            <Line x1={3} y1={10} x2={21} y2={10} {...strokeProps} />
            <Line x1={9.5} y1={10} x2={9.5} y2={19} {...strokeProps} />
          </>
        );
      case 'refresh':
        return (
          <>
            <Path
              d="M20 11a8 8 0 1 0-2.3 5.7"
              {...strokeProps}
              strokeLinecap="round"
            />
            <Polyline
              points="20 4 20 11 13 11"
              {...strokeProps}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        );
      case 'image':
        return (
          <>
            <Rect x={3} y={4.5} width={18} height={15} rx={3} {...strokeProps} />
            <Circle cx={8.4} cy={9.6} r={1.5} {...strokeProps} />
            <Path
              d="M4.2 16.6l4.4-4.1a1.6 1.6 0 0 1 2.2 0l3.2 3 1.9-1.8a1.6 1.6 0 0 1 2.2 0l5.2 4.8"
              {...strokeProps}
            />
          </>
        );
      case 'download':
        return (
          <>
            <Path d="M12 3.5v11" {...strokeProps} />
            <Polyline points="7.5 10.5 12 15 16.5 10.5" {...strokeProps} />
            <Path d="M4.5 17.5v1.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-1.5" {...strokeProps} />
          </>
        );
      default:
        return null;
    }
  };

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {render()}
    </Svg>
  );
}
