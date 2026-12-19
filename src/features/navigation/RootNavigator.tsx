import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLibrary } from '../../core/library/LibraryProvider';
import { usePlayer } from '../../core/player/PlayerProvider';
import { usePlugins } from '../../core/plugins/PluginProvider';
import { useSettings } from '../../core/settings/SettingsProvider';
import { AmbientBackdrop } from '../../design/components/AmbientBackdrop';
import { Icon, type IconName } from '../../design/components/Icon';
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

const TABS: { key: TabName; label: string; icon: IconName }[] = [
  { key: 'music', label: '音乐', icon: 'music' },
  { key: 'search', label: '搜索', icon: 'search' },
  { key: 'me', label: '我的', icon: 'user' },
];

export function RootNavigator() {
  const { colors, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;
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
        <AmbientBackdrop />
        <View
          style={[
            styles.splashLogo,
            {
              backgroundColor: colors.accentSoft,
              borderColor: colors.border,
            },
          ]}
        >
          <Icon name="music" size={30} color={colors.accent} />
        </View>
        <Text style={[styles.splashName, { color: colors.text }]}>予音</Text>
        <Text style={[styles.splashLatin, { color: colors.accent }]}>
          YUUNE
        </Text>
        <View style={[styles.splashRule, { backgroundColor: colors.accent }]} />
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

  const sidebarWidth = width >= 1080 ? 236 : width >= 840 ? 208 : 176;

  const sidebar = (
    <View
      style={[
        styles.sidebar,
        {
          width: sidebarWidth,
          backgroundColor: colors.surface,
          borderRightColor: colors.border,
          paddingTop: insets.top + space[20],
          paddingBottom: insets.bottom + space[20],
          paddingLeft: insets.left + space[12],
          paddingRight: space[12],
        },
      ]}
    >
      <View style={styles.sidebarBrand}>
        <View
          style={[
            styles.sidebarLogo,
            { backgroundColor: colors.accentSoft, borderColor: colors.border },
          ]}
        >
          <Icon name="music" size={20} color={colors.accent} />
        </View>
        <View style={styles.sidebarBrandCol}>
          <Text style={[styles.sidebarName, { color: colors.text }]}>予音</Text>
          <Text style={[styles.sidebarLatin, { color: colors.accent }]}>
            YUUNE
          </Text>
        </View>
      </View>
      <View style={styles.sidebarNav}>
        {TABS.map(item => {
          const active = tab === item.key;
          return (
            <Pressable
              key={item.key}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: active }}
              onPress={() => navigation.setTab(item.key)}
              style={({ pressed }) => [
                styles.sidebarItem,
                {
                  backgroundColor: active
                    ? colors.accentSoft
                    : pressed
                    ? colors.surfaceAlt
                    : 'transparent',
                },
              ]}
            >
              <Icon
                name={item.icon}
                size={20}
                color={active ? colors.accent : colors.textMuted}
              />
              <Text
                style={[
                  styles.sidebarLabel,
                  {
                    color: active ? colors.accent : colors.textMuted,
                    fontWeight: active ? '700' : '500',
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
  );

  // 横屏独立界面：左侧固定导航栏 + 右侧页面展示区，播放页仍由独立横屏系统全屏接管
  if (isLandscape && current?.name !== 'player') {
    return (
      <View style={[styles.root, { backgroundColor: colors.background }]}>
        <PlayerEnhancements />
        <TrackMenuProvider>
          <View style={[styles.root, styles.landscapeRoot]}>
            {sidebar}
            <View
              style={[
                styles.root,
                {
                  paddingRight: insets.right,
                  paddingBottom: insets.bottom,
                },
              ]}
            >
              <View style={styles.root}>
                {current ? renderRoute(current) : renderTab()}
              </View>
              {!current ? (
                <View style={styles.landscapeMini}>
                  <MiniPlayer />
                </View>
              ) : null}
            </View>
          </View>
          <Toast
            message={notice}
            onDismiss={dismissNotice}
            bottomOffset={current ? 32 : 108}
          />
        </TrackMenuProvider>
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <PlayerEnhancements />
      <TrackMenuProvider>
        {current ? (
          current.name === 'player' ? (
            renderRoute(current)
          ) : (
            <View style={styles.root}>{renderRoute(current)}</View>
          )
        ) : (
          <View style={styles.root}>
            <View style={styles.root}>{renderTab()}</View>
            <View style={styles.miniWrap}>
              <MiniPlayer />
            </View>
            <View
              style={[
                styles.tabBarWrap,
                {
                  paddingBottom: insets.bottom > 0 ? insets.bottom : space[12],
                },
              ]}
            >
              <View
                style={[
                  styles.tabBar,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    shadowColor: colors.shadow,
                    shadowOpacity: mode === 'dark' ? 0.5 : 0.14,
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
                      style={({ pressed }) => [
                        styles.tabItem,
                        {
                          backgroundColor: active
                            ? colors.accentSoft
                            : 'transparent',
                          transform: [{ scale: pressed ? 0.95 : 1 }],
                        },
                      ]}
                    >
                      <Icon
                        name={item.icon}
                        size={20}
                        color={active ? colors.accent : colors.textMuted}
                      />
                      <Text
                        style={[
                          styles.tabLabel,
                          {
                            color: active ? colors.accent : colors.textMuted,
                            fontWeight: active ? '700' : '500',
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
          </View>
        )}
        <Toast
          message={notice}
          onDismiss={dismissNotice}
          bottomOffset={current ? (current.name === 'player' ? 48 : 32) : 140}
        />
      </TrackMenuProvider>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  landscapeRoot: {
    flexDirection: 'row',
  },
  sidebar: {
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  sidebarBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space[8],
    marginBottom: space[24],
  },
  sidebarLogo: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: space[10],
  },
  sidebarBrandCol: {
    flex: 1,
  },
  sidebarName: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 2,
  },
  sidebarLatin: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 2,
  },
  sidebarNav: {
    gap: space[8],
  },
  sidebarItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[12],
    minHeight: 50,
    paddingHorizontal: space[14],
    borderRadius: radius[18],
  },
  sidebarLabel: {
    fontSize: 15,
    letterSpacing: 0.4,
  },
  landscapeMini: {
    paddingBottom: space[8],
  },
  miniWrap: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  splash: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splashLogo: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space[24],
  },
  splashName: {
    fontSize: 38,
    fontWeight: '800',
    letterSpacing: 8,
  },
  splashLatin: {
    marginTop: space[4],
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 8,
  },
  splashRule: {
    width: 28,
    height: 3,
    marginVertical: space[20],
    borderRadius: radius.full,
  },
  splashSlogan: {
    fontSize: 15,
    letterSpacing: 1,
  },
  tabBarWrap: {
    alignItems: 'center',
    paddingHorizontal: space[20],
    paddingTop: space[8],
  },
  tabBar: {
    flexDirection: 'row',
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space[6],
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  tabItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[6],
    minHeight: 46,
    borderRadius: radius.full,
  },
  tabLabel: {
    fontSize: 12,
    letterSpacing: 0.6,
  },
});
