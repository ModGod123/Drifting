import { rng, hashStr, clamp, lerp, smooth, noise2, fbm } from '../core/util.js';
import { ENVS, envBase } from './Environments.js';
import { surfIndex } from '../vehicle/TireModel.js';
import { nextRoadId, SPACING } from './RoadSpline.js';
// Endless layout generator. Corners are clothoid-in / arc / clothoid-out splines, chosen from a seeded stream.
// Each lap reseeds the stream, so corner order, radii, elevation and straights are all new, while the road itself never breaks.
export const STYLES = {
  touge:    { name: 'Mountain touge',     env: 'touge',      p: { width: 8.5, cornerFreq: 0.85, radius: 32, straight: 45, elevation: 1, banking: 0.35, hairpin: 0.32, sbend: 0.45, sweeper: 0.2, difficulty: 0.6 } },
  industrial:{ name: 'Industrial course', env: 'industrial', p: { width: 14, cornerFreq: 0.8, radius: 30, straight: 50, elevation: 0, banking: 0, hairpin: 0.25, sbend: 0.4, sweeper: 0.2, difficulty: 0.5 } },
  coast:    { name: 'Coastal road',       env: 'coast',      p: { width: 10, cornerFreq: 0.65, radius: 60, straight: 80, elevation: 0.6, banking: 0.3, hairpin: 0.06, sbend: 0.35, sweeper: 0.6, difficulty: 0.35 } },
  technical:{ name: 'Technical circuit',  env: 'circuit',    p: { width: 12, cornerFreq: 0.9, radius: 26, straight: 40, elevation: 0.2, banking: 0.2, hairpin: 0.35, sbend: 0.55, sweeper: 0.15, difficulty: 0.7 } },
  urban:    { name: 'Urban course',       env: 'city',       p: { width: 13, cornerFreq: 0.7, radius: 22, straight: 90, elevation: 0, banking: 0, hairpin: 0.08, sbend: 0.2, sweeper: 0.1, difficulty: 0.6 } },
  speed:    { name: 'High-speed circuit', env: 'circuit',    p: { width: 16, cornerFreq: 0.55, radius: 95, straight: 150, elevation: 0.3, banking: 0.6, hairpin: 0.04, sbend: 0.25, sweeper: 0.75, difficulty: 0.3 } },
  mixed:    { name: 'Random mix',         env: 'touge',      p: { width: 11, cornerFreq: 0.75, radius: 45, straight: 70, elevation: 0.6, banking: 0.4, hairpin: 0.2, sbend: 0.4, sweeper: 0.4, difficulty: 0.5 } },
};
export const GEN_PARAMS = [
  ['lapLength', 'Lap length', 600, 8000, 100, 'm'], ['width', 'Road width', 6, 26, 0.5, 'm'], ['cornerFreq', 'Corner frequency', 0.1, 1, 0.05, ''], ['radius', 'Corner radius', 14, 160, 2, 'm'], ['dirBias', 'Corner direction', -1, 1, 0.1, ''], ['difficulty', 'Corner difficulty', 0, 1, 0.05, ''],
  ['straight', 'Straight length', 15, 400, 5, 'm'], ['elevation', 'Elevation', 0, 2, 0.05, '×'], ['banking', 'Banking', 0, 1, 0.05, ''], ['hairpin', 'Hairpins', 0, 1, 0.02, ''], ['sbend', 'S-bends', 0, 1, 0.05, ''], ['sweeper', 'Sweepers', 0, 1, 0.05, ''], ['random', 'Randomness', 0, 1, 0.05, ''], ['scenery', 'Scenery density', 0, 2, 0.1, '×'],
];
export const defaultGen = (style = 'touge') => ({ style, env: STYLES[style].env, seed: 'KAZE-001', lapLength: 2000, dirBias: 0, random: 0.5, scenery: 1, surface: ENVS[STYLES[style].env].surf, ...STYLES[style].p });
export function sanitizeGen(g) {
  const o = { ...defaultGen(STYLES[g?.style] ? g.style : 'touge'), ...(g || {}) };
  if (!STYLES[o.style]) o.style = 'touge'; if (!ENVS[o.env] || ENVS[o.env].hidden || o.env === 'garage') o.env = STYLES[o.style].env; o.seed = String(o.seed || 'KAZE-001').slice(0, 40);
  for (const [k, , a, b] of GEN_PARAMS) { const v = +o[k]; o[k] = Number.isFinite(v) ? clamp(v, a, b) : defaultGen(o.style)[k]; }
  if (surfIndex(o.surface) === 0 && o.surface !== 'asphalt') o.surface = ENVS[o.env].surf;
  return o;
}
export const randomSeed = () => { const A = ['KAZE', 'TSUKI', 'YAMA', 'ONI', 'RAIN', 'NEON', 'KITSUNE', 'AKINA', 'DUSK', 'ZERO', 'HANA', 'IRON']; return A[Math.random() * A.length | 0] + '-' + Math.random().toString(36).slice(2, 6).toUpperCase(); };

