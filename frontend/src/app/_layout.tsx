import '@/theme/glass.css';

import { FamiljenGrotesk_700Bold } from '@expo-google-fonts/familjen-grotesk/700Bold';
import { InstrumentSans_400Regular } from '@expo-google-fonts/instrument-sans/400Regular';
import { InstrumentSans_500Medium } from '@expo-google-fonts/instrument-sans/500Medium';
import { InstrumentSans_600SemiBold } from '@expo-google-fonts/instrument-sans/600SemiBold';
import { useFonts } from 'expo-font';
import { DefaultTheme, Stack, ThemeProvider as NavigationTheme } from 'expo-router';
import Head from 'expo-router/head';
import { StatusBar } from 'expo-status-bar';
import { useSyncExternalStore } from 'react';
import { View } from 'react-native';

import { Backdrop } from '@/components/Backdrop';
import { Shell } from '@/components/Shell';
import { StoreProvider } from '@/lib/store';
import { ThemeProvider, useThemeState } from '@/theme';

// Layar navigasi harus tembus pandang supaya langit di belakangnya terlihat.
const clear = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: 'transparent' } };
const noSubscription = () => () => {};

export default function Layout() {
  const theme = useThemeState();
  const [fontsReady, fontError] = useFonts({ FamiljenGrotesk_700Bold, InstrumentSans_400Regular, InstrumentSans_500Medium, InstrumentSans_600SemiBold });
  // Tema dan ukuran layar baru diketahui di perangkat, jadi HTML statis hanya berisi latar.
  const mounted = useSyncExternalStore(noSubscription, () => true, () => false);

  return (
    <ThemeProvider value={theme}>
      <Head>
        <title>Lamarin</title>
        <meta name="description" content="Unggah CV, temukan lowongan yang cocok, dan lamar sekaligus." />
      </Head>
      {mounted && (fontsReady || fontError) ? (
        <StoreProvider>
          <StatusBar style={theme.isDark ? 'light' : 'dark'} />
          <Backdrop />
          <Shell>
            <NavigationTheme value={clear}>
              <Stack screenOptions={{ headerShown: false, animation: 'none', contentStyle: { backgroundColor: 'transparent' } }} />
            </NavigationTheme>
          </Shell>
        </StoreProvider>
      ) : <View style={{ flex: 1 }} />}
    </ThemeProvider>
  );
}
