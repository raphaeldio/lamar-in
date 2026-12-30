import { useEffect, useRef } from 'react';

import { scene } from '@/lib/scene';
import { useThemeSwitch } from '@/theme';

const VERTEX = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';

/**
 * Langit, matahari, dan lipatan cahaya. Baris terakhir menjaga kontras teks: di tema terang
 * latar tidak pernah lebih gelap dari FLOOR, di tema gelap tidak pernah lebih terang dari CEIL.
 */
const FRAGMENT = `
precision highp float;
uniform vec2 R, M;
uniform float T, L, D, P;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
}
float luma(vec3 c){ return dot(pow(c, vec3(2.2)), vec3(.2126, .7152, .0722)); }

void main(){
  vec2 uv = gl_FragCoord.xy / R;
  float a = R.x / R.y;
  vec2 p = vec2(uv.x * a, uv.y);
  vec2 sun = vec2((.14 + .72 * L) * a, .16 + .62 * sin(L * 1.5708));
  sun += (M - .5) * vec2(.03, .02);
  float r = mix(.13, .19, smoothstep(.5, 1.4, a));

  // Gelombang cahaya saat satu tahap selesai
  vec2 away = p - sun;
  float dist = length(away);
  float wave = P < 1. ? exp(-pow((dist - P * 1.9) * 9., 2.)) * (1. - P) : 0.;
  p -= normalize(away + 1e-4) * wave * .05;
  dist = length(p - sun);

  float n = noise(p * 1.6 + T * .05);
  float h = clamp(uv.y + (n - .5) * .22, 0., 1.);

  vec3 day = mix(mix(vec3(1., .87, .80), vec3(1., .93, .82), L), mix(vec3(.86, .87, 1.), vec3(.86, .93, 1.), L), smoothstep(0., .5, h));
  day = mix(day, mix(vec3(.70, .76, 1.), vec3(.62, .80, 1.), L), smoothstep(.35, 1.1, h));
  vec3 night = mix(mix(vec3(.24, .09, .23), vec3(.30, .13, .22), L), vec3(.09, .11, .28), smoothstep(0., .55, h));
  night = mix(night, vec3(.02, .035, .11), smoothstep(.4, 1.05, h));
  vec3 col = mix(day, night, D);

  // Matahari: tepi tajam supaya terlihat jelas saat diburamkan kaca
  float px = 1.5 / R.y;
  float up = clamp((p.y - sun.y) / r * .5 + .5, 0., 1.);
  vec3 discDay = mix(vec3(1., .66, .62), vec3(1., .86, .36), up);
  vec3 discNight = mix(vec3(.62, .14, .30), vec3(.78, .30, .17), up);
  col = mix(col, mix(vec3(1., .84, .62), vec3(.55, .17, .26), D), exp(-max(dist - r, 0.) * mix(4.5, 3.6, D)) * mix(.75, .6, D));
  col = mix(col, mix(discDay, discNight, D), smoothstep(px, -px, dist - r));

  // Lipatan cahaya di depan matahari
  for (int i = 0; i < 3; i++) {
    float f = float(i);
    float x = p.x * (1.1 + f * .35);
    float crest = .47 - f * .16 + L * .03
      + .055 * sin(x * 2.1 + T * (.16 + f * .05) + f * 1.9)
      + .035 * sin(x * 4.3 - T * .11 + f * 4.1)
      + (noise(vec2(x * 1.5 + f * 7., T * .06)) - .5) * .09;
    crest += .05 * exp(-pow((uv.x - M.x) * 5., 2.)) * (M.y - .5);
    float d = crest - uv.y;
    float body = smoothstep(-px, px, d);
    vec3 tint = mix(mix(vec3(.80, .85, 1.), vec3(1., .86, .84), f / 2.), mix(vec3(.10, .13, .36), vec3(.30, .10, .26), f / 2.), D);
    col = mix(col, tint, body * (.30 + .34 * exp(-d * 9.)));
    // Tepi lipatan tipis, menyala di dekat matahari dan memudar menjauhinya
    float near = exp(-pow(dist / mix(.42, .5, D), 2.));
    float edge = exp(-abs(d) * 420.) + .22 * exp(-abs(d) * 90.);
    col += mix(vec3(.34, .32, .28), mix(vec3(.16, .17, .34), vec3(.42, .20, .22), near), D) * edge * (.28 + .9 * near);
  }
  col += wave * mix(vec3(.25, .2, .1), vec3(.35, .22, .25), D);
  col += (hash(gl_FragCoord.xy + fract(T)) - .5) * .012;
  col = clamp(col, 0., 1.);

  float l = luma(col);
  float FLOOR = .56, CEIL = .08;
  vec3 lit = l < FLOOR ? mix(col, vec3(1.), clamp((pow(FLOOR, .4545) - pow(l, .4545)) / (1. - pow(l, .4545)), 0., 1.)) : col;
  vec3 dim = l > CEIL ? col * pow(CEIL / l, .4545) : col;
  gl_FragColor = vec4(mix(lit, dim, D), 1.);
}`;

