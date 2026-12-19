import React from 'react';
import { View, type ViewStyle } from 'react-native';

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
  | 'lock';

interface IconProps {
  name: IconName;
  size?: number;
  color: string;
}

/** 用基础 View 绘制的一套线性图标，避免引入图标依赖。 */
export function Icon({ name, size = 22, color }: IconProps) {
  const s = size;
  const stroke = Math.max(1.6, s * 0.09);
  const cap = stroke;

  if (name === 'search') {
    return (
      <View style={{ width: s, height: s }}>
        <View
          style={{
            position: 'absolute',
            width: s * 0.66,
            height: s * 0.66,
            borderRadius: s * 0.33,
            borderWidth: stroke,
            borderColor: color,
            top: s * 0.08,
            left: s * 0.08,
          }}
        />
        <View
          style={{
            position: 'absolute',
            width: s * 0.34,
            height: stroke,
            borderRadius: cap,
            backgroundColor: color,
            top: s * 0.74 - stroke / 2,
            left: s * 0.57,
            transform: [{ rotate: '45deg' }],
          }}
        />
      </View>
    );
  }

  if (name === 'music') {
    return (
      <View style={{ width: s, height: s }}>
        <View
          style={{
            position: 'absolute',
            left: s * 0.32,
            top: s * 0.12,
            width: stroke,
            height: s * 0.56,
            borderRadius: cap,
            backgroundColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.78,
            top: s * 0.2,
            width: stroke,
            height: s * 0.5,
            borderRadius: cap,
            backgroundColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.32,
            top: s * 0.12,
            width: s * 0.48,
            height: stroke,
            borderRadius: cap,
            backgroundColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.1,
            top: s * 0.58,
            width: s * 0.28,
            height: s * 0.28,
            borderRadius: s * 0.14,
            backgroundColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.56,
            top: s * 0.64,
            width: s * 0.28,
            height: s * 0.28,
            borderRadius: s * 0.14,
            backgroundColor: color,
          }}
        />
      </View>
    );
  }

  if (name === 'user') {
    return (
      <View style={{ width: s, height: s }}>
        <View
          style={{
            position: 'absolute',
            left: s * 0.31,
            top: s * 0.1,
            width: s * 0.38,
            height: s * 0.38,
            borderRadius: s * 0.19,
            borderWidth: stroke,
            borderColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.14,
            top: s * 0.6,
            width: s * 0.72,
            height: s * 0.32,
            overflow: 'hidden',
          }}
        >
          <View
            style={{
              width: s * 0.72,
              height: s * 0.72,
              borderRadius: s * 0.36,
              borderWidth: stroke,
              borderColor: color,
            }}
          />
        </View>
      </View>
    );
  }

  if (name === 'heart') {
    return (
      <View
        style={{
          width: s,
          height: s,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            position: 'absolute',
            left: s * 0.06,
            top: s * 0.14,
            width: s * 0.48,
            height: s * 0.48,
            borderRadius: s * 0.24,
            backgroundColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.46,
            top: s * 0.14,
            width: s * 0.48,
            height: s * 0.48,
            borderRadius: s * 0.24,
            backgroundColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.27,
            top: s * 0.33,
            width: s * 0.46,
            height: s * 0.46,
            backgroundColor: color,
            transform: [{ rotate: '45deg' }],
          }}
        />
      </View>
    );
  }

  if (name === 'more') {
    const dot = Math.max(2.4, s * 0.14);
    return (
      <View
        style={{
          width: s,
          height: s,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: s * 0.12,
        }}
      >
        {[0, 1, 2].map(index => (
          <View
            key={index}
            style={{
              width: dot,
              height: dot,
              borderRadius: dot / 2,
              backgroundColor: color,
            }}
          />
        ))}
      </View>
    );
  }

  if (name === 'back' || name === 'chevronRight' || name === 'chevronDown') {
    const len = s * 0.42;
    const border: ViewStyle =
      name === 'back'
        ? { borderLeftWidth: stroke, borderBottomWidth: stroke }
        : name === 'chevronRight'
        ? { borderTopWidth: stroke, borderRightWidth: stroke }
        : { borderRightWidth: stroke, borderBottomWidth: stroke };
    return (
      <View
        style={{
          width: s,
          height: s,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={[
            {
              width: len,
              height: len,
              borderColor: color,
              transform: [{ rotate: '45deg' }],
            },
            border,
            name === 'back' ? { marginLeft: s * 0.08 } : null,
            name === 'chevronDown' ? { marginTop: -s * 0.1 } : null,
          ]}
        />
      </View>
    );
  }

  if (name === 'close') {
    const len = s * 0.62;
    return (
      <View
        style={{
          width: s,
          height: s,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            position: 'absolute',
            width: len,
            height: stroke,
            borderRadius: cap,
            backgroundColor: color,
            transform: [{ rotate: '45deg' }],
          }}
        />
        <View
          style={{
            position: 'absolute',
            width: len,
            height: stroke,
            borderRadius: cap,
            backgroundColor: color,
            transform: [{ rotate: '-45deg' }],
          }}
        />
      </View>
    );
  }

  if (name === 'check') {
    return (
      <View style={{ width: s, height: s }}>
        <View
          style={{
            position: 'absolute',
            left: s * 0.12,
            top: s * 0.52,
            width: s * 0.28,
            height: stroke,
            borderRadius: cap,
            backgroundColor: color,
            transform: [{ rotate: '45deg' }],
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.3,
            top: s * 0.46,
            width: s * 0.54,
            height: stroke,
            borderRadius: cap,
            backgroundColor: color,
            transform: [{ rotate: '-45deg' }],
          }}
        />
      </View>
    );
  }

  if (name === 'queue') {
    const widths = [0.72, 0.72, 0.5];
    return (
      <View style={{ width: s, height: s }}>
        {widths.map((width, index) => (
          <View
            key={index}
            style={{
              position: 'absolute',
              left: s * 0.14,
              top: s * (0.24 + index * 0.24),
              width: s * width,
              height: stroke,
              borderRadius: cap,
              backgroundColor: color,
            }}
          />
        ))}
      </View>
    );
  }

  if (name === 'lyrics') {
    const lines = [
      { width: 0.68, top: 0.24 },
      { width: 0.5, top: 0.48 },
      { width: 0.62, top: 0.72 },
    ];
    return (
      <View style={{ width: s, height: s }}>
        {lines.map((line, index) => (
          <View
            key={index}
            style={{
              position: 'absolute',
              left: (s - s * line.width) / 2,
              top: s * line.top,
              width: s * line.width,
              height: stroke,
              borderRadius: cap,
              backgroundColor: color,
              opacity: index === 1 ? 0.55 : 1,
            }}
          />
        ))}
      </View>
    );
  }

  if (name === 'timer' || name === 'clock') {
    const d = s * (name === 'timer' ? 0.68 : 0.72);
    const circleTop = name === 'timer' ? s * 0.18 : s * 0.14;
    return (
      <View style={{ width: s, height: s }}>
        {name === 'timer' ? (
          <View
            style={{
              position: 'absolute',
              left: s * 0.38,
              top: s * 0.04,
              width: s * 0.24,
              height: stroke,
              borderRadius: cap,
              backgroundColor: color,
            }}
          />
        ) : null}
        <View
          style={{
            position: 'absolute',
            left: (s - d) / 2,
            top: circleTop,
            width: d,
            height: d,
            borderRadius: d / 2,
            borderWidth: stroke,
            borderColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.5 - stroke / 2,
            top: circleTop + s * 0.12,
            width: stroke,
            height: s * 0.2,
            borderRadius: cap,
            backgroundColor: color,
          }}
        />
        {name === 'clock' ? (
          <View
            style={{
              position: 'absolute',
              left: s * 0.5,
              top: circleTop + d / 2 - stroke / 2,
              width: s * 0.18,
              height: stroke,
              borderRadius: cap,
              backgroundColor: color,
            }}
          />
        ) : null}
      </View>
    );
  }

  if (name === 'repeat' || name === 'repeatOne') {
    return (
      <View style={{ width: s, height: s }}>
        <View
          style={{
            position: 'absolute',
            left: s * 0.16,
            top: s * 0.28,
            width: s * 0.58,
            height: stroke,
            borderRadius: cap,
            backgroundColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.72,
            top: s * 0.24,
            width: 0,
            height: 0,
            borderLeftWidth: s * 0.16,
            borderTopWidth: s * 0.11,
            borderBottomWidth: s * 0.11,
            borderLeftColor: color,
            borderTopColor: 'transparent',
            borderBottomColor: 'transparent',
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.26,
            top: s * 0.72,
            width: s * 0.58,
            height: stroke,
            borderRadius: cap,
            backgroundColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.12,
            top: s * 0.68,
            width: 0,
            height: 0,
            borderRightWidth: s * 0.16,
            borderTopWidth: s * 0.11,
            borderBottomWidth: s * 0.11,
            borderRightColor: color,
            borderTopColor: 'transparent',
            borderBottomColor: 'transparent',
          }}
        />
        {name === 'repeatOne' ? (
          <View
            style={{
              position: 'absolute',
              left: s * 0.43,
              top: s * 0.43,
              width: s * 0.14,
              height: s * 0.14,
              borderRadius: s * 0.07,
              backgroundColor: color,
            }}
          />
        ) : null}
      </View>
    );
  }

  if (name === 'shuffle') {
    return (
      <View style={{ width: s, height: s }}>
        <View
          style={{
            position: 'absolute',
            left: s * 0.14,
            top: s * 0.36,
            width: s * 0.6,
            height: stroke,
            borderRadius: cap,
            backgroundColor: color,
            transform: [{ rotate: '28deg' }],
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.14,
            top: s * 0.52,
            width: s * 0.6,
            height: stroke,
            borderRadius: cap,
            backgroundColor: color,
            transform: [{ rotate: '-28deg' }],
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.74,
            top: s * 0.18,
            width: 0,
            height: 0,
            borderLeftWidth: s * 0.14,
            borderTopWidth: s * 0.1,
            borderBottomWidth: s * 0.1,
            borderLeftColor: color,
            borderTopColor: 'transparent',
            borderBottomColor: 'transparent',
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.74,
            top: s * 0.6,
            width: 0,
            height: 0,
            borderLeftWidth: s * 0.14,
            borderTopWidth: s * 0.1,
            borderBottomWidth: s * 0.1,
            borderLeftColor: color,
            borderTopColor: 'transparent',
            borderBottomColor: 'transparent',
          }}
        />
      </View>
    );
  }

  if (name === 'plus') {
    return (
      <View
        style={{
          width: s,
          height: s,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            position: 'absolute',
            width: s * 0.58,
            height: stroke,
            borderRadius: cap,
            backgroundColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            width: stroke,
            height: s * 0.58,
            borderRadius: cap,
            backgroundColor: color,
          }}
        />
      </View>
    );
  }

  if (name === 'library') {
    const books = [
      { left: 0.14, top: 0.2, width: 0.2, height: 0.64 },
      { left: 0.4, top: 0.12, width: 0.2, height: 0.72 },
      { left: 0.66, top: 0.28, width: 0.2, height: 0.56 },
    ];
    return (
      <View style={{ width: s, height: s }}>
        {books.map((book, index) => (
          <View
            key={index}
            style={{
              position: 'absolute',
              left: s * book.left,
              top: s * book.top,
              width: s * book.width,
              height: s * book.height,
              borderRadius: s * 0.07,
              borderWidth: stroke,
              borderColor: color,
            }}
          />
        ))}
      </View>
    );
  }

  if (name === 'sparkle') {
    return (
      <View
        style={{
          width: s,
          height: s,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            position: 'absolute',
            width: s * 0.18,
            height: s * 0.76,
            borderRadius: cap,
            backgroundColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            width: s * 0.76,
            height: s * 0.18,
            borderRadius: cap,
            backgroundColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            width: s * 0.34,
            height: s * 0.34,
            borderRadius: s * 0.06,
            backgroundColor: color,
            opacity: 0.9,
            transform: [{ rotate: '45deg' }],
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.76,
            top: s * 0.1,
            width: s * 0.1,
            height: s * 0.1,
            borderRadius: s * 0.05,
            backgroundColor: color,
          }}
        />
      </View>
    );
  }

  if (name === 'settings') {
    const rows = [
      { top: 0.24, knobLeft: 0.26 },
      { top: 0.48, knobLeft: 0.56 },
      { top: 0.72, knobLeft: 0.38 },
    ];
    const knob = s * 0.2;
    return (
      <View style={{ width: s, height: s }}>
        {rows.map((row, index) => (
          <React.Fragment key={index}>
            <View
              style={{
                position: 'absolute',
                left: s * 0.14,
                top: s * row.top + knob / 2 - stroke / 2,
                width: s * 0.72,
                height: stroke,
                borderRadius: cap,
                backgroundColor: color,
                opacity: 0.55,
              }}
            />
            <View
              style={{
                position: 'absolute',
                left: s * row.knobLeft,
                top: s * row.top,
                width: knob,
                height: knob,
                borderRadius: knob / 2,
                backgroundColor: color,
              }}
            />
          </React.Fragment>
        ))}
      </View>
    );
  }

  if (name === 'chart') {
    const bars = [
      { left: 0.14, height: 0.34 },
      { left: 0.41, height: 0.56 },
      { left: 0.68, height: 0.44 },
    ];
    return (
      <View style={{ width: s, height: s }}>
        {bars.map((bar, index) => (
          <View
            key={index}
            style={{
              position: 'absolute',
              left: s * bar.left,
              bottom: s * 0.14,
              width: s * 0.18,
              height: s * bar.height,
              borderRadius: s * 0.09,
              backgroundColor: color,
              opacity: index === 1 ? 1 : 0.6,
            }}
          />
        ))}
      </View>
    );
  }

  if (name === 'disc') {
    const d = s * 0.74;
    const center = s * 0.22;
    return (
      <View
        style={{
          width: s,
          height: s,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            position: 'absolute',
            width: d,
            height: d,
            borderRadius: d / 2,
            borderWidth: stroke,
            borderColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            width: center,
            height: center,
            borderRadius: center / 2,
            backgroundColor: color,
          }}
        />
      </View>
    );
  }

  if (name === 'swap') {
    return (
      <View style={{ width: s, height: s }}>
        <View
          style={{
            position: 'absolute',
            left: s * 0.14,
            top: s * 0.3,
            width: s * 0.58,
            height: stroke,
            borderRadius: cap,
            backgroundColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.7,
            top: s * 0.24,
            width: 0,
            height: 0,
            borderLeftWidth: s * 0.15,
            borderTopWidth: s * 0.1,
            borderBottomWidth: s * 0.1,
            borderLeftColor: color,
            borderTopColor: 'transparent',
            borderBottomColor: 'transparent',
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.28,
            top: s * 0.7,
            width: s * 0.58,
            height: stroke,
            borderRadius: cap,
            backgroundColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.13,
            top: s * 0.64,
            width: 0,
            height: 0,
            borderRightWidth: s * 0.15,
            borderTopWidth: s * 0.1,
            borderBottomWidth: s * 0.1,
            borderRightColor: color,
            borderTopColor: 'transparent',
            borderBottomColor: 'transparent',
          }}
        />
      </View>
    );
  }

  if (name === 'play') {
    return (
      <View style={{ width: s, height: s }}>
        <View
          style={{
            position: 'absolute',
            left: s * 0.29,
            top: s * 0.22,
            width: 0,
            height: 0,
            borderTopWidth: s * 0.28,
            borderBottomWidth: s * 0.28,
            borderLeftWidth: s * 0.46,
            borderTopColor: 'transparent',
            borderBottomColor: 'transparent',
            borderLeftColor: color,
            borderRadius: cap,
          }}
        />
      </View>
    );
  }

  if (name === 'file') {
    return (
      <View style={{ width: s, height: s }}>
        <View
          style={{
            position: 'absolute',
            left: s * 0.22,
            top: s * 0.1,
            width: s * 0.56,
            height: s * 0.8,
            borderWidth: stroke,
            borderColor: color,
            borderRadius: s * 0.14,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.36,
            top: s * 0.44,
            width: s * 0.26,
            height: stroke,
            borderRadius: cap,
            backgroundColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.36,
            top: s * 0.6,
            width: s * 0.18,
            height: stroke,
            borderRadius: cap,
            backgroundColor: color,
          }}
        />
      </View>
    );
  }

  if (name === 'link') {
    return (
      <View style={{ width: s, height: s }}>
        <View
          style={{
            position: 'absolute',
            left: s * 0.08,
            top: s * 0.4,
            width: s * 0.42,
            height: s * 0.26,
            borderWidth: stroke,
            borderColor: color,
            borderRadius: s * 0.13,
            transform: [{ rotate: '-45deg' }],
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.48,
            top: s * 0.34,
            width: s * 0.42,
            height: s * 0.26,
            borderWidth: stroke,
            borderColor: color,
            borderRadius: s * 0.13,
            transform: [{ rotate: '-45deg' }],
          }}
        />
      </View>
    );
  }

  if (name === 'repo') {
    return (
      <View style={{ width: s, height: s }}>
        <View
          style={{
            position: 'absolute',
            left: s * 0.18,
            top: s * 0.12,
            width: s * 0.64,
            height: s * 0.76,
            borderWidth: stroke,
            borderColor: color,
            borderRadius: s * 0.14,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.38,
            top: s * 0.12,
            width: stroke,
            height: s * 0.76,
            backgroundColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.52,
            top: s * 0.38,
            width: s * 0.18,
            height: stroke,
            borderRadius: cap,
            backgroundColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.52,
            top: s * 0.54,
            width: s * 0.12,
            height: stroke,
            borderRadius: cap,
            backgroundColor: color,
          }}
        />
      </View>
    );
  }

  if (name === 'folder') {
    return (
      <View style={{ width: s, height: s }}>
        <View
          style={{
            position: 'absolute',
            left: s * 0.14,
            top: s * 0.22,
            width: s * 0.34,
            height: s * 0.18,
            borderRadius: s * 0.08,
            backgroundColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.1,
            top: s * 0.32,
            width: s * 0.8,
            height: s * 0.54,
            borderWidth: stroke,
            borderColor: color,
            borderRadius: s * 0.14,
          }}
        />
      </View>
    );
  }

  if (name === 'trash') {
    return (
      <View style={{ width: s, height: s }}>
        <View
          style={{
            position: 'absolute',
            left: s * 0.39,
            top: s * 0.1,
            width: s * 0.22,
            height: s * 0.14,
            borderWidth: stroke,
            borderBottomWidth: 0,
            borderColor: color,
            borderTopLeftRadius: s * 0.08,
            borderTopRightRadius: s * 0.08,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.2,
            top: s * 0.24,
            width: s * 0.6,
            height: stroke,
            borderRadius: cap,
            backgroundColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.26,
            top: s * 0.34,
            width: s * 0.48,
            height: s * 0.54,
            borderWidth: stroke,
            borderColor: color,
            borderRadius: s * 0.12,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.41,
            top: s * 0.46,
            width: stroke,
            height: s * 0.28,
            borderRadius: cap,
            backgroundColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.59 - stroke,
            top: s * 0.46,
            width: stroke,
            height: s * 0.28,
            borderRadius: cap,
            backgroundColor: color,
          }}
        />
      </View>
    );
  }

  if (name === 'info') {
    return (
      <View style={{ width: s, height: s }}>
        <View
          style={{
            position: 'absolute',
            left: s * 0.1,
            top: s * 0.1,
            width: s * 0.8,
            height: s * 0.8,
            borderWidth: stroke,
            borderColor: color,
            borderRadius: s * 0.4,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.46,
            top: s * 0.28,
            width: s * 0.08,
            height: s * 0.08,
            borderRadius: s * 0.04,
            backgroundColor: color,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.46,
            top: s * 0.44,
            width: s * 0.08,
            height: s * 0.28,
            borderRadius: s * 0.04,
            backgroundColor: color,
          }}
        />
      </View>
    );
  }

  if (name === 'lock') {
    return (
      <View style={{ width: s, height: s }}>
        <View
          style={{
            position: 'absolute',
            left: s * 0.3,
            top: s * 0.12,
            width: s * 0.4,
            height: s * 0.34,
            borderWidth: stroke,
            borderBottomWidth: 0,
            borderColor: color,
            borderTopLeftRadius: s * 0.2,
            borderTopRightRadius: s * 0.2,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.2,
            top: s * 0.42,
            width: s * 0.6,
            height: s * 0.46,
            borderWidth: stroke,
            borderColor: color,
            borderRadius: s * 0.14,
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: s * 0.46,
            top: s * 0.58,
            width: s * 0.08,
            height: s * 0.14,
            borderRadius: s * 0.04,
            backgroundColor: color,
          }}
        />
      </View>
    );
  }

  return <View style={{ width: s, height: s }} />;
}
