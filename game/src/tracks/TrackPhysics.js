import { STEP } from '../vehicle/VehiclePhysics.js';
import { clamp, lerp, smooth } from '../core/util.js';
import { ENVS } from './Environments.js';
import { surfIndex, SURFACES } from '../vehicle/TireModel.js';
// Analytic collision world: road samples, flat pads, terrain, barriers and props in spatial hashes.
// Meshes are built from the same ground() function, so what you see is what the tyres feel.
const CELL = 12, REACH = 48, key = (i, j) => i * 73856093 ^ j * 19349663;
const BAR = 0.55;
export class TrackPhysics {
  constructor() { this.cells = new Map(); this.pads = []; this.solids = new Map(); this.env = 'touge'; this.elev = 1; this.wet = 0; this.puddles = 0; this.count = 0; this.snow = 0; this.cones = []; this.city = null; this.movers = []; }
  reset(env, elev = 1) { this.city = null; this.movers = []; this.cells.clear(); this.solids.clear(); this.pads = []; this.cones = []; this.env = env; this.elev = elev; this.count = 0; const E = ENVS[env]; this.gs = surfIndex(E.ground); this.ss = surfIndex(E.shoulder); this.base = E.base; }
  addSamples(S) {
    for (const s of S) {
      const r = REACH + s.hw, i0 = Math.floor((s.x - r) / CELL), i1 = Math.floor((s.x + r) / CELL), j0 = Math.floor((s.z - r) / CELL), j1 = Math.floor((s.z + r) / CELL);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const dx = Math.max(0, Math.abs((i + 0.5) * CELL - s.x) - CELL / 2), dz = Math.max(0, Math.abs((j + 0.5) * CELL - s.z) - CELL / 2);
        if (dx * dx + dz * dz > r * r) continue;
        const k = key(i, j); let c = this.cells.get(k); if (!c) this.cells.set(k, c = []); c.push(s);
      }
    }
    this.count += S.length;
  }
  removeSamples(set) { // streaming clean-up
    for (const [k, c] of this.cells) { const f = c.filter(s => !set.has(s)); if (!f.length) this.cells.delete(k); else if (f.length !== c.length) this.cells.set(k, f); }
    this.count -= set.size;
  }
  addPad(p) { p.c = Math.cos(p.r); p.sn = Math.sin(p.r); p.si = surfIndex(p.surf); this.pads.push(p); }
  addSolid(o) { // {x,z,y0,y1,r} or {hx,hz,a}
    const R = o.r || Math.hypot(o.hx, o.hz); o.R = R;
    for (let i = Math.floor((o.x - R) / 20); i <= Math.floor((o.x + R) / 20); i++) for (let j = Math.floor((o.z - R) / 20); j <= Math.floor((o.z + R) / 20); j++) { const k = key(i, j); let c = this.solids.get(k); if (!c) this.solids.set(k, c = []); c.push(o); }
  }
  removeSolids(owner) { for (const [k, c] of this.solids) { const f = c.filter(o => o.owner !== owner); if (f.length) this.solids.set(k, f); else this.solids.delete(k); } }
  solidsAt(x, z) { return this.solids.get(key(Math.floor(x / 20), Math.floor(z / 20))); }
  // nearest road centre line; returns {s,lat,t,edge} reused object
  nearest(x, z, y, out = _near, maxDy = 6) {
    const c = this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); out.s = null; const town = this.city && (y == null || Math.abs(y) < Math.min(maxDy, 4)) && this.city.near(x, z, _town); if (!c) return town ? Object.assign(out, _town) : null;
    let best = town ? _town.lat * _town.lat * 0.98 + (y == null ? 0 : y * y * 4) : 1e9, bs = null;
    for (const s of c) { const dx = x - s.x, dz = z - s.z, d = dx * dx + dz * dz; if (d < best && (y == null || Math.abs(s.y - y) < maxDy)) { best = d; bs = s; } }
    if (!bs) return town ? Object.assign(out, _town) : null; project(bs, x, z, out); const d = Math.sqrt(best) - 1.2; if (d > Math.abs(out.lat)) out.lat = (out.lat < 0 ? -1 : 1) * d; return out; // a clipped sample list can hide the true perpendicular
  }
  edge(x, z) { if (this.city?.inside(x, z, -9)) return -1; // clearance to the closest hard surface, used by scenery placement
    let e = 1e9; const c = this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (c) for (const s of c) { const d = Math.hypot(x - s.x, z - s.z) - s.hw; if (d < e) e = d; }
    for (const p of this.pads) e = Math.min(e, padEdge(p, x, z));
    return e;
  }
  terrain(x, z, sink = 0) {
    if (this.city) { if (sink ? this.city.inside(x, z, 12) : this.city.inside(x, z)) return sink ? -1.2 : this.city.floor(x, z, _fl).h; }
    const c = this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    const base = this.base(x, z, this.elev);
    let h = base, e = 1e9;
    if (c) {
      let best = 1e9, bs = null, sw = 0, sy = 0;
      for (const s of c) {
        if (s.bridge) continue;
        const dx = x - s.x, dz = z - s.z, d = dx * dx + dz * dz;
        const w = 1 / (d * d + 1); sw += w; sy += w * s.y;
        if (d < best) { best = d; bs = s; }
      }
      if (bs) {
        const n = project(bs, x, z, _n2); e = Math.max(Math.abs(n.lat), Math.sqrt(best) - 1.2) - n.hw - bs.sh;
        const lat = clamp(n.lat, -n.hw, n.hw), he = n.y + lat * n.sl - 0.04;
        const far = lerp(sy / sw, base, smooth(5, 34, e));
        h = lerp(he, far, smooth(0, 6, e));
      }
    }
    for (const p of this.pads) { if (p.y > 1.5) continue; const pe = padEdge(p, x, z); if (pe < 30) { h = lerp(p.y - 0.03, h, smooth(0, 26, pe)); e = Math.min(e, pe); } }
    if (sink && e < sink) h -= 0.12 + 0.3 * smooth(sink, 0, e);
    return h;
  }
  hard(x, z, y) { // highest paved surface at or below the reference height
    let H = -1e9; const c = this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); _h.s = null; _h.pad = null; _h.sh = false;
    if (c) {
      R.length = 0;
      for (const s of c) {
        const dx = x - s.x, dz = z - s.z, d = dx * dx + dz * dz, reach = s.hw + s.sh + 2.2;
        if (d > reach * reach || s.y > y + 2.4 + s.hw * Math.abs(s.sl) || s.y < y - 14) continue;
        let r = null; for (const q of R) if (q.rid === s.rid && Math.abs(q.s.y - s.y) < 3) { r = q; break; }
        if (!r) R.push({ rid: s.rid, s, d }); else if (d < r.d) { r.d = d; r.s = s; }
      }
      let W = 0, hh = 0, top = -1e9, main = null, mw = 0;
      for (const r of R) { const n = project(r.s, x, z, {}); r.n = n; r.e = Math.max(Math.abs(n.lat), Math.sqrt(r.d) - 1.2) - n.hw; r.h = n.y + n.lat * n.sl; if (r.e <= r.s.sh && r.h <= y + 0.9 && r.h > top) top = r.h; }
      for (const r of R) if (r.e <= r.s.sh && Math.abs(r.h - top) < 1.6) { const w = Math.max(0.002, r.e < 0 ? Math.min(1, -r.e / 3) : 0.002); W += w; hh += w * r.h; if (w > mw || !main) { mw = w; main = r; } }
      if (main) { H = hh / W; _h.s = main.s; _h.n = main.n; _h.sh = main.e > 0; }
    }
    _h.town = null; if (this.city?.inside(x, z)) { this.city.floor(x, z, _fl); if (_fl.h > H - 0.02 || H < -1e8) { H = _fl.h; _h.town = _fl; _h.s = null; } }
    for (const p of this.pads) if (p.y <= y + 0.9 && p.y > H - 0.02 && padEdge(p, x, z) <= 0) { H = p.y; _h.pad = p; _h.s = null; }
    return H;
  }
  height(x, z, y = 1e4) { const H = this.hard(x, z, y); return H > -1e8 ? H : this.terrain(x, z); }
  ground(x, z, y, o) {
    let H = this.hard(x, z, y);
    o.grip = 1; o.wet = this.wet; o.rough = 0; o.puddle = 0;
    if (H > -1e8) {
      if (_h.town && !_h.pad) { const f = _h.town; o.surf = f.surf; o.nx = 0; o.ny = 1; o.nz = 0; }
      else if (_h.pad) { const p = _h.pad; o.surf = p.si; o.nx = 0; o.ny = 1; o.nz = 0; o.grip = p.grip; o.wet = p.roof ? p.wet : Math.max(this.wet, p.wet); if (p.roof) o.dry = 1; }
      else {
        const s = _h.s, n = _h.n, il = 1 / Math.sqrt(1 + n.sl * n.sl + s.gy * s.gy);
        o.nx = (-n.sl * s.nx - s.gy * s.tx) * il; o.nz = (-n.sl * s.nz - s.gy * s.tz) * il; o.ny = il;
        o.surf = _h.sh ? this.ss : s.surf; o.grip = _h.sh ? 1 : s.grip; o.rough = s.rough; o.wet = Math.max(this.wet, s.wet);
      }
      if (this.snow > 0.3 && !(_h.pad && _h.pad.roof)) { o.grip *= lerp(1, 0.5, smooth(0.3, 1, this.snow)); }
      if (o.wet > 0.3) o.puddle = this.puddles * puddle(x, z) * o.wet;
    } else {
      H = this.terrain(x, z); const e = 0.8, hx = this.terrain(x + e, z) - this.terrain(x - e, z), hz = this.terrain(x, z + e) - this.terrain(x, z - e), il = 1 / Math.sqrt(1 + (hx * hx + hz * hz) / (4 * e * e));
      o.nx = -hx / (2 * e) * il; o.nz = -hz / (2 * e) * il; o.ny = il; o.surf = this.gs; if (this.snow > 0.3) o.grip *= 0.75;
    }
    const rough = SURFACES[o.surf].rough + o.rough;
    if (rough > 0) H += rough * 0.009 * (Math.sin(x * 2.3 + z * 1.1) + Math.sin(z * 2.9 - x * 0.7) * 0.8 + Math.sin(x * 6.1 + z * 5.3) * 0.35);
    o.h = H; return o;
  }
  // rigid contacts against barriers and solid props
  collide(car) {
    if (car.speed < 0.05 && !car.forceCollide) return;
    const { p, X, Y, Z, half, zc } = car, S = car.soft?.on ? car.soft : null, reach = half[2] + 1.2, mid = this.nearest(p[0], p[2], p[1], _near, 3), rails = !mid || Math.abs(mid.lat) + reach > mid.hw + mid.s.sh - 0.15, N = _list; N.length = 0;
    for (let i = -1; i < 2; i += 2) for (let j = -1; j < 2; j += 2) { const c = this.solids.get(key(Math.floor((p[0] + i * reach) / 20), Math.floor((p[2] + j * reach) / 20))); if (c) for (const o of c) { const r = (o.r || Math.hypot(o.hx, o.hz)) + reach; if ((o.x - p[0]) ** 2 + (o.z - p[2]) ** 2 < r * r && !N.includes(o)) N.push(o); } }
    for (const m of this.movers) { const r = m.R + reach; if ((m.x - p[0]) ** 2 + (m.z - p[2]) ** 2 < r * r) N.push(m); }
    if (rails || N.length) for (let i = 0, C = S ? S.probes.length : 8; i < C; i++) { // with crash damage on, the points follow the bent outline of the car
      let sx, sy = 0, sz; if (S) { const q = S.probes[i], d = S.disp(q[0], q[1], q[2], _d); sx = q[0] + S.off[0] + d[0]; sy = q[1] + S.off[1]; sz = q[2] + S.off[2] + d[2]; } else { sx = PTS[i][0] * half[0]; sz = PTS[i][1] * half[2] + zc; }
      const x = p[0] + X[0] * sx + Y[0] * sy + Z[0] * sz, z = p[2] + X[2] * sx + Y[2] * sy + Z[2] * sz, y = p[1] + X[1] * sx + Z[1] * sz;
      const n = rails && this.nearest(x, z, y, _near, 3);
      if (n) {
        const s = n.s, off = n.hw + s.sh - 0.15, side = n.lat > 0 ? 1 : -1, type = side > 0 ? s.bl : s.br, pen = Math.abs(n.lat) - off;
        if (type && pen > 0 && pen < 2.2 && y - n.y < 1.5 && (!s.bridge || y > n.y - 0.7)) this.hit(car, x, y, z, -side * s.nx, -side * s.nz, pen, type === 3 ? 'tyre' : type === 2 ? 'wall' : 'rail', [sx, 0, sz], S?.probes[i]);
      }
      for (const o of N) {
        if (y > o.y1 || y < o.y0 - 1) continue;
        const dx = x - o.x, dz = z - o.z;
        if (o.r) { if (S && o.r < 0.9) continue; const d = Math.hypot(dx, dz); if (d < o.r) this.hit(car, x, y, z, dx / (d || 1), dz / (d || 1), o.r - d, o.kind || 'solid', [sx, 0, sz], S?.probes[i]); }
        else { const lx = dx * o.c - dz * o.sn, lz = dx * o.sn + dz * o.c, px = o.hx - Math.abs(lx), pz = o.hz - Math.abs(lz);
          if (px > 0 && pz > 0) { const ax = px < pz, sg = Math.sign(ax ? lx : lz) || 1, nx = ax ? sg * o.c : sg * o.sn, nz = ax ? -sg * o.sn : sg * o.c; this.hit(car, x, y, z, nx, nz, Math.min(px, pz, 0.6), o.kind || 'solid', [sx, 0, sz], S?.probes[i], o.mover ? o : null); } }
      }
    }
    // slim posts between body sample points
    for (const o of N) if (o.r && o.r < 0.9) {
      const dx = o.x - p[0], dz = o.z - p[2], lx = dx * X[0] + dz * X[2], lz = dx * Z[0] + dz * Z[2] - zc, px = half[0] + o.r - Math.abs(lx), pz = half[2] + o.r - Math.abs(lz);
      if (px > 0 && pz > 0 && p[1] < o.y1) { const loc = [clamp(lx, -half[0], half[0]), 0, clamp(lz, -half[2], half[2]) + zc]; let pr = null, cut = 0, ax = px < pz;
        if (S) { const ex = Math.sign(lx) * half[0], ez = Math.sign(lz) * half[2] + zc, dX = Math.abs(S.disp(ex, 0.45, lz + zc - S.off[2], _d)[0]), dZ = Math.abs(S.disp(lx, 0.45, ez - S.off[2], _d)[2]); ax = px - dX < pz - dZ; cut = ax ? dX : dZ; pr = ax ? [ex, 0.45, lz + zc - S.off[2]] : [lx, 0.45, ez - S.off[2]]; pr[4] = 1; }
        const pen = (ax ? px : pz) - cut; if (pen > 0) { const sg = -Math.sign(ax ? lx : lz), A = ax ? X : Z; this.hit(car, o.x, p[1], o.z, A[0] * sg, A[2] * sg, S ? Math.min(pen, 0.5) : Math.min(px, pz, 0.5), o.kind || 'post', loc, pr); } }
    }
    if (S) S.relax(2);
    for (const k of this.cones) { // knockable cones
      if (k.vx * k.vx + k.vz * k.vz > 60) continue;
      const dx = k.x - p[0], dz = k.z - p[2]; if (dx * dx + dz * dz > 12) continue;
      const lx = dx * X[0] + dz * X[2], lz = dx * Z[0] + dz * Z[2] - zc;
      if (Math.abs(lx) < half[0] + 0.15 && Math.abs(lz) < half[2] + 0.15) { k.vx = car.v[0] * 1.15 + (Math.random() - 0.5) * 3; k.vz = car.v[2] * 1.15 + (Math.random() - 0.5) * 3; k.vy = 2 + car.speed * 0.15; k.spin = 8; k.live = 1; car.impacts.push({ x: k.x, y: p[1], z: k.z, j: 60, kind: 'cone', local: [lx, 0, lz] }); }
    }
  }
  hit(car, x, y, z, nx, nz, pen, kind, local, probe, mv) { // mv: a traffic car, which moves when pushed
    const r = [x - car.p[0], y - car.p[1], z - car.p[2]]; r[1] = clamp(r[1], -0.12, 0.12); const S = probe && car.soft?.on ? car.soft : null;
    const n = [nx, 0, nz], v = car.pointVel(r, [0, 0, 0]); if (mv) { v[0] -= mv.vx - mv.w * (z - mv.z) * -1; v[2] -= mv.vz - mv.w * (x - mv.x); } const vn = v[0] * nx + v[2] * nz, fix = S ? Math.min(pen * 0.35, 0.012) : pen * 0.35;
    if (vn >= 0) { car.p[0] += nx * fix; car.p[2] += nz * fix; return; }
    const e = kind === 'tyre' ? 0.05 : kind === 'rail' ? 0.12 : S ? 0.08 : 0.18; let M = car.effMass(r, n); if (mv) { const q = (x - mv.x) * nz - (z - mv.z) * nx, k = 1 / (1 / mv.m + q * q / mv.I); M = M * k / (M + k); } let j = -(1 + (vn < -1.5 ? e : 0)) * vn * M, bent = 0;
    if (S) { // the push cannot exceed what the metal, or the barrier, can take
      const { X, Y, Z } = car, lx = nx * X[0] + nz * X[2], ly = nx * Y[0] + nz * Y[2], lz = nx * Z[0] + nz * Z[2], pole = probe[4] === 1, own = S.strength(probe[0], probe[1], probe[2], lx, lz) * (pole ? 2.6 : 1), give = kind === 'tyre' ? pen < 0.6 ? 7000 + pen * 26000 : 1e9 : kind === 'rail' && pen < 0.12 ? 34000 : 1e9, cap = Math.min(own, give) * STEP;
      if (j > cap) { j = cap; if (own <= give) { bent = Math.min(pen, 0.14); S.push(probe[0], probe[1], probe[2], lx * bent, ly * bent, lz * bent, pole ? 0.33 : 0.38, kind === 'rail' || kind === 'tyre' ? 0 : 1); S.energy += j * -vn; } } else { car.p[0] += nx * fix; car.p[2] += nz * fix; }
    } else { car.p[0] += nx * fix; car.p[2] += nz * fix; }
    car.impulse([nx * j, 0, nz * j], r); if (mv) mv.push(-nx * j, -nz * j, x, z);
    let tx = v[0] - vn * nx, tz = v[2] - vn * nz, ty = bent ? v[1] : 0; const vt = Math.hypot(tx, tz), va = Math.hypot(tx, ty, tz); // folded metal digs in and also stops the car riding up
    if (va > 0.05) { tx /= va; ty /= va; tz /= va; const mu = kind === 'tyre' ? 0.55 : bent ? 0.45 : 0.22, jt = Math.min(mu * j, va * car.effMass(r, [tx, ty, tz])); car.impulse([-tx * jt, -ty * jt, -tz * jt], r); }
    if (bent) { const k = 1 - Math.min(0.03, j / car.m * 0.05); car.o[0] *= k; car.o[2] *= k; }
    note(car, { x, y, z, nx, nz, j, vn: -vn, vt, kind, local, bent });
  }
}
// one report per obstacle type and frame, placed at the hardest contact
export function note(car, i) { const o = car.impacts.find(q => q.kind === i.kind && !q.scrape); if (!o) return car.impacts.push(i); const j = o.j + i.j, bent = o.bent + i.bent, vt = Math.max(o.vt, i.vt); if (i.vn > o.vn) Object.assign(o, i); o.j = j; o.bent = bent; o.vt = vt; }
const PTS = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0.35], [-1, 0.35], [1, -0.35], [-1, -0.35]];
const _town = {}, _fl = {}, _list = [], _d = [0, 0, 0]; const _near = {}, _n2 = {}, _h = {}, R = [];
export const puddle = (x, z) => smooth(0.45, 1.25, Math.sin(x * 0.31 + Math.sin(z * 0.17) * 2) * Math.sin(z * 0.27 + Math.sin(x * 0.13) * 2) + 0.3 * Math.sin(x * 0.9) * Math.sin(z * 0.8));
export function padEdge(p, x, z) { const dx = x - p.x, dz = z - p.z, lx = Math.abs(dx * p.c - dz * p.sn) - p.w / 2, lz = Math.abs(dx * p.sn + dz * p.c) - p.d / 2; return lx > 0 && lz > 0 ? Math.hypot(lx, lz) : Math.max(lx, lz); }
function project(s, x, z, o) {
  let a = s, b = s.next, l = (x - s.x) * s.tx + (z - s.z) * s.tz;
  if (l < 0 && s.prev) { a = s.prev; b = s; } if (!b) { b = s; a = s.prev || s; }
  const dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz || 1; let t = clamp(((x - a.x) * dx + (z - a.z) * dz) / L, 0, 1);
  const cx = a.x + dx * t, cz = a.z + dz * t, nx = lerp(a.nx, b.nx, t), nz = lerp(a.nz, b.nz, t);
  o.s = s; o.t = t; o.lat = (x - cx) * nx + (z - cz) * nz; o.y = lerp(a.y, b.y, t); o.hw = lerp(a.hw, b.hw, t); o.sl = lerp(a.sl, b.sl, t);
  o.dist = a.s + (b.s > a.s ? (b.s - a.s) * t : 0); 
  if (l > 1.6 * 2 && !s.next || l < -3.2 && !s.prev) o.lat = Math.sign(o.lat || 1) * (o.hw + Math.abs(l)); // past an open road end
  return o;
}
// true when another road or pad also covers this point (junctions): paint is dropped there
TrackPhysics.prototype.nearestOther = function (x, z, s0) {
  const c = this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || [];
  for (const s of c) { if (s.rid === s0.rid || Math.abs(s.y - s0.y) > 2.5) continue; const dx = x - s.x, dz = z - s.z; if (Math.abs(dx * s.nx + dz * s.nz) < s.hw - 0.2 && Math.abs(dx * s.tx + dz * s.tz) < 2.2) return true; }
  for (const p of this.pads) if (Math.abs(p.y - s0.y) < 2 && padEdge(p, x, z) < 0) return true;
  return !!this.city && s0.y < 0.8 && this.city.inside(x, z);
};
