import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useState } from 'react';
import { type GestureResponderEvent, Platform, useColorScheme, useWindowDimensions } from 'react-native';

import { reveal } from './reveal';

/**
 * Bahan visual: kaca di depan latar gradien yang diam.
 * Palet: Bluebonnet #1400C3, Warm White #F8F2D8, Blaze Orange #FF4E02.
 * Oranye untuk Kartu Karier dan langkah berikutnya; merah hanya untuk galat.
 * Warna kaca di web diatur di glass.css; `sheet` di sini hanya cadangan untuk native.
 */
const light = {
  desk: '#F8F2D8', sheet: 'rgba(255,253,245,0.88)', solid: '#FFFDF5', sunk: 'rgba(20,0,195,0.06)', ink: '#12063F', soft: '#4A4270', line: 'rgba(20,0,195,0.20)',
  edge: 'rgba(20,0,195,0.38)', pen: '#1400C3', onPen: '#F8F2D8', penWash: 'rgba(20,0,195,0.09)',
  card: '#FF4E02', cardInk: '#1E0600', cardSoft: '#3B0E00', cardLine: 'rgba(30,6,0,0.28)', cardStamp: '#0C0078',
  stamp: '#A3123A', stampWash: 'rgba(163,18,58,0.10)', good: '#075C39', goodWash: 'rgba(7,92,57,0.12)',
  series: ['#3D2BE8', '#E84600', '#0A8F73'],
};
const dark: typeof light = {
  desk: '#0B0066', sheet: 'rgba(32,20,130,0.88)', solid: '#1C1078', sunk: 'rgba(248,242,216,0.09)', ink: '#F8F2D8', soft: '#D6CFE6', line: 'rgba(248,242,216,0.20)',
  edge: 'rgba(248,242,216,0.40)', pen: '#FF7A40', onPen: '#1E0600', penWash: 'rgba(255,122,64,0.16)',
  card: '#FF4E02', cardInk: '#1E0600', cardSoft: '#3B0E00', cardLine: 'rgba(30,6,0,0.28)', cardStamp: '#0C0078',
  stamp: '#FFA3B8', stampWash: 'rgba(255,143,169,0.16)', good: '#74DDAB', goodWash: 'rgba(91,208,154,0.16)',
  series: ['#8480FF', '#F25A12', '#00A888'],
};
export type Palette = typeof light;

export const font = {
  display: 'FamiljenGrotesk_700Bold',
  body: 'InstrumentSans_400Regular',
  medium: 'InstrumentSans_500Medium',
  strong: 'InstrumentSans_600SemiBold',
};
export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 40 };
export const radius = { s: 14, m: 24, pill: 999 };
export const WIDE = 900;
/** Tinggi bilah kaca yang melayang. Halaman menyisakan ruang sebesar ini. */
export const BAR = 60;

const KEY = 'tema';

interface Theme { palette: Palette; isDark: boolean; toggle: (event: GestureResponderEvent) => void }
const ThemeContext = createContext<Theme>({ palette: light, isDark: false, toggle: () => undefined });
export const ThemeProvider = ThemeContext.Provider;

/** Dibaca sekali di akar aplikasi. Mengikuti sistem sampai pengguna memilih sendiri. */
export function useThemeState(): Theme {
  const system = useColorScheme() === 'dark';
  const [choice, setChoice] = useState<string | null>(null);
  useEffect(() => { AsyncStorage.getItem(KEY).then(setChoice).catch(() => undefined); }, []);
  const isDark = choice ? choice === 'dark' : system;
  useEffect(() => {
    if (Platform.OS === 'web') document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  }, [isDark]);
  const toggle = (event: GestureResponderEvent) => {
    const next = isDark ? 'light' : 'dark';
    reveal(() => {
      setChoice(next);
      if (Platform.OS === 'web') document.documentElement.setAttribute('data-theme', next);
    }, event);
    AsyncStorage.setItem(KEY, next).catch(() => undefined);
  };
  return { palette: isDark ? dark : light, isDark, toggle };
}

export function useTheme(): Palette {
  return useContext(ThemeContext).palette;
}

export function useThemeSwitch() {
  const { isDark, toggle } = useContext(ThemeContext);
  return { isDark, toggle };
}

export function useWide(): boolean {
  return useWindowDimensions().width >= WIDE;
}

/** Penanda untuk glass.css, misalnya `mark({ glass: 'panel' })`. Di native tidak berpengaruh. */
export function mark(data: Record<string, string>): object {
  return Platform.OS === 'web' ? { dataSet: data } : {};
}
