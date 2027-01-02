import React from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DownloadProvider } from './src/core/download/DownloadProvider';
import { LibraryProvider } from './src/core/library/LibraryProvider';
import { PerformanceTierProvider } from './src/core/performance/PerformanceTier';
import { PlayerProvider } from './src/core/player/PlayerProvider';
import { PluginProvider } from './src/core/plugins/PluginProvider';
import { SettingsProvider } from './src/core/settings/SettingsProvider';
import { UpdateProvider } from './src/core/update/UpdateProvider';
import { ErrorBoundaryRoot } from './src/design/components/ErrorBoundary';
import { ThemeProvider, useTheme } from './src/design/theme';
import { NavigationProvider } from './src/features/navigation/NavigationProvider';
import { RootNavigator } from './src/features/navigation/RootNavigator';

function AppShell() {
  const { mode } = useTheme();
  return (
    <>
      <StatusBar
        barStyle={mode === 'dark' ? 'light-content' : 'dark-content'}
      />
      <PerformanceTierProvider>
        <PluginProvider>
          <LibraryProvider>
            <PlayerProvider>
              <DownloadProvider>
                <NavigationProvider>
                  <RootNavigator />
                </NavigationProvider>
              </DownloadProvider>
            </PlayerProvider>
          </LibraryProvider>
        </PluginProvider>
      </PerformanceTierProvider>
    </>
  );
}

function App() {
  return (
    <SafeAreaProvider>
      <ErrorBoundaryRoot>
        <SettingsProvider>
          <UpdateProvider>
            <ThemeProvider>
              <AppShell />
            </ThemeProvider>
          </UpdateProvider>
        </SettingsProvider>
      </ErrorBoundaryRoot>
    </SafeAreaProvider>
  );
}

export default App;
