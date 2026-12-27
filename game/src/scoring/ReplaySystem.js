// Compact recording of a car on a shared clock: motion and tyre state 30 times a second, plus everything that happened to its body.
const W = 41, HZ = 30, Q = 8000;
export class ReplaySystem {
  constructor(sec = 240) { this.max = sec * HZ; this.d = new Float64Array(this.max * W); this.aux = new Array(this.max); this.clear(); }
  clear() { this.sess = (this.sess || 0) + 1; this.n = this.head = 0; this.acc = 1; this.snaps = []; this.marks = []; this.fx = []; this.aux.fill(null); this.lastSnap = -1; }
  // T: shared clock, s: distance along the endless road
  record(T, dt, car, s = 0) {
    this.T = T; const P = car.phys, S = P.soft; if (S && S.stamp !== this.stamp && (T - this.lastSnap > 1 / HZ || !S.any)) { this.stamp = S.stamp; this.lastSnap = T; this.snaps.push({ t: T, q: S.any ? pack(S) : null }); if (this.snaps.length > 1200) thin(this.snaps); }
    this.acc += dt; if (this.acc < 1 / HZ) return; this.acc %= 1 / HZ; const k0 = this.head % this.max, o = k0 * W, d = this.d; d[o] = T; d.set(P.p, o + 1); d.set(P.q, o + 4); d.set(P.v, o + 8); d[o + 11] = P.engine.rpm; d[o + 12] = P.in.throttle; d[o + 13] = P.in.brake; d[o + 14] = P.steer; d[o + 15] = P.gearbox.gear; d[o + 16] = P.beta; P.wheels.forEach((w, i) => { const k = o + 17 + i * 5; d[k] = w.sus.len; d[k + 1] = w.rot; d[k + 2] = w.steer; d[k + 3] = w.tire.slip; d[k + 4] = w.power; }); d[o + 37] = P.in.hand; d[o + 38] = P.wheels[2].tire.temp; d[o + 39] = P.wheels[2].w; d[o + 40] = s;
    const dm = car.dmg; let a = null; if (dm) { const pn = Object.keys(dm.panels); if (pn.length || car.debris.length) { a = { h: {}, d: {} }; for (const n of pn) a.h[n] = dm.panels[n].a; for (const q of car.debris) { if (!q.rest || !q.pose) { const p = q.mesh.position, r = q.mesh.quaternion; q.pose = [p.x, p.y, p.z, r.x, r.y, r.z, r.w]; } a.d[q.id] = q.pose; } } } this.aux[k0] = a; this.head++; this.n = Math.min(this.n + 1, this.max);
    if (this.head % 300 === 0) { const t0 = this.at(0)[0]; while (this.fx.length && this.fx[0].t < t0) this.fx.shift(); while (this.snaps.length > 1 && this.snaps[1].t < t0) this.snaps.shift(); }
  }
  mark(k, name, o) { this.marks.push({ t: this.T ?? 0, k, name, ...o }); }
  spark(o) { if (this.fx.length < 6000) this.fx.push({ t: this.T ?? 0, ...o }); }
  get t0() { return this.n ? this.at(0)[0] : 0; }
  get t1() { return this.n ? this.at(this.n - 1)[0] : 0; }
  get length() { return this.n > 1 ? this.t1 - this.t0 : 0; }
  idx(i) { return ((this.head - this.n + i) % this.max + this.max) % this.max; }
  at(i) { const k = this.idx(i) * W; return this.d.subarray(k, k + W); }
  find(T) { let a = 0, b = this.n - 2; while (a < b) { const m = (a + b + 1) >> 1; if (this.at(m)[0] <= T) a = m; else b = m - 1; } return Math.max(0, a); }
  snap(T) { const L = this.snaps; let r = null; for (const s of L) { if (s.t > T) break; r = s; } return r; }
  // writes an interpolated frame into a physics body for rendering
  apply(P, T, world) {
    const j = this.find(T), a = this.at(j), b = this.at(j + 1), f = Math.max(0, Math.min(1, (T - a[0]) / (b[0] - a[0] || 1))), L = k => a[k] + (b[k] - a[k]) * f, jump = Math.hypot(b[1] - a[1], b[3] - a[3]) > 6, g = jump ? 0 : f, M = k => a[k] + (b[k] - a[k]) * g;
    for (let k = 0; k < 3; k++) { P.p[k] = M(1 + k); P.v[k] = L(8 + k); } let dt = 0; for (let k = 4; k < 8; k++) dt += a[k] * b[k]; const s = dt < 0 ? -1 : 1; for (let k = 0; k < 4; k++) P.q[k] = a[4 + k] + (b[4 + k] * s - a[4 + k]) * g; const l = Math.hypot(...P.q); for (let k = 0; k < 4; k++) P.q[k] /= l; P.axes(); P.speed = Math.hypot(...P.v); P.engine.w = L(11) / 9.5493; P.engine.thr = P.in.throttle = L(12); P.in.brake = L(13); P.steer = L(14); P.gearbox.gear = a[15]; P.beta = L(16); P.in.hand = L(37); P.grounded = 4;
    P.wheels.forEach((w, i) => { const k = 17 + i * 5; w.sus.len = M(k); w.rot = L(k + 1); w.steer = L(k + 2); w.tire.slip = L(k + 3); w.power = L(k + 4); w.tire.temp = i > 1 ? L(38) : 50; w.w = i > 1 ? L(39) : P.speed / w.r; const x = P.p[0] + P.X[0] * w.x + P.Z[0] * w.z, z = P.p[2] + P.X[2] * w.x + P.Z[2] * w.z; world.ground(x, z, P.p[1] + 0.3, w.g); w.cp = [x - P.p[0], w.g.h - P.p[1], z - P.p[2]]; const cs = Math.cos(w.steer), sn = Math.sin(w.steer); w.fdir = [P.Z[0] * cs + P.X[0] * sn, 0, P.Z[2] * cs + P.X[2] * sn]; w.Vx = P.v[0] * w.fdir[0] + P.v[2] * w.fdir[2]; w.fz = w.off ? 0 : 3300; const lat = P.v[0] * w.fdir[2] - P.v[2] * w.fdir[0]; w.tire.slipV = Math.hypot(w.w * w.r - w.Vx, lat); });
    return { s: M(40), aux: this.aux[this.idx(j)], next: this.aux[this.idx(j + 1)], f: g, jump: jump && f > 0.5 };
  }
}
const pack = S => { const n = S.w.length, q = new Int16Array(n * 4); for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) q[i * 4 + k] = (S.r[i * 3 + k] - S.r0[i * 3 + k]) * Q; q[i * 4 + 3] = S.w[i] * Q; } return q; };
export const unpack = (S, q) => { if (!q) { S.r.set(S.r0); S.w.fill(0); S.any = false; return; } for (let i = 0; i < S.w.length; i++) { for (let k = 0; k < 3; k++) S.r[i * 3 + k] = S.r0[i * 3 + k] + q[i * 4 + k] / Q; S.w[i] = q[i * 4 + 3] / Q; } S.any = true; };
// drop every other old snapshot, but never the clean ones that mark a repair
function thin(L) { const cut = L.length >> 1; for (let i = cut - 1; i > 0; i -= 2) if (L[i].q) L.splice(i, 1); }
