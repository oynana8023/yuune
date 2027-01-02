import React, { useEffect } from 'react';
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
import { onStorageWriteFailure } from '../../core/storage';
import { useSettings } from '../../core/settings/SettingsProvider';
import { AmbientBackdrop } from '../../design/components/AmbientBackdrop';
import { BrandLogo } from '../../design/components/BrandLogo';
import { Icon, type IconName } from '../../design/components/Icon';
import { Toast } from '../../design/components/Toast';
import { LiquidDock } from './LiquidDock';
import { radius, space } from '../../design/tokens';
import { useTheme } from '../../design/theme';
import { applyBrandLogo, hideBrandSplash } from '../../native/bridge';
import { CollectionScreen } from '../library/CollectionScreen';
import { LibraryScreen } from '../library/LibraryScreen';
import { MeScreen } from '../me/MeScreen';
import { MusicScreen } from '../music/MusicScreen';
import { LyricPickerScreen } from '../player/LyricPickerScreen';
import { MiniPlayer } from '../player/MiniPlayer';
import { PlayerEnhancements } from '../player/PlayerEnhancements';
import { PlayerScreen } from '../player/PlayerScreen';
import { PluginsScreen } from '../plugins/PluginsScreen';
import { PlaylistScreen } from '../playlist/PlaylistScreen';
import { RecapScreen } from '../recap/RecapScreen';
import { SearchScreen } from '../search/SearchScreen';
import { LinkImportScreen } from '../import/LinkImportScreen';
import { SourceCollectionScreen } from '../search/SourceCollectionScreen';
import { SettingsScreen } from '../settings/SettingsScreen';
import { AboutScreen } from '../settings/AboutScreen';
import { DownloadManagerScreen } from '../download/DownloadManagerScreen';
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
  const { settings, loaded: settingsLoaded } = useSettings();
  const { ready: libraryReady } = useLibrary();
  const { ready: pluginsReady } = usePlugins();
  const { notice, dismissNotice, showNotice } = usePlayer();
  const { exitHint, clearExitHint } = navigation;

  // v0.90.0：持久化写入失败（磁盘满 / IO 异常）时提示用户，避免静默丢数据。
  // 连环写失败只提示一次，10 秒内不重复打扰。
  const lastStorageWarnRef = React.useRef(0);
  useEffect(() => {
    return onStorageWriteFailure(() => {
      const now = Date.now();
      if (now - lastStorageWarnRef.current < 10_000) {
        return;
      }
      lastStorageWarnRef.current = now;
      showNotice('本地数据保存失败：可能是存储空间不足，请检查后重试');
    });
  }, [showNotice]);

  // Logo 设置是唯一事实来源：设置加载完成与每次切换后，把同一份选择同步到原生层，
  // 通知栏小图标（剪影）/ 大图标 / 封面占位与角标会随之刷新。
  const brandLogo = settings.branding.logo;
  const brandLogoPath = settings.branding.customLogoPath;
  useEffect(() => {
    if (!settingsLoaded) {
      return;
    }
    void applyBrandLogo(brandLogo, brandLogoPath);
  }, [settingsLoaded, brandLogo, brandLogoPath]);

  // 播放器通知优先，其次显示主页连按返回的退出提示
  const toastMessage = notice ?? exitHint;
  const dismissToast = () => {
    if (notice) {
      dismissNotice();
    } else if (exitHint) {
      clearExitHint();
    }
  };

  const bootstrapped = settingsLoaded && libraryReady && pluginsReady;

  // 首屏就绪后移除原生冷启动过渡层（显示的是当前 Logo，含自定义图片）
  useEffect(() => {
    if (bootstrapped) {
      void hideBrandSplash();
    }
  }, [bootstrapped]);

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
              shadowColor: colors.shadow,
              shadowOpacity: mode === 'dark' ? 0.5 : 0.18,
            },
          ]}
        >
          <BrandLogo size={84} />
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
    if (route.name === 'lyricPicker') {
      return <LyricPickerScreen />;
    }
    if (route.name === 'linkImport') {
      return <LinkImportScreen />;
    }
    if (route.name === 'search') {
      return <SearchScreen inStack />;
    }
    if (route.name === 'sourceCollection') {
      return <SourceCollectionScreen route={route} />;
    }
    if (route.name === 'settings') {
      return <SettingsScreen />;
    }
    if (route.name === 'about') {
      return <AboutScreen />;
    }
    if (route.name === 'downloadManager') {
      return <DownloadManagerScreen />;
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

  // 横屏导航栏只放品牌与三个入口，收窄到内容所需的最小宽度，
  // 让中间内容区与背景插画拿到尽量多的横向空间
  const sidebarWidth = width >= 1080 ? 148 : width >= 840 ? 136 : 124;

  const sidebar = (
    <View
      style={[
        styles.sidebar,
        {
          width: sidebarWidth,
          // 透明底 + 无分隔线：背景插画贯穿整屏，导航栏不再是一块纯色补丁
          backgroundColor: 'transparent',
          paddingTop: insets.top + space[20],
          paddingBottom: insets.bottom + space[20],
          paddingLeft: insets.left + space[8],
          paddingRight: space[8],
        },
      ]}
    >
      <View style={styles.sidebarBrand}>
        <View style={styles.sidebarLogo}>
          <BrandLogo size={34} />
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
                size={18}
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
  if (
    isLandscape &&
    current?.name !== 'player' &&
    current?.name !== 'search' &&
    current?.name !== 'sourceCollection'
  ) {
    return (
      <View style={[styles.root, { backgroundColor: colors.background }]}>
        <AmbientBackdrop />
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
            message={toastMessage}
            onDismiss={dismissToast}
            bottomOffset={current ? 32 : 108}
          />
        </TrackMenuProvider>
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <AmbientBackdrop />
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
            <LiquidDock />
          </View>
        )}
        <Toast
          message={toastMessage}
          onDismiss={dismissToast}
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
    // 透明导航栏：横屏时与背景插画融为一体（v0.81 起不再是纯色竖条）
  },
  sidebarBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space[4],
    marginBottom: space[20],
  },
  sidebarLogo: {
    width: 34,
    height: 34,
    borderRadius: 9,
    overflow: 'hidden',
    marginRight: space[8],
  },
  sidebarBrandCol: {
    flex: 1,
  },
  sidebarName: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  sidebarLatin: {
    marginTop: 1,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  sidebarNav: {
    gap: space[6],
  },
  sidebarItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[8],
    minHeight: 44,
    paddingHorizontal: space[10],
    borderRadius: radius[16],
  },
  sidebarLabel: {
    fontSize: 14,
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
    width: 84,
    height: 84,
    borderRadius: 22,
    backgroundColor: '#8C4A4A',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space[24],
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 12,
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
