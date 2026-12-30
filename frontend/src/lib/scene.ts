import { useEffect } from 'react';

/** Keadaan latar. Dibaca langsung oleh gambar latar tiap bingkai, jadi tidak memicu render React. */
export const scene = { level: 0.2, energy: 0, pulses: 0 };

/** Matahari berdiri di `level` (0 fajar, 1 siang). Naik satu tahap memancarkan satu gelombang cahaya. */
export function useScene(level: number, energy = 0) {
  useEffect(() => {
    if (level > scene.level + 0.01) scene.pulses += 1;
    scene.level = level;
    scene.energy = energy;
  }, [level, energy]);
}
