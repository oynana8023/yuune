import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLibrary } from '../../core/library/LibraryProvider';
import { usePlayer } from '../../core/player/PlayerProvider';
import { usePlugins } from '../../core/plugins/PluginProvider';
import { useSettings } from '../../core/settings/SettingsProvider';
import { Toast } from '../../design/components/Toast';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { CollectionScreen } from '../library/CollectionScreen';
import { LibraryScreen } from '../library/LibraryScreen';
import { MeScreen } from '../me/MeScreen';
import { MusicScreen } from '../music/MusicScreen';
import { MiniPlayer } from '../player/MiniPlayer';
import { PlayerEnhancements } from '../player/PlayerEnhancements';
import { PlayerScreen } from '../player/PlayerScreen';
import { PluginsScreen } from '../plugins/PluginsScreen';
import { PlaylistScreen } from '../playlist/PlaylistScreen';
import { RecapScreen } from '../recap/RecapScreen';
import { SearchScreen } from '../search/SearchScreen';
import { SettingsScreen } from '../settings/SettingsScreen';
import { TrackMenuProvider } from '../track/TrackMenuProvider';
import { useNavigation, type Route, type TabName } from './NavigationProvider';

const TABS: { key: TabName; label: string }[] = [
  { key: 'music', label: '音乐' },
  { key: 'search', label: '搜索' },
  { key: 'me', label: '我的' },
];

export function RootNavigator() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { loaded: settingsLoaded } = useSettings();
  const { ready: libraryReady } = useLibrary();
  const { ready: pluginsReady } = usePlugins();
  const { notice, dismissNotice } = usePlayer();

  const bootstrapped = settingsLoaded && libraryReady && pluginsReady;

  if (!bootstrapped) {
    return (
      <View
        style={[
          styles.splash,
          {
            backgroundColor: colors.background,
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
          },
        ]}
      >
        <Text style={[styles.splashName, { color: colors.text }]}>予音</Text>
        <Text style={[styles.splashLatin, { color: colors.textMuted }]}>
          YUUNE
        </Text>
        <View
          style={[styles.splashRule, { backgroundColor: colors.accent }]}
        />
        <Text style={[styles.splashSlogan, { color: colors.text }]}>
          你喜欢音乐，我喜欢你~
        </Text>
      </View>
    );
  }

  const tab = navigation.tab;
  const current = navigation.current;

  const renderRoute = (route: Route) => {
    if (route.name === 'library') {
      return <LibraryScreen />;
    }
    if (route.name === 'player') {
      return <PlayerScreen />;
    }
    if (route.name === 'settings') {
      return <SettingsScreen />;
    }
    if (route.name === 'plugins') {
      return <PluginsScreen />;
    }
    if (route.name === 'recap') {
      return <RecapScreen />;
    }
    if (route.name === 'playlist') {
      return <PlaylistScreen playlistId={route.playlistId} />;
    }
    return <CollectionScreen kind={route.kind} value={route.value} />;
  };

  const renderTab = () => {
    if (tab === 'search') {
      return <SearchScreen />;
    }
    if (tab === 'me') {
      return <MeScreen />;
    }
    return <MusicScreen />;
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <PlayerEnhancements />
      <TrackMenuProvider>
        {current ? (
          renderRoute(current)
        ) : (
          <View style={styles.root}>
            <View style={styles.root}>{renderTab()}</View>
            <MiniPlayer />
            <View
              style={[
                styles.tabBar,
                {
                  backgroundColor: colors.background,
                  borderTopColor: colors.border,
                  paddingBottom: insets.bottom > 0 ? insets.bottom : space[8],
                },
              ]}
            >
              {TABS.map(item => {
                const active = tab === item.key;
                return (
                  <Pressable
                    key={item.key}
                    accessibilityRole="button"
                    accessibilityLabel={item.label}
                    accessibilityState={{ selected: active }}
                    onPress={() => navigation.setTab(item.key)}
                    style={styles.tabItem}
                  >
                    <View
                      style={[
                        styles.tabDot,
                        {
                          backgroundColor: active
                            ? colors.accent
                            : 'transparent',
                        },
                      ]}
                    />
                    <Text
                      style={[
                        styles.tabLabel,
                        {
                          color: active ? colors.text : colors.textMuted,
                          fontWeight: active ? '600' : '400',
                        },
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}
        <Toast
          message={notice}
          onDismiss={dismissNotice}
          bottomOffset={
            current ? (current.name === 'player' ? 48 : 32) : 128
          }
        />
      </TrackMenuProvider>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  splash: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splashName: {
    fontSize: 40,
    fontWeight: '600',
    letterSpacing: 8,
  },
  splashLatin: {
    marginTop: space[4],
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 6,
  },
  splashRule: {
    width: 24,
    height: 3,
    marginVertical: space[20],
    borderRadius: radius.full,
  },
  splashSlogan: {
    fontSize: 15,
    letterSpacing: 1,
  },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: space[8],
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
  },
  tabDot: {
    width: 4,
    height: 4,
    borderRadius: radius.full,
    marginBottom: space[4],
  },
  tabLabel: {
    fontSize: 12,
    letterSpacing: 1,
  },
});
