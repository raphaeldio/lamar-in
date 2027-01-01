import { Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Ruang dari tepi bawah layar sampai sisi atas bilah alamat Safari yang melayang (iOS 26). */
const SAFARI_BAR = 88;
/** Saat bilah Safari punya tempat sendiri, tinggi halaman iPhone paling banyak sekitar 1,85 kali lebarnya. */
const FULL_HEIGHT = 1.95;

/**
 * Batas aman, ditambah bilah alamat Safari iPhone. Bilah itu melayang di atas halaman
 * tetapi tidak dilaporkan lewat safe-area-inset, jadi dikenali dari halaman yang setinggi layar.
 */
export function useInsets() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const covered = Platform.OS === 'web' && typeof window !== 'undefined'
    && /iPhone/.test(navigator.userAgent)
    && !window.matchMedia('(display-mode: standalone)').matches
    && height / width > FULL_HEIGHT;
  return covered ? { ...insets, bottom: Math.max(insets.bottom, SAFARI_BAR) } : insets;
}
