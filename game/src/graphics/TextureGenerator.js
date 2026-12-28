import * as THREE from 'three';
import { clamp, lerp, smooth, rng } from '../core/util.js';
// Every texture in the game is synthesised here: tileable height fields become albedo, normal and packed AO/roughness/metal maps.
const cache = new Map(); let SIZE = 512, ANISO = 8;
export function textureConfig({ size, aniso }) { const ch = size !== SIZE; SIZE = size; ANISO = aniso; for (const m of cache.values()) for (const t of Object.values(m)) if (t.isTexture && t.anisotropy !== aniso) { t.anisotropy = aniso; t.needsUpdate = true; } return ch; }
// tileable value noise, lattice period p
function lattice(p, seed) { const r = rng(seed), a = new Float32Array(p * p); for (let i = 0; i < a.length; i++) a[i] = r(); return a; }
function addNoise(out, N, p, amp, seed, ridge) {
  const L = lattice(p, seed);
  for (let y = 0; y < N; y++) {
    const fy = y / N * p, y0 = fy | 0, ty = fy - y0, v = ty * ty * (3 - 2 * ty), r0 = y0 * p, r1 = ((y0 + 1) % p) * p;
    for (let x = 0; x < N; x++) { const fx = x / N * p, x0 = fx | 0, tx = fx - x0, u = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % p;
      let n = lerp(lerp(L[r0 + x0], L[r0 + x1], u), lerp(L[r1 + x0], L[r1 + x1], u), v); if (ridge) n = 1 - Math.abs(n * 2 - 1); out[y * N + x] += (n - 0.5) * amp; }
  }
}
function stones(N, count, rMin, rMax, seed) { // tileable pebble field: height + id
  const h = new Float32Array(N * N), id = new Float32Array(N * N), r = rng(seed);
  for (let i = 0; i < count; i++) {
    const cx = r() * N, cz = r() * N, R = lerp(rMin, rMax, r() * r()) * N / 512, e = 0.65 + r() * 0.35, a = r() * 3.14, c = Math.cos(a), s = Math.sin(a), v = r(), hh = 0.5 + r() * 0.5;
    for (let y = Math.floor(cz - R); y <= cz + R; y++) for (let x = Math.floor(cx - R); x <= cx + R; x++) {
      const dx = x - cx, dy = y - cz, lx = (dx * c + dy * s) / R, ly = (-dx * s + dy * c) / (R * e), d = lx * lx + ly * ly; if (d >= 1) continue;
      const k = ((y % N + N) % N) * N + (x % N + N) % N, q = Math.sqrt(1 - d) * hh; if (q > h[k]) { h[k] = q; id[k] = v; }
    }
  }
  return { h, id };
}
function cracks(N, count, seed) { const m = new Float32Array(N * N), r = rng(seed); for (let i = 0; i < count; i++) { let x = r() * N, y = r() * N, a = r() * 6.28; const L = N * (0.2 + r() * 0.6); for (let j = 0; j < L; j++) { a += (r() - 0.5) * 0.55; x += Math.cos(a); y += Math.sin(a); const k = ((y | 0) % N + N) % N * N + ((x | 0) % N + N) % N; m[k] = 1; if (r() < 0.5) m[(k + 1) % m.length] = 0.7; } } return m; }
const col = h => [(h >> 16) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
// Recipes return {h:Float32Array, px(i)->[r,g,b,rough,metal], bump}
const RECIPES = {
  asphalt(N, old) {
    const a = stones(N, 9000, 2, 6.5, 11), h = a.h, m = new Float32Array(N * N), cr = old ? cracks(N, 16, 5) : new Float32Array(N * N); addNoise(m, N, 4, 0.6, 1); addNoise(m, N, 13, 0.4, 2); addNoise(m, N, 61, 0.3, 3);
    const d1 = col(0x48494c), d2 = col(0x7b7c80), tar = col(0x131315), dust = col(0x6d675d);
    return { h: h.map((v, i) => v * 0.8 - cr[i] * 1.2 + m[i] * 0.25), bump: old ? 2.4 : 1.9, px: i => { let c = mix(d1, d2, clamp(a.id[i] * 0.75 * h[i] + 0.18 + m[i] * 0.35, 0, 1)); if (old) c = mix(c, dust, clamp(0.28 + m[i] * 0.6, 0, 0.6)); if (cr[i] > 0) c = mix(c, tar, 0.8); return [...c, clamp(0.86 - h[i] * 0.12 + m[i] * 0.12, 0.45, 1), 0]; } };
  },
  oldasphalt: N => RECIPES.asphalt(N, true),
  concrete(N, clean) {
    const h = new Float32Array(N * N); addNoise(h, N, 5, 0.5, 21); addNoise(h, N, 17, 0.35, 22); addNoise(h, N, 90, 0.22, 23); const cr = cracks(N, clean ? 0 : 7, 8), st = new Float32Array(N * N); addNoise(st, N, 3, 1, 24); addNoise(st, N, 9, 0.6, 25);
    const a = col(0x8d8b86), b = col(0x6a6863), g = Math.max(2, N / 200 | 0);
    return { h: h.map((v, i) => { const x = i % N, y = i / N | 0; return v - cr[i] * 0.7 - (x < g || y < g ? 1 : 0); }), bump: 1.4, px: i => { let c = mix(a, b, clamp(0.45 + h[i] * 0.7 + st[i] * 0.35, 0, 1)); const x = i % N, y = i / N | 0; if (x < g || y < g) c = c.map(v => v * 0.45); if (cr[i]) c = c.map(v => v * 0.6); return [...c, clamp(0.78 + h[i] * 0.2 - Math.max(0, st[i]) * 0.2, 0.4, 1), 0]; } };
  },
  polished(N) { const r = RECIPES.concrete(N, true), p = r.px; return { h: r.h, bump: 0.35, px: i => { const q = p(i); return [q[0] * 0.78, q[1] * 0.8, q[2] * 0.82, 0.32 + q[3] * 0.12, 0]; } }; },
  gravel(N) { const a = stones(N, 5200, 5, 16, 31), b = col(0x8a8175), c = col(0x504a42), d = col(0xa9a298); return { h: a.h, bump: 5, px: i => { const m = mix(c, a.id[i] > 0.7 ? d : b, a.id[i]); const s = 0.45 + a.h[i] * 0.6; return [m[0] * s, m[1] * s, m[2] * s, 0.95, 0]; } }; },
  dirt(N) { const a = stones(N, 900, 3, 11, 41), h = new Float32Array(N * N); addNoise(h, N, 6, 0.8, 42); addNoise(h, N, 22, 0.5, 43); addNoise(h, N, 80, 0.35, 44); const b = col(0x6b5239), c = col(0x3f2f20), d = col(0x8a7a66); return { h: h.map((v, i) => v + a.h[i] * 0.5), bump: 3.4, px: i => { let m = mix(c, b, clamp(0.5 + h[i], 0, 1)); if (a.h[i] > 0.2) m = mix(m, d, 0.6); return [...m, 0.96, 0]; } }; },
  grass(N) {
    const h = new Float32Array(N * N), t = new Float32Array(N * N), r = rng(51); addNoise(t, N, 5, 0.7, 52); addNoise(t, N, 19, 0.5, 53);
    for (let i = 0; i < 15000 * (N / 512) ** 1.2; i++) { let x = r() * N, y = r() * N, a = r() * 6.28, L = (7 + r() * 13) * N / 512, v = 0.35 + r() * 0.65; for (let j = 0; j < L; j++) { a += (r() - 0.5) * 0.12; x += Math.cos(a); y += Math.sin(a); const k = ((y | 0) % N + N) % N * N + ((x | 0) % N + N) % N, q = v * Math.sin((j + 1) / L * 3.0); if (q > h[k]) h[k] = q; } }
    const a = col(0x2a3a16), b = col(0x5e7530), c = col(0x837b41); return { h, bump: 3.6, px: i => { let m = mix(a, b, clamp(h[i] * 0.95 + t[i] * 0.2, 0, 1)); m = mix(m, c, clamp(t[i] * 0.75 + 0.12, 0, 0.55)); return [...m, 0.92, 0]; } };
  },
  snow(N) { const h = new Float32Array(N * N); addNoise(h, N, 6, 0.8, 61); addNoise(h, N, 25, 0.4, 62); addNoise(h, N, 128, 0.25, 63); return { h, bump: 1.5, px: i => { const v = 0.86 + h[i] * 0.09; return [v * 0.97, v * 0.985, v, 0.75, 0]; } }; },
  rubber(N) { // tread pattern, u across the tread, v around the tyre
    const h = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N, v = y / N, au = Math.abs(u - 0.5); let g = 1; if (Math.abs(au - 0.09) < 0.016 || Math.abs(au - 0.26) < 0.016) g = 0; const sl = (v * 6 + au * 2.2) % 1; if (au > 0.13 && sl < 0.09) g = 0; if (au > 0.36 && (v * 12 + 0.3) % 1 < 0.1) g = 0; h[y * N + x] = g; } addNoise(h, N, 100, 0.12, 71);
    return { h, bump: 5, px: i => { const v = 0.022 + h[i] * 0.024; return [v, v, v * 1.05, 0.82 + (1 - h[i]) * 0.15, 0]; } };
  },
  carbon(N) { const h = new Float32Array(N * N), P = N / 16; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const cx = x / P | 0, cy = y / P | 0, over = ((cx + cy) >> 1) % 2 === 0, f = ((over ? x : y) % P) / P; h[y * N + x] = Math.sin(f * Math.PI) * (over ? 1 : 0.8); } return { h, bump: 1.6, px: i => { const v = 0.018 + h[i] * 0.05; return [v, v, v * 1.08, 0.32 + (1 - h[i]) * 0.2, 0.35]; } }; },
  metal(N) { const h = new Float32Array(N * N), r = rng(81); for (let y = 0; y < N; y++) { const b = r() * 0.5; for (let x = 0; x < N; x++) h[y * N + x] = b; } addNoise(h, N, 32, 0.3, 82); return { h, bump: 0.5, px: i => { const v = 0.55 + h[i] * 0.2; return [v, v, v * 1.02, 0.34 + h[i] * 0.25, 1]; } }; },
  plastic(N) { const a = stones(N, 14000, 1.2, 3, 91); return { h: a.h, bump: 0.7, px: () => [0.035, 0.036, 0.038, 0.62, 0] }; },
  flake(N) { const r = rng(95), a = new Float32Array(N * N); for (let i = 0; i < a.length; i++) a[i] = r(); return { h: a, bump: 0.5, px: () => [1, 1, 1, 0.4, 0] }; },
};
const aniso = t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = ANISO; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
const toS = v => v <= 0 ? 0 : v >= 1 ? 255 : v * 255;
export function maps(name) {
  const small = name === 'carbon' || name === 'flake' || name === 'metal' || name === 'plastic' || name === 'rubber', N = small ? 256 : SIZE, key = name + N; if (cache.has(key)) return cache.get(key);
  const R = RECIPES[name](N), { h, px, bump } = R, al = new Uint8Array(N * N * 4), nm = new Uint8Array(N * N * 4), om = new Uint8Array(N * N * 4), k = bump * N / 512 * 1.0;
  // blurred height for cavity AO
  const bl = blur(h, N, Math.max(1, N / 170 | 0));
  for (let y = 0; y < N; y++) { const yu = ((y + N - 1) % N) * N, yd = ((y + 1) % N) * N, y0 = y * N; for (let x = 0; x < N; x++) {
    const i = y0 + x, j = i * 4, dx = (h[y0 + (x + 1) % N] - h[y0 + (x + N - 1) % N]) * k, dy = (h[yd + x] - h[yu + x]) * k, l = 1 / Math.sqrt(dx * dx + dy * dy + 1), p = px(i);
    al[j] = toS(p[0]); al[j + 1] = toS(p[1]); al[j + 2] = toS(p[2]); al[j + 3] = 255;
    nm[j] = (-dx * l * 0.5 + 0.5) * 255; nm[j + 1] = (-dy * l * 0.5 + 0.5) * 255; nm[j + 2] = (l * 0.5 + 0.5) * 255; nm[j + 3] = 255;
    om[j] = toS(clamp(1 - (bl[i] - h[i]) * 0.9, 0.35, 1)); om[j + 1] = toS(p[3]); om[j + 2] = toS(p[4]); om[j + 3] = toS(clamp(h[i] * 0.5 + 0.5, 0, 1)); // alpha keeps height, used for puddle filling
  } }
  const mk = (d, s) => { const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); if (s) t.colorSpace = THREE.SRGBColorSpace; return aniso(t); };
  const m = { map: mk(al, true), normalMap: mk(nm), orm: mk(om) }; cache.set(key, m); return m;
}
function blur(h, N, r) { const t = new Float32Array(N * N), o = new Float32Array(N * N), w = 2 * r + 1; for (let y = 0; y < N; y++) { let s = 0; for (let x = -r; x <= r; x++) s += h[y * N + (x + N) % N]; for (let x = 0; x < N; x++) { t[y * N + x] = s / w; s += h[y * N + (x + r + 1) % N] - h[y * N + (x - r + N) % N]; } } for (let x = 0; x < N; x++) { let s = 0; for (let y = -r; y <= r; y++) s += t[((y + N) % N) * N + x]; for (let y = 0; y < N; y++) { o[y * N + x] = s / w; s += t[((y + r + 1) % N) * N + x] - t[((y - r + N) % N) * N + x]; } } return o; }
export function disposeSize(size) { for (const [k, m] of cache) if (k.endsWith(size) && !k.match(/carbon|flake|metal|plastic|rubber/)) { Object.values(m).forEach(t => t.dispose()); cache.delete(k); } }
const canvas = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; };
function single(key, w, h, f, o = {}) { if (cache.has(key)) return cache.get(key).map; const t = new THREE.CanvasTexture(canvas(w, h, f)); t.colorSpace = o.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.anisotropy = 4; if (o.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.setScalar(+o.repeat); } cache.set(key, { map: t }); return t; }
export const leafTexture = kind => single('leaf-' + kind, 256, 256, (g, W) => {
  const r = rng(kind === 'pine' ? 3 : kind === 'grass' ? 8 : 5); g.clearRect(0, 0, W, W);
  if (kind === 'grass') { for (let i = 0; i < 46; i++) { const x = 20 + r() * (W - 40), H = 90 + r() * 150, b = (r() - 0.5) * 60; g.fillStyle = `hsl(${68 + r() * 30} ${28 + r() * 22}% ${24 + r() * 22}%)`; g.beginPath(); g.moveTo(x - 4, W); g.quadraticCurveTo(x + b * 0.2, W - H * 0.6, x + b, W - H); g.quadraticCurveTo(x + b * 0.2 + 5, W - H * 0.55, x + 5, W); g.fill(); } return; }
  if (kind === 'pine') { for (let i = 0; i < 40; i++) { const y = i / 40 * W * 0.92 + 6, s = 1 - Math.abs(y / W - 0.5) * 1.3; for (const d of [-1, 1]) for (let j = 0; j < 9; j++) { const x0 = W / 2 + d * j * 14 * s; g.strokeStyle = `hsl(${105 + r() * 35} ${24 + r() * 16}% ${13 + r() * 15}%)`; g.lineWidth = 2.6; g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + d * (12 + r() * 14), y + 10 + r() * 20); g.stroke(); } } return; }
  if (kind === 'palm') { for (let i = 0; i < 50; i++) { const x = i / 50 * W, L = Math.sin(i / 50 * 3.1) * 90 + 12; g.strokeStyle = `hsl(${85 + r() * 20} 40% ${20 + r() * 16}%)`; g.lineWidth = 3; for (const d of [-1, 1]) { g.beginPath(); g.moveTo(x, W / 2); g.lineTo(x + 24, W / 2 + d * L); g.stroke(); } } return; }
  const pink = kind === 'sakura', hue = pink ? [335, 18] : kind === 'maple' ? [70, 45] : [85, 30];
  for (let i = 0; i < 420; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * W * 0.44, x = W / 2 + Math.cos(a) * d, y = W / 2 + Math.sin(a) * d, s = 6 + r() * 9; g.fillStyle = `hsl(${hue[0] + r() * hue[1]} ${30 + r() * 24 + (pink ? 18 : 0)}% ${pink ? 70 + r() * 20 : 17 + r() * 24}%)`; g.save(); g.translate(x, y); g.rotate(r() * 6.28); g.beginPath(); g.ellipse(0, 0, s, s * 0.5, 0, 0, 6.3); g.fill(); g.restore(); }
});
export const smokeTexture = () => single('smoke', 256, 256, (g, W) => {
  const im = g.createImageData(W, W), n = new Float32Array(W * W); addNoise(n, W, 4, 0.9, 7); addNoise(n, W, 9, 0.6, 8); addNoise(n, W, 21, 0.35, 9); addNoise(n, W, 48, 0.2, 10);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const i = y * W + x, d = Math.hypot(x - W / 2, y - W / 2) / (W / 2), a = clamp(smooth(1, 0.15, d) * (0.75 + n[i] * 0.95), 0, 1), v = 205 + n[i] * 60; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = clamp(v, 120, 255); im.data[i * 4 + 3] = a * 255; } g.putImageData(im, 0, 0);
});
export const glowTexture = () => single('glow', 64, 64, (g, W) => { const q = g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2); q.addColorStop(0, '#fff'); q.addColorStop(0.2, 'rgba(255,255,255,.55)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, W, W); });
export const skidTexture = () => single('skid', 64, 64, (g, W) => { for (let x = 0; x < W; x++) { const u = x / W, a = Math.min(1, Math.min(u, 1 - u) * 9) * (Math.abs(u - 0.33) < 0.035 || Math.abs(u - 0.67) < 0.035 ? 0.25 : 0.9); for (let y = 0; y < W; y++) { g.fillStyle = `rgba(255,255,255,${a * (0.75 + Math.random() * 0.25)})`; g.fillRect(x, y, 1, 1); } } });
export const canvasTexture = (w, h, f) => { const t = new THREE.CanvasTexture(canvas(w, h, f)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO; return t; };
export function cabinTex(kind) { // small textures for car cabins and grilles
  if (kind === 'grain') return single('cab-grain', 256, 256, (g, N) => { const r = rng(41), H = new Float32Array(N * N), pts = Array.from({ length: 900 }, () => [r() * N, r() * N]), cell = 16, G = new Map(); pts.forEach(p => { const k = (p[0] / cell | 0) + (p[1] / cell | 0) * 100; (G.get(k) || G.set(k, []).get(k)).push(p); }); const M = N / cell; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let a = 99, b = 99; const cx = x / cell | 0, cy = y / cell | 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) for (const p of G.get((cx + i + M) % M + (cy + j + M) % M * 100) || []) { let dx = Math.abs(p[0] - x), dy = Math.abs(p[1] - y); dx = Math.min(dx, N - dx); dy = Math.min(dy, N - dy); const d = Math.hypot(dx, dy); if (d < a) { b = a; a = d; } else if (d < b) b = d; } H[y * N + x] = Math.min(1, (b - a) / 3.2); } const im = g.createImageData(N, N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const dx = (H[y * N + (x + 1) % N] - H[y * N + (x + N - 1) % N]) * 0.9, dy = (H[(y + 1) % N * N + x] - H[(y + N - 1) % N * N + x]) * 0.9, l = 1 / Math.hypot(dx, dy, 1), i = (y * N + x) * 4; im.data[i] = 127.5 - dx * l * 127; im.data[i + 1] = 127.5 - dy * l * 127; im.data[i + 2] = 127.5 + l * 127; im.data[i + 3] = 255; } g.putImageData(im, 0, 0); }, { linear: true, repeat: 5 });
  if (kind === 'mesh') return single('cab-mesh', 128, 128, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 5; for (let y = -1; y < 5; y++) for (let x = -1; x < 5; x++) { const cx = (x + (y % 2 ? 0.5 : 0)) * 32, cy = y * 32; g.beginPath(); for (let k = 0; k < 7; k++) { const a = k * Math.PI / 3 + Math.PI / 6; g.lineTo(cx + Math.cos(a) * 18.4, cy + Math.sin(a) * 20); } g.stroke(); } }, { repeat: 1 });
  if (kind === 'tyre') return single('tyre-side', 2048, 256, (g, w, h) => { g.fillStyle = '#1d1e1f'; g.fillRect(0, 0, w, h); const r = rng(5); for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '90,90,90'},.10)`; g.fillRect(r() * w, r() * h, 2 + r() * 14, 1); } g.fillStyle = '#2b2c2e'; for (const y of [30, 38, 214, 222]) g.fillRect(0, y, w, 3); for (let x = 0; x < w; x += 8) { g.fillStyle = '#28292b'; g.fillRect(x, 6, 3, 18); } g.fillStyle = '#54575a'; g.textBaseline = 'middle'; g.textAlign = 'center'; g.font = 'italic 700 104px "Saira Condensed","Arial Narrow",sans-serif'; g.fillText('KESTREL', 420, 128); g.fillText('SLIDE R', 1444, 128); g.fillStyle = '#45474a'; g.font = '600 46px "Saira Condensed","Arial Narrow",sans-serif'; g.fillText('245/40 ZR18  97Y', 930, 104); g.fillText('ROTATION', 1880, 128); g.font = '500 28px "Saira Condensed","Arial Narrow",sans-serif'; g.fillText('TREADWEAR 200  TRACTION A', 930, 152); }, { repeat: 1 });
  if (kind === 'wood') return single('cab-wood', 512, 128, (g, w, h) => { g.fillStyle = '#5b3319'; g.fillRect(0, 0, w, h); const r = rng(77); for (let i = 0; i < 150; i++) { const y = r() * h, a = 3 + r() * 9; g.strokeStyle = `rgba(${r() < 0.6 ? '32,14,5' : '150,92,48'},${0.12 + r() * 0.3})`; g.lineWidth = 0.6 + r() * 2.4; g.beginPath(); for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x * 0.0245 + i) * a + Math.sin(x * 0.0491 + i * 2) * 3); g.stroke(); } }, { repeat: 1 });
  if (kind === 'weave') return single('cab-weave', 128, 128, (g, w) => { g.fillStyle = '#8a8a8a'; g.fillRect(0, 0, w, w); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const v = (x + y) % 2 ? 205 : 130; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x * 8 + 1, y * 8 + 1, 6, 6); } }, { repeat: 6 });
  return single('cab-screen', 512, 256, (g, w, h) => { g.fillStyle = '#0a0f14'; g.fillRect(0, 0, w, h); g.fillStyle = '#13202b'; g.fillRect(0, 0, 330, h); g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#2c4456'; for (const [lw, p] of [[7, [[0, 60], [120, 90], [330, 40]]], [7, [[60, 256], [90, 150], [120, 90], [170, 0]]], [5, [[0, 190], [90, 150], [210, 170], [330, 140]]], [5, [[210, 256], [210, 170], [250, 0]]]]) { g.lineWidth = lw; g.beginPath(); p.forEach(q => g.lineTo(...q)); g.stroke(); } g.strokeStyle = '#ff7a3c'; g.lineWidth = 8; g.beginPath(); [[60, 256], [90, 150], [210, 170], [250, 0]].forEach(q => g.lineTo(...q)); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(90, 132); g.lineTo(104, 168); g.lineTo(90, 158); g.lineTo(76, 168); g.fill(); g.fillStyle = '#e8edf0'; g.font = '600 46px "Saira Condensed","Arial Narrow",sans-serif'; g.fillText('21°', 356, 62); g.font = '500 24px "Saira Condensed","Arial Narrow",sans-serif'; g.fillStyle = '#93a4b0'; g.fillText('Radio 98.4', 356, 118); g.fillStyle = '#22313d'; g.fillRect(356, 136, 130, 6); g.fillStyle = '#ff7a3c'; g.fillRect(356, 136, 74, 6); g.fillStyle = '#e8edf0'; for (const [x, d] of [[372, -1], [462, 1]]) { g.beginPath(); g.moveTo(x - 9 * d, 178); g.lineTo(x + 9 * d, 192); g.lineTo(x - 9 * d, 206); g.fill(); } g.fillRect(410, 178, 7, 28); g.fillRect(424, 178, 7, 28); });
}
