import { View } from 'react-native';

import { useTheme } from '@/theme';

/** Cadangan native: warna polos. Langit hidup ada di Backdrop.web.tsx. */
export function Backdrop() {
  return <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: useTheme().desk }} />;
}
