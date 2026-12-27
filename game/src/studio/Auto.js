import { clamp } from '../core/util.js';
import { newClip, newTitle } from './Edit.js';
import { makeRig } from './Rigs.js';
// Reads the recording: how fast, how sideways, and where the crashes were.
export function analyse(rec) {
  const n = rec.n, t = new Float64Array(n), ang = new Float32Array(n), sp = new Float32Array(n); for (let i = 0; i < n; i++) { const r = rec.at(i); t[i] = r[0]; sp[i] = Math.hypot(r[8], r[10]); ang[i] = sp[i] > 3 && r[15] >= 0 ? clamp(Math.abs(r[16]) * 57.3, 0, 90) : 0; }
  const hits = []; for (const e of rec.fx) if (e.k === 'play' && e.a[0] === 'hit' && e.t >= rec.t0) { const l = hits.at(-1); if (l && e.t - l.t < 1.2) { if (e.a[1] > l.v) { l.v = e.a[1]; l.t = e.t; } } else hits.push({ t: e.t, v: e.a[1] }); } return { n, t, ang, sp, hits, max: Math.max(20, ...sp) };
}
// picks the best moments and films them from changing angles, with crashes in slow motion
export function autoEdit(rec, { length = 24, car = '' } = {}) {
  const A = analyse(rec), W = 3.4, t0 = rec.t0 + 0.2, t1 = rec.t1 - 0.2, cand = []; for (let a = t0; a < t1 - 1; a += 0.5) { const b = Math.min(t1, a + W); let s = 0, n = 0; for (let i = rec.find(a); i < A.n && A.t[i] < b; i++) { s += Math.min(A.ang[i], 55) / 55 * Math.min(1, A.sp[i] / 12) + A.sp[i] / A.max * 0.35; n++; } if (n) cand.push({ a, b, s: s / n, hit: null }); }
  for (const h of A.hits) if (h.v > 0.3) cand.push({ a: Math.max(t0, h.t - 1.5), b: Math.min(t1, h.t + 1.9), s: 1.2 + h.v, hit: h }); cand.sort((x, y) => y.s - x.s); const out = [], want = Math.max(3, Math.round(length / W)); let crashes = 0; for (const c of cand) { if (out.length >= want) break; if (c.b - c.a < 1.2 || c.s < 0.06 || c.hit && crashes >= 3) continue; if (out.some(o => c.a < o.b - 0.05 && c.b > o.a + 0.05)) continue; if (c.hit) crashes++; out.push(c); }
  out.sort((x, y) => x.a - y.a); const cyc = ['trackside', 'low', 'side', 'trackside', 'drone', 'front', 'orbit', 'chase', 'wheel'], clips = []; let k = 0;
  for (const o of out) { if (o.hit) { const u = clamp((o.hit.t - o.a) / (o.b - o.a), 0.2, 0.8), near = Math.round(u * 4); const c = newClip(o.a, o.b, makeRig(crashes % 2 ? 'orbit' : 'side')); c.sp = [1, 1, 1, 1, 1].map((_, i) => i === near ? 0.16 : Math.abs(i - near) === 1 ? 0.45 : 1); clips.push(c); crashes++; } else clips.push(newClip(o.a, o.b, makeRig(cyc[k++ % cyc.length]))); }
  clips.forEach((c, i) => { if (i && Math.abs(clips[i - 1].b - c.a) < 0.05 && c.cam.kind === 'follow' && clips[i - 1].cam.kind === 'follow') { c.tr = 'move'; c.trd = 0.7; } }); const titles = car && clips.length ? [{ ...newTitle(0.5, car), len: 2.4, size: 0.13, y: 0.78 }] : []; return { clips, titles };
}
