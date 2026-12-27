import { clamp, lerp } from '../core/util.js';
// The edit itself: a list of shots cut from the recording, plus titles, music and settings for the whole video.
// Recording times (a, b) are on the shared replay clock. Everything else is in seconds of finished video.
export const MINLEN = 0.15, SPMIN = 0.05, SPMAX = 4;
export const uid = () => Math.random().toString(36).slice(2, 9);
export const LOOK = { exp: 0, con: 0, sat: 0, warm: 0, vig: 0.3, grain: 0, fade: 0, tint: 0, blur: 1, dof: 0.6 };
export const LOOKS = {
  natural: ['Natural', {}], film: ['Film', { con: 0.25, sat: -0.12, warm: 0.35, grain: 0.35, fade: 0.25, vig: 0.55 }], touge: ['Night blue', { warm: -0.75, tint: -0.45, con: 0.3, sat: -0.05, vig: 0.7 }], golden: ['Golden', { warm: 0.95, exp: 0.12, sat: 0.14, tint: 0.3, vig: 0.4 }],
  tape: ['Old tape', { sat: 0.25, con: -0.2, fade: 0.55, grain: 0.7, warm: -0.15, tint: 0.2, vig: 0.6, blur: 1.4 }], punch: ['Punchy', { con: 0.6, sat: 0.35, exp: 0.05, vig: 0.45 }], mono: ['Black and white', { sat: -1, con: 0.45, grain: 0.3, vig: 0.6 }], bleach: ['Bleached', { sat: -0.55, con: 0.7, exp: 0.12, vig: 0.4 }],
};
export const CURVES = { even: ['Even', null], hit: ['Slow on impact', [1, 1, 0.12, 0.35, 1]], into: ['Into slow motion', [1.4, 1.2, 0.5, 0.2, 0.15]], out: ['Out of slow motion', [0.15, 0.2, 0.5, 1.2, 1.4]], pulse: ['Fast, slow, fast', [2.6, 1.2, 0.25, 1.2, 2.6]], rush: ['Rush the middle', [0.4, 1.6, 3.4, 1.6, 0.4]] };
export const newProject = () => ({ v: 1, name: 'My edit', aspect: '16:9', bars: 0, hud: false, units: true, fadeIn: 0.4, fadeOut: 0.6, sfx: 1, hour: null, weather: null, clips: [], titles: [], marks: [], music: null });
export const newClip = (a, b, cam, o = {}) => ({ id: uid(), a, b, sp: [1, 1, 1, 1, 1], rev: false, hold: 0, car: 0, cam, look: { ...LOOK }, tr: 'cut', trd: 0.5, ...o });
export const newTitle = (at, text = 'Your title') => ({ id: uid(), at, len: 2.5, text, font: 'italic', size: 0.12, x: 0.5, y: 0.8, color: '#ffffff', anim: 'slide', box: false });
const N = 96;
export const speedAt = (c, u) => { const x = clamp(u, 0, 1) * 4, i = Math.min(3, x | 0), f = x - i, s = f * f * (3 - 2 * f); return Math.exp(lerp(Math.log(c.sp[i]), Math.log(c.sp[i + 1]), s)); };
const tables = new WeakMap();
function table(c) { const k = c.sp.join() + '|' + (c.b - c.a); let t = tables.get(c); if (t?.k === k) return t; const d = new Float64Array(N + 1), h = (c.b - c.a) / N; for (let i = 0; i < N; i++) d[i + 1] = d[i] + h / speedAt(c, (i + 0.5) / N); t = { k, d }; tables.set(c, t); return t; }
export const clipLen = c => table(c).d[N] + (c.hold || 0);
export const clipMain = c => table(c).d[N];
export function uAt(c, t) { const { d } = table(c); if (t <= 0) return 0; if (t >= d[N]) return 1; let a = 0, b = N; while (b - a > 1) { const m = (a + b) >> 1; if (d[m] <= t) a = m; else b = m; } return (a + (t - d[a]) / (d[b] - d[a])) / N; }
export const tAtU = (c, u) => { const { d } = table(c), x = clamp(u, 0, 1) * N, i = Math.min(N - 1, x | 0); return lerp(d[i], d[i + 1], x - i); };
export const srcAt = (c, t) => { const u = uAt(c, t); return c.rev ? c.b - (c.b - c.a) * u : c.a + (c.b - c.a) * u; };
export class Edit {
  constructor() { this.p = newProject(); this.undoS = []; this.redoS = []; this.last = JSON.stringify(this.p); }
  get length() { let n = 0; for (const c of this.p.clips) n += clipLen(c); return n; }
  start(id) { let t = 0; for (const c of this.p.clips) { if (c.id === id) return t; t += clipLen(c); } return 0; }
  clip(id) { return this.p.clips.find(c => c.id === id); }
  title(id) { return this.p.titles.find(c => c.id === id); }
  // which shot plays at time t, and which moment of the recording it shows
  at(t) {
    const L = this.p.clips; let t0 = 0; for (let i = 0; i < L.length; i++) { const c = L[i], n = clipLen(c); if (t < t0 + n - 1e-9 || i === L.length - 1) { const lt = clamp(t - t0, 0, n), m = clipMain(c), u = uAt(c, lt), hold = lt >= m - 1e-9; return { i, c, t0, len: n, lt, u, k: n ? lt / n : 0, T: srcAt(c, lt), speed: hold && c.hold ? 0 : speedAt(c, u) * (c.rev ? -1 : 1) }; } t0 += n; } return null;
  }
  // ---- history: every settled change is one step
  commit() { const s = JSON.stringify(this.p); if (s === this.last) return false; this.undoS.push(this.last); if (this.undoS.length > 200) this.undoS.shift(); this.redoS.length = 0; this.last = s; return true; }
  undo() { this.commit(); if (!this.undoS.length) return false; this.redoS.push(this.last); this.last = this.undoS.pop(); this.p = JSON.parse(this.last); return true; }
  redo() { if (this.commit() || !this.redoS.length) return false; this.undoS.push(this.last); this.last = this.redoS.pop(); this.p = JSON.parse(this.last); return true; }
  // ---- cutting
  split(t, viewAt) {
    const q = this.at(t); if (!q || q.lt < MINLEN || q.len - q.lt < MINLEN || q.u >= 1) return null; const c = q.c, u = q.u, T = q.T, l = JSON.parse(JSON.stringify(c)), r = JSON.parse(JSON.stringify(c)); r.id = uid(); r.tr = 'cut';
    if (c.rev) { l.a = T; r.b = T; } else { l.b = T; r.a = T; } l.hold = 0; for (let i = 0; i < 5; i++) { l.sp[i] = speedAt(c, u * i / 4); r.sp[i] = speedAt(c, u + (1 - u) * i / 4); }
    for (const [x, n] of [[l, q.lt], [r, clipMain(c) - q.lt]]) { const k = clipMain(x) / n; x.sp = x.sp.map(v => Math.min(SPMAX, Math.max(SPMIN, v * k))); } // both halves keep the exact length they had
    if (c.cam.kind === 'path' && c.cam.keys?.length && viewAt) { const k = q.k, m = viewAt(c.cam, k); l.cam.keys = [...c.cam.keys.filter(x => x.k < k - 1e-3).map(x => ({ ...x, k: x.k / k })), { ...m, k: 1 }]; r.cam.keys = [{ ...m, k: 0 }, ...c.cam.keys.filter(x => x.k > k + 1e-3).map(x => ({ ...x, k: (x.k - k) / (1 - k) }))]; }
    if (c.cam.spin) r.cam.yaw = (c.cam.yaw || 0) + c.cam.spin * q.lt; this.p.clips.splice(q.i, 1, l, r); return r;
  }
  remove(id) { for (const L of [this.p.clips, this.p.titles]) { const i = L.findIndex(c => c.id === id); if (i >= 0) { L.splice(i, 1); return i; } } return -1; }
  // keep the edit inside what is still recorded. Old laps drop off the tape after four minutes
  fit(t0, t1) { this.p.clips = this.p.clips.filter(c => c.b > t0 + MINLEN && c.a < t1 - MINLEN); for (const c of this.p.clips) { c.a = Math.max(c.a, t0); c.b = Math.min(c.b, t1); } }
}
