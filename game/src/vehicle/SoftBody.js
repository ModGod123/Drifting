import { clamp, lerp, smooth } from '../core/util.js';
// Node-and-beam crash model. A lattice of nodes fills the car and beams join neighbours. A contact can only push as hard as the metal there can resist:
// below that force the car just stops or bounces, above it the metal yields, the nodes move for good and the crushing itself absorbs the energy.
export const NX = 7, NY = 5, NZ = 17, COUNT = NX * NY * NZ;
const id = (i, j, k) => i + NX * (j + NY * k);
export class SoftBody {
  constructor(shape, off, mass) {
    const { W, zF, zR, c, b } = shape; this.off = off; this.min = [-W - 0.06, 0.08, zR - 0.08]; this.max = [W + 0.06, c.height + 0.06, zF + 0.16]; this.step = [0, 1, 2].map(k => (this.max[k] - this.min[k]) / ([NX, NY, NZ][k] - 1));
    this.r0 = new Float32Array(COUNT * 3); this.r = new Float32Array(COUNT * 3); this.w = new Float32Array(COUNT); this.mob = new Float32Array(COUNT); this.buck = new Float32Array(COUNT); this.cab = [b.deck + 0.05, b.cowl - 0.02]; this.zF = zF; this.zR = zR; this.W = W;
    let sd = 7; const rnd = () => (sd = sd * 16807 % 2147483647) / 2147483647;
    for (let k = 0; k < NZ; k++) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const n = id(i, j, k), z = this.min[2] + k * this.step[2], y = this.min[1] + j * this.step[1]; this.r0.set([this.min[0] + i * this.step[0], y, z], n * 3); const cabin = smooth(this.cab[0] - 0.25, this.cab[0] + 0.1, z) * smooth(this.cab[1] + 0.3, this.cab[1], z); this.mob[n] = lerp(1, 0.22, cabin); this.buck[n] = j >= 2 && j < NY - 1 && cabin < 0.5 ? (k % 2 ? 0.75 : 0.15) * (0.6 + rnd() * 0.8) : (rnd() - 0.5) * 0.25; }
    const A = [], add = (a, q, lo, hi) => { const L = Math.hypot(...[0, 1, 2].map(m => this.r0[a * 3 + m] - this.r0[q * 3 + m])), s = Math.min(this.mob[a], this.mob[q]) < 0.6; A.push(a, q, L, L * (s ? lerp(lo, 1, 0.55) : lo), L * (s ? lerp(hi, 1, 0.4) : hi)); };
    for (let k = 0; k < NZ; k++) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const n = id(i, j, k), X = i < NX - 1, Y = j < NY - 1, Z = k < NZ - 1; if (Z) add(n, id(i, j, k + 1), 0.52, 1.12); if (X) add(n, id(i + 1, j, k), 0.55, 1.14); if (Y) add(n, id(i, j + 1, k), 0.65, 1.2); if (X && Z) { add(n, id(i + 1, j, k + 1), 0.5, 1.2); add(id(i + 1, j, k), id(i, j, k + 1), 0.5, 1.2); } if (Y && Z) { add(n, id(i, j + 1, k + 1), 0.5, 1.22); add(id(i, j + 1, k), id(i, j, k + 1), 0.5, 1.22); } }
    this.beams = new Float32Array(A); this.setMass(mass); this.on = true; this.sens = 1; this.kern = new Float32Array(COUNT); this.probes = [];
    // contact points round the real outline of the body
    const yq = Math.min(0.45, b.noseY - 0.1), P = (x, z) => { const p = shape.deform(x, yq, z), a = Math.hypot(...p); this.probes.push([p[0], yq, p[2], a]); }, xf = shape.side(yq, zF - 0.08) - 0.03, xr = shape.side(yq, zR + 0.08) - 0.03; for (let i = 0; i < 7; i++) { P(xf * (i / 3 - 1), zF); P(xr * (i / 3 - 1), zR); } for (let i = 1; i < 10; i++) { const z = lerp(zR, zF, i / 10); P(shape.side(yq, z), z); P(-shape.side(yq, z), z); }
    this.reset();
  }
  setMass(m) { this.f0 = 72000 * m / 1240; }
  reset() { this.r.set(this.r0); this.w.fill(0); this.dirty = true; this.max3 = 0; this.any = false; this.energy = 0; this.stamp = -Math.random(); }
  // displacement of any point of the car, in body coordinates
  disp(x, y, z, o = [0, 0, 0]) {
    if (!this.any) { o[0] = o[1] = o[2] = 0; return o; } const { min, step, r, r0 } = this, fx = clamp((x - min[0]) / step[0], 0, NX - 1.001), fy = clamp((y - min[1]) / step[1], 0, NY - 1.001), fz = clamp((z - min[2]) / step[2], 0, NZ - 1.001), i = fx | 0, j = fy | 0, k = fz | 0, u = fx - i, v = fy - j, w = fz - k; o[0] = o[1] = o[2] = 0;
    for (let q = 0; q < 8; q++) { const a = q & 1, b = q >> 1 & 1, c = q >> 2, t = (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w); if (!t) continue; const n = id(i + a, j + b, k + c) * 3; o[0] += (r[n] - r0[n]) * t; o[1] += (r[n + 1] - r0[n + 1]) * t; o[2] += (r[n + 2] - r0[n + 2]) * t; } return o;
  }
  depth(x, y, z) { const d = this.disp(x, y, z, _d); return Math.hypot(d[0], d[1], d[2]); }
  // force the metal at a point can carry before it yields. It hardens as it folds up, and the cabin is far stiffer than the ends
  strength(x, y, z, nx, nz) {
    const c = this.depth(x, y, z), end = Math.abs(nz) > Math.abs(nx), front = z > 0, lim = end ? front ? Math.max(0.35, this.zF - this.cab[1] - 0.45) : Math.max(0.3, this.cab[0] - this.zR - 0.2) : 0.30, u = c / lim;
    return this.f0 / this.sens * (end ? front ? 1 : 0.85 : 0.95) * (0.55 + 0.9 * u * u + (u > 1 ? (u - 1) * 60 * this.sens : 0));
  }
  // move the metal at a point by d (body coordinates), dragging its neighbourhood along, then let the beams settle
  push(x, y, z, dx, dy, dz, R = 0.36, tall = 0) {
    const { r, r0, w, kern, min, step } = this, k0 = Math.max(0, Math.floor((z - R - min[2]) / step[2])), k1 = Math.min(NZ - 1, Math.ceil((z + R - min[2]) / step[2])), am = Math.hypot(dx, dy, dz); if (!(am > 1e-6)) return; let K = 0; const near = [];
    for (let k = k0; k <= k1; k++) for (let j = 0; j < NY; j++) { const Y = min[1] + j * step[1], wy = tall === 2 ? Math.max(0, 1 - Math.abs(Y - y) / 0.5) : Y < 0.62 ? 1 : Y < 0.98 ? 0.86 : tall ? 0.5 : 0.1; if (!wy) continue; for (let i = 0; i < NX; i++) { const n = id(i, j, k), a = r0[n * 3] - x, c = r0[n * 3 + 2] - z, q = 1 - (a * a + c * c) / (R * R); if (q <= 0) continue; kern[n] = q * wy; near.push(n); } }
    { const fx = clamp((x - min[0]) / step[0], 0, NX - 1.001), fy = clamp((y - min[1]) / step[1], 0, NY - 1.001), fz = clamp((z - min[2]) / step[2], 0, NZ - 1.001), i = fx | 0, j = fy | 0, k = fz | 0, u = fx - i, v = fy - j, s = fz - k; for (let q = 0; q < 8; q++) { const a = q & 1, b = q >> 1 & 1, c = q >> 2, n = id(i + a, j + b, k + c); K += (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? s : 1 - s) * kern[n]; } }
    const g = 1 / Math.max(K, 0.25); for (const n of near) { const q = Math.min(1.5, kern[n] * g), m = n * 3; kern[n] = 0; const h = tall === 2 ? 0 : (Math.abs(dz) + Math.abs(dx) * 0.4) * q * this.buck[n]; r[m] += dx * q; r[m + 1] += dy * q + h; r[m + 2] += dz * q; w[n] = Math.min(1, w[n] + am * q * 5); }
    this.any = this.dirty = this.loose = true;
  }
  relax(it = 2) { // beams outside their elastic range drag their ends: this is what carries a dent through the structure
    if (!this.loose) return; this.loose = false; const { beams: B, r, mob, w } = this; for (let q = 0; q < it; q++) { let moved = 0; for (let e = 0; e < B.length; e += 5) { const a = B[e], b = B[e + 1], i = a * 3, j = b * 3, x = r[j] - r[i], y = r[j + 1] - r[i + 1], z = r[j + 2] - r[i + 2], d2 = x * x + y * y + z * z, lo = B[e + 3], hi = B[e + 4]; if (d2 >= lo * lo && d2 <= hi * hi) continue; const d = Math.sqrt(d2) || 1e-5, t = d < lo ? lo : hi, ma = mob[a], mb = mob[b], s = (d - t) / d / (ma + mb) * 0.8; if (Math.abs(d - t) > 5e-4) moved++; r[i] += x * s * ma; r[i + 1] += y * s * ma; r[i + 2] += z * s * ma; r[j] -= x * s * mb; r[j + 1] -= y * s * mb; r[j + 2] -= z * s * mb; const g = Math.abs(d - t) * 2; w[a] = Math.min(1, w[a] + g); w[b] = Math.min(1, w[b] + g); } if (!moved) return; } this.loose = true;
  }
  fill(a) { const { r, r0, w } = this; for (let n = 0; n < COUNT; n++) { const i = n * 3, o = n * 4; a[o] = r[i] - r0[i]; a[o + 1] = r[i + 1] - r0[i + 1]; a[o + 2] = r[i + 2] - r0[i + 2]; a[o + 3] = w[n]; } }
}
const _d = [0, 0, 0];
