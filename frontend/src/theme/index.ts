import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useState } from 'react';
import { Platform, useColorScheme, useWindowDimensions } from 'react-native';

/**
 * Bahan visual: kaca di depan langit. Matahari di latar naik mengikuti kemajuan lamaran.
 * Kuning hanya untuk Kartu Karier, merah hanya untuk cap dan galat.
 * Warna kaca di web diatur di glass.css; `sheet` di sini hanya cadangan untuk native.
 */
const light = {
  desk: '#DCE4FB', sheet: 'rgba(255,255,255,0.82)', solid: '#FFFFFF', sunk: 'rgba(28,44,102,0.07)', ink: '#101B36', soft: '#3F4A66', line: 'rgba(28,44,102,0.16)',
  pen: '#1F3FD1', onPen: '#FFFFFF', penWash: 'rgba(31,63,209,0.10)',
  card: '#FFD84D', cardInk: '#2B2300', cardSoft: '#4F4100', cardLine: 'rgba(43,35,0,0.20)',
  stamp: '#A3123A', stampWash: 'rgba(163,18,58,0.10)', good: '#075C39', goodWash: 'rgba(7,92,57,0.12)',
  series: ['#257de0', '#f47230', '#00b894'],
};
const dark: typeof light = {
  desk: '#0A0F22', sheet: 'rgba(30,40,72,0.86)', solid: '#1A2342', sunk: 'rgba(255,255,255,0.08)', ink: '#F3F6FD', soft: '#C6D0E6', line: 'rgba(255,255,255,0.16)',
  pen: '#B4C2FF', onPen: '#0B1230', penWash: 'rgba(157,176,255,0.16)',
  card: '#F2C93A', cardInk: '#241D00', cardSoft: '#4A3C00', cardLine: 'rgba(36,29,0,0.22)',
  stamp: '#FFA3B8', stampWash: 'rgba(255,143,169,0.16)', good: '#74DDAB', goodWash: 'rgba(91,208,154,0.16)',
  series: ['#338ced', '#e76624', '#00a888'],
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

interface Theme { palette: Palette; isDark: boolean; toggle: () => void }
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
  const toggle = () => {
    const next = isDark ? 'light' : 'dark';
    setChoice(next);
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
