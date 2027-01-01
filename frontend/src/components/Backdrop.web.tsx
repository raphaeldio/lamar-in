import { useEffect } from 'react';

/** Kilau kaca dan kemiringan kartu mengikuti penunjuk. Satu pendengar untuk semua elemen. */
function followPointer() {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let queued = false;
  let at: PointerEvent;
  const apply = () => {
    queued = false;
    document.querySelectorAll<HTMLElement>('[data-glass]').forEach((el) => {
      const b = el.getBoundingClientRect();
      if (b.bottom < -200 || b.top > innerHeight + 200) return;
      el.style.setProperty('--mx', `${at.clientX - b.left}px`);
      el.style.setProperty('--my', `${at.clientY - b.top}px`);
    });
    if (calm) return;
    document.querySelectorAll<HTMLElement>('[data-tilt]').forEach((el) => {
      const b = el.getBoundingClientRect();
      const x = Math.max(-1, Math.min(1, (at.clientX - b.left - b.width / 2) / Math.max(b.width, 320)));
      const y = Math.max(-1, Math.min(1, (at.clientY - b.top - b.height / 2) / Math.max(b.height, 320)));
      el.style.setProperty('--ry', `${x * 9}deg`);
      el.style.setProperty('--rx', `${y * -7}deg`);
      el.style.setProperty('--foil', `${50 + x * 50}%`);
    });
  };
  const move = (e: PointerEvent) => {
    at = e;
    if (!queued) { queued = true; requestAnimationFrame(apply); }
  };
  addEventListener('pointermove', move, { passive: true });
  return () => removeEventListener('pointermove', move);
}

/** Latar diam: gradien lembut dari glass.css, tanpa gerak dan tanpa WebGL. */
export function Backdrop() {
  useEffect(followPointer, []);
  return <div aria-hidden className="backdrop" />;
}
