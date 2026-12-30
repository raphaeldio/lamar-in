import { usePathname } from 'expo-router';

/** Di tengah alur, ruang bawah layar dipakai tombol langkah berikutnya, bukan dok navigasi. */
export function useInFlow(): boolean {
  const path = usePathname();
  return path === '/sesi' || path === '/simulator' || path === '/kenalan';
}
