import { flushSync } from 'react-dom';
import type { GestureResponderEvent } from 'react-native';

/**
 * Tema baru terbuka sebagai lingkaran dari tombol yang ditekan sampai memenuhi layar.
 * Peramban tanpa View Transitions dan pengguna yang mengurangi gerakan langsung mendapat tema baru.
 */
export function reveal(apply: () => void, event: GestureResponderEvent) {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    apply();
    return;
  }
  // Pusatnya diambil dari tombol, bukan penunjuk, supaya sama bila ditekan lewat keyboard.
  const box = (event.currentTarget as unknown as HTMLElement).getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));

  document.startViewTransition(() => flushSync(apply)).ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: 550, easing: 'cubic-bezier(0.6, 0, 0.2, 1)', pseudoElement: '::view-transition-new(root)' },
    );
  }).catch(() => undefined); // Dilewati, misalnya saat tombol ditekan lagi. Temanya tetap berganti.
}
