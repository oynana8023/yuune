import { useMemo } from 'react';
import { StyleSheet, Text, useColorScheme, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  palette,
  radius,
  space,
  type ThemeColors,
  type ThemeMode,
} from '../../design/tokens';

const createStyles = (colors: ThemeColors, top: number, bottom: number) =>
  StyleSheet.create({
    root: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingTop: top + space[24],
      paddingBottom: bottom + space[24],
      backgroundColor: colors.background,
    },
    card: {
      width: '100%',
      maxWidth: 360,
      alignItems: 'center',
      paddingVertical: space[32],
      paddingHorizontal: space[24],
      borderRadius: radius[24],
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    name: {
      fontSize: 40,
      fontWeight: '600',
      letterSpacing: 8,
      color: colors.text,
    },
    latin: {
      marginTop: space[4],
      fontSize: 12,
      fontWeight: '500',
      letterSpacing: 6,
      color: colors.textMuted,
    },
    accent: {
      width: 24,
      height: 3,
      marginVertical: space[20],
      borderRadius: radius.full,
      backgroundColor: colors.accent,
    },
    slogan: {
      fontSize: 15,
      letterSpacing: 1,
      color: colors.text,
    },
    version: {
      marginTop: space[24],
      fontSize: 12,
      letterSpacing: 1,
      color: colors.textMuted,
    },
  });

export function HomeScreen() {
  const mode: ThemeMode = useColorScheme() === 'dark' ? 'dark' : 'light';
  const colors = palette[mode];
  const insets = useSafeAreaInsets();
  const styles = useMemo(
    () => createStyles(colors, insets.top, insets.bottom),
    [colors, insets.top, insets.bottom],
  );

  return (
    <View style={styles.root}>
      <View style={styles.card}>
        <Text style={styles.name}>予音</Text>
        <Text style={styles.latin}>YUUNE</Text>
        <View style={styles.accent} />
        <Text style={styles.slogan}>你喜欢音乐，我喜欢你~</Text>
      </View>
      <Text style={styles.version}>0.0.1 · M0 工程骨架</Text>
    </View>
  );
}