export class ProceduralGenerator {
  constructor(params) {
    this.P = params; this.E = ENVS[params.env]; this.rid = nextRoadId(); this.surf = surfIndex(params.surface || this.E.surf);
    this.x = 0; this.z = 0; this.h = 0; this.grade = 0; this.k = 0; this.lap = 1; this.lapStart = 0; this.s = 0; this.lastDir = 1; this.live = []; this.queue = []; this.bankNow = 0;
    this.y = envBase(params.env, 0, 0, params.elevation); this.laps = []; this.features = []; this.last = null; this.pending = [];
    this.startLap(1); this.emitStraight(60);
  }
  startLap(n) {
    const P = this.P; this.lap = n; this.lapStart = this.s; this.R = rng(hashStr(P.seed + '#' + n)); const R = this.R, j = (v, a) => v * (1 + (R() * 2 - 1) * a * (0.35 + P.random));
    // each lap has its own character on top of the player's settings
    this.L = { radius: j(P.radius, 0.45), straight: j(P.straight, 0.6), hairpin: clamp(j(P.hairpin, 0.8), 0, 1), sbend: clamp(j(P.sbend, 0.7), 0, 1), sweeper: clamp(j(P.sweeper, 0.7), 0, 1), freq: clamp(j(P.cornerFreq, 0.25), 0.05, 1), width: P.width * (1 + (R() - 0.5) * 0.24 * P.random), phase: R() * 1000, dir: clamp(P.dirBias + (R() - 0.5) * 0.5 * P.random, -1, 1) };
    this.laps.push({ n, s: this.s });
    this.heading = P.env === 'coast' ? 0 : (noise2(n * 0.7 + hashStr(P.seed) % 97, 3) - 0.5) * 1.6;
  }
  // Curvature profile builders: arrays of k per sample
  arc(radius, angle, dir) {
    const kk = dir / radius, D = this.P.difficulty, ease = clamp(radius * lerp(0.55, 0.22, D), 8, 45), len = Math.max(ease * 1.02, radius * angle);
    const n1 = Math.round(ease / SPACING), mid = Math.max(1, Math.round((len - ease) / SPACING)), out = [];
    for (let i = 0; i < n1; i++) out.push(kk * smooth(0, 1, (i + 0.5) / n1)); for (let i = 0; i < mid; i++) out.push(kk); for (let i = 0; i < n1; i++) out.push(kk * smooth(1, 0, (i + 0.5) / n1));
    return out;
  }
  straight(len) { return new Array(Math.max(2, Math.round(len / SPACING))).fill(0); }
  propose() {
    const R = this.R, L = this.L, P = this.P, city = P.env === 'city', rel = wrap(this.h - this.heading), v = 1 + (R() - 0.5) * (0.5 + P.random);
    if (R() > L.freq) return ['straight', this.straight(L.straight * (0.6 + R() * 1.4))];
    let dir = R() < 0.5 + L.dir * 0.45 ? 1 : -1; if (R() < 0.45) dir = -this.lastDir;
    if (Math.abs(rel) > 0.55 && R() < smooth(0.4, 1.7, Math.abs(rel)) + 0.15) dir = -Math.sign(rel);
    const tot = L.hairpin * 0.7 + L.sbend + L.sweeper + 0.7; let t = R() * tot; const D = P.difficulty, w = L.width;
    if ((t -= L.hairpin * 0.7) < 0) { const d = Math.abs(rel) > 0.35 ? -Math.sign(rel) : dir; return ['hairpin', [...this.straight(10 + R() * 20), ...this.arc(Math.max(w * 0.9 + 3, L.radius * lerp(0.55, 0.36, D) * v), 2.35 + R() * 0.6, d)], d]; }
    if ((t -= L.sbend) < 0) { const r = Math.max(w * 1.1, L.radius * 0.85 * v), a = lerp(0.7, 1.35, R()), n = R() < 0.35 + D * 0.3 ? 3 : 2; let o = [], d = dir; for (let i = 0; i < n; i++) { o = o.concat(this.arc(r * (0.85 + R() * 0.4), a * (i === 0 ? 0.7 : 1), d)); d = -d; } return ['s-bend', o, -d]; }
    if ((t -= L.sweeper) < 0) return ['sweeper', this.arc(L.radius * (1.9 + R() * 1.3), 0.6 + R() * 0.9, dir), dir];
    if (city) return ['corner', [...this.straight(12), ...this.arc(Math.max(w * 1.05, L.radius * v), Math.PI / 2, dir)], dir];
    const a = 0.7 + R() * (0.9 + D * 0.4); const c = this.arc(Math.max(w, L.radius * v), a, dir); if (R() < D * 0.4) c.push(...this.arc(Math.max(w, L.radius * v * 0.7), 0.5, dir)); // decreasing radius
    return ['corner', c, dir];
  }
  trace(ks) { let { x, z, h } = this; const o = []; for (const k of ks) { h += k * SPACING; x += Math.sin(h) * SPACING; z += Math.cos(h) * SPACING; o.push([x, z, h]); } return o; }
  // closest approach to any live road or to itself; Infinity when nothing is near
  clearance(path) {
    const need = this.P.width + 9, skip = Math.ceil(need * 1.6 / SPACING), L = this.live, end = L.length - skip; let m = 1e9;
    for (let i = 3; i < path.length; i += 4) { const [x, z] = path[i]; for (let j = 0; j < end; j += 3) { const dx = x - L[j].x, dz = z - L[j].z; m = Math.min(m, dx * dx + dz * dz); } }
    for (let i = 0; i < path.length; i += 6) for (let j = i + skip * 2; j < path.length; j += 6) { const dx = path[i][0] - path[j][0], dz = path[i][1] - path[j][1]; m = Math.min(m, dx * dx + dz * dz); }
    m = Math.sqrt(m); const e = path[path.length - 1], rel = Math.abs(wrap(e[2] - this.heading)); const top = this.P.env === 'coast' ? 0.95 : 2.05; if (rel > top) m = Math.min(m, need) - (rel - top) * 90;
    // keep an escape route: the space straight ahead of the exit must be open too
    for (let d = 10; d < 50; d += 10) { const x = e[0] + Math.sin(e[2]) * d, z = e[1] + Math.cos(e[2]) * d; for (let j = 0; j < end; j += 4) { const q = Math.hypot(x - L[j].x, z - L[j].z); if (q < need) m = Math.min(m, q + d * 0.3); } }
    if (this.P.env === 'coast') { const land = Math.min(...path.filter((_, i) => i % 5 === 0).map(p => shore(p[0], p[1]))); if (land < 14) m = Math.min(m, need * clamp(0.9 - (14 - land) * 0.005, 0.6, 0.9)); if (land > 130) m = Math.min(m, need * clamp(0.99 - (land - 130) * 0.002, 0.65, 0.99)); }
    return m - need;
  }
  plan() {
    if (this.P.env === 'coast') this.heading = clamp((50 - shore(this.x, this.z)) / 70, -0.9, 0.9);
    let el = null, best = -1e9;
    for (let i = 0; i < 70; i++) { const c = this.propose(), q = this.clearance(this.trace(c[1])); if (q >= 0) { el = c; break; } if (q > best) { best = q; el = c; } if (i > 14) { const rel = wrap(this.heading - this.h), d = (Math.sign(rel) || 1) * (this.P.env !== 'coast' && this.R() < 0.3 ? -1 : 1), f = ['corner', this.arc(Math.max(this.P.width, this.P.radius * (0.5 + this.R() * 2.4)), clamp(Math.abs(rel) * (0.4 + this.R() * 0.9), 0.2, 2.2), d), d], qf = this.clearance(this.trace(f[1])); if (qf > best) { best = qf; el = f; } if (qf >= 0) break; } }
    if (el[2]) this.lastDir = el[2];
    this.features.push({ type: el[0], s: this.s, lap: this.lap, dir: el[2] || 0, r: el[2] ? 1 / Math.max(...el[1].map(Math.abs)) : 0 });
    if (this.features.length > 400) this.features.splice(0, 200);
    if (el[2]) { const add = this.R() > this.L.freq * 0.7 ? this.straight(this.L.straight * (0.25 + this.R() * 0.6)) : this.straight(8), full = [...el[1], ...add]; if (this.clearance(this.trace(full)) >= 0) return full; }
    return el[1];
  }
  emitStraight(len) { this.queue.push(...this.straight(len)); }
  next() { // advance one sample
    if (this.s - this.lapStart >= this.P.lapLength && !this.queue.length) { this.startLap(this.lap + 1); this.queue.push(...this.straight(24)); }
    if (!this.queue.length) this.queue.push(...this.plan());
    const P = this.P, k = this.queue.shift(); this.h += k * SPACING; this.x += Math.sin(this.h) * SPACING; this.z += Math.cos(this.h) * SPACING; this.s += SPACING;
    const E = P.elevation, maxG = clamp(0.085 * E, 0, 0.14);
    if (E > 0) { // the road seeks the terrain ahead within a gradient limit, with lap-specific undulation
      const ax = this.x + Math.sin(this.h) * 25, az = this.z + Math.cos(this.h) * 25, tgt = envBase(P.env, ax, az, E) + (noise2(this.s / 130 + this.L.phase, 7) - 0.5) * 14 * E, want = clamp((tgt - this.y) / 45, -maxG, maxG);
      this.grade += clamp(want - this.grade, -0.0032, 0.0032);
    } else this.grade += clamp(-this.grade, -0.003, 0.003);
    this.y += this.grade * SPACING;
    const bk = clamp(k * 9, -1, 1) * 0.17 * P.banking; this.bankNow += clamp(bk - this.bankNow, -0.012, 0.012);
    const wide = this.L.width * (1 + Math.min(0.22, Math.abs(k) * 4)); this.hw = lerp(this.hw ?? wide / 2, wide / 2, 0.12);
    const en = this.E.barrier, far = envBase(P.env, this.x + Math.cos(this.h) * 16, this.z - Math.sin(this.h) * 16, E) - this.y, farR = envBase(P.env, this.x - Math.cos(this.h) * 16, this.z + Math.sin(this.h) * 16, E) - this.y;
    const s = { x: this.x, y: this.y, z: this.z, hw: this.hw, sl: -this.bankNow, surf: this.surf, grip: 1, rough: 0, wet: 0, bl: en && (far < -1 || k < -0.012) ? en : 0, br: en && (farR < -1 || k > 0.012) ? en : 0, sh: this.E.sh, rid: this.rid, mark: this.E.mark, bridge: false, s: this.s, lap: this.lap, k,
      tx: Math.sin(this.h), tz: Math.cos(this.h), gy: this.grade, prev: this.last, next: null, gate: this.s - this.lapStart < SPACING * 1.5 && this.lap > 1 };
    s.nx = s.tz; s.nz = -s.tx; if (this.last) this.last.next = s; this.last = s; this.live.push(s); return s;
  }
  drop(n) { const o = this.live.splice(0, n); if (this.live[0]) this.live[0].prev = null; return o; }
}
const shore = (x, z) => x + 40 - (fbm(z / 260 + 5, 3.3, 2) - 0.5) * 90; // metres inland, matches the coast terrain
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
