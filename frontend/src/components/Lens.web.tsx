import { useEffect, useId, useRef, useState } from 'react';

const BEZEL = 22;
const STRENGTH = 46;

/** Peta pembiasan: di dekat tepi, tiap piksel mengambil gambar dari arah dalam seperti kaca cembung. */
function drawMap(w: number, h: number, r: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - w / 2;
      const py = y + 0.5 - h / 2;
      const qx = Math.abs(px) - (w / 2 - r);
      const qy = Math.abs(py) - (h / 2 - r);
      const cx = Math.max(qx, 0);
      const cy = Math.max(qy, 0);
      const len = Math.hypot(cx, cy);
      const inside = r - (len + Math.min(Math.max(qx, qy), 0));
      const bend = Math.max(0, 1 - inside / BEZEL) ** 2;
      let nx = 0;
      let ny = 0;
      if (len > 0) { nx = (cx / len) * Math.sign(px); ny = (cy / len) * Math.sign(py); } else if (qx > qy) nx = Math.sign(px); else ny = Math.sign(py);
      const i = (y * w + x) * 4;
      img.data[i] = 128 - nx * bend * 127;
      img.data[i + 1] = 128 - ny * bend * 127;
      img.data[i + 2] = 128;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL();
}

/** Hanya Chromium yang menerapkan filter SVG pada backdrop-filter. Browser lain tetap memakai buram biasa. */
const canBend = () => /Chrome\//.test(navigator.userAgent);

export function Lens() {
  const id = `lens${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const ref = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<{ url: string; w: number; h: number } | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !canBend()) return;
    let timer: ReturnType<typeof setTimeout>;
    const watch = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const w = Math.round(el.offsetWidth);
        const h = Math.round(el.offsetHeight);
        if (w && h) setMap({ url: drawMap(w, h, Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, h / 2, w / 2)), w, h });
      }, 80);
    });
    watch.observe(el);
    return () => { clearTimeout(timer); watch.disconnect(); };
  }, []);
  return (
    <>
      <div ref={ref} className="lens" aria-hidden style={map ? { backdropFilter: `blur(10px) url(#${id}) saturate(170%)` } : undefined} />
      {map ? (
        <svg width="0" height="0" aria-hidden style={{ position: 'absolute' }}>
          <filter id={id} x="0" y="0" width={map.w} height={map.h} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feImage href={map.url} x="0" y="0" width={map.w} height={map.h} result="map" preserveAspectRatio="none" />
            <feDisplacementMap in="SourceGraphic" in2="map" scale={STRENGTH} xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </svg>
      ) : null}
    </>
  );
}