function program(gl: WebGLRenderingContext): WebGLProgram | null {
  const p = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
}

/** Kilau kaca dan kemiringan kartu mengikuti penunjuk. Satu pendengar untuk semua elemen. */
function followPointer(pointer: { x: number; y: number }, calm: boolean) {
  let queued = false;
  let at: PointerEvent;
  const apply = () => {
    queued = false;
    pointer.x = at.clientX / innerWidth;
    pointer.y = 1 - at.clientY / innerHeight;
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

export function Backdrop() {
  const ref = useRef<HTMLCanvasElement>(null);
  const { isDark } = useThemeSwitch();
  const dark = useRef(isDark);
  useEffect(() => { dark.current = isDark; }, [isDark]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const pointer = { x: 0.5, y: 0.5 };
    const unfollow = followPointer(pointer, calm);
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
    const prog = gl && program(gl);
    if (!gl || !prog) return unfollow; // Tanpa WebGL, gradien CSS di belakang kanvas yang tampil.
    canvas.style.opacity = '1';
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    const u = Object.fromEntries(['R', 'M', 'T', 'L', 'D', 'P'].map((k) => [k, gl.getUniformLocation(prog, k)]));

    const now = { level: scene.level, dark: dark.current ? 1 : 0, speed: 1, x: 0.5, y: 0.5, time: 40, pulse: 1, seen: scene.pulses };
    let frame = 0;
    let last = performance.now();
    let slow = 0;
    let scale = 1;
    let drawn = '';
    const tick = (ms: number) => {
      frame = requestAnimationFrame(tick);
      const gap = ms - last;
      if (gap < 30) return; // Sekitar 30 bingkai per detik sudah halus untuk gerak selambat ini.
      last = ms;
      const dt = Math.min(gap, 100) / 1000;
      // Perangkat lambat: turunkan ketajaman latar, bukan kelancaran aplikasi.
      slow = gap > 55 && gap < 400 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 40 && scale > 0.4) { scale *= 0.7; slow = 0; }
      const ease = calm ? 1 : 1 - Math.exp(-dt * 1.6);
      now.level += (scene.level - now.level) * ease;
      now.dark += ((dark.current ? 1 : 0) - now.dark) * (calm ? 1 : 1 - Math.exp(-dt * 4));
      now.speed += (1 + scene.energy * 5 - now.speed) * ease;
      now.x += (pointer.x - now.x) * ease;
      now.y += (pointer.y - now.y) * ease;
      if (now.seen !== scene.pulses) { now.seen = scene.pulses; now.pulse = calm ? 1 : 0; }
      now.pulse = Math.min(1, now.pulse + dt / 1.8);
      if (!calm) now.time += dt * now.speed;

      const w = Math.round(innerWidth * scale);
      const h = Math.round(innerHeight * scale);
      const key = `${w} ${h} ${now.level} ${now.dark}`;
      if (calm && key === drawn) return;
      drawn = key;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
      gl.uniform2f(u.R, w, h);
      gl.uniform2f(u.M, calm ? 0.5 : now.x, calm ? 0.5 : now.y);
      gl.uniform1f(u.T, now.time);
      gl.uniform1f(u.L, now.level);
      gl.uniform1f(u.D, now.dark);
      gl.uniform1f(u.P, now.pulse);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); unfollow(); };
  }, []);

  return (
    <div aria-hidden style={{ position: 'fixed', inset: 0, pointerEvents: 'none', background: isDark ? 'linear-gradient(#060a1c,#171c47 55%,#3d1a3a)' : 'linear-gradient(#b4c6ff,#dde1ff 55%,#ffe2d2)' }}>
      <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block', opacity: 0, transition: 'opacity .8s' }} />
    </div>
  );
}
