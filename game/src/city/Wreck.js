import * as THREE from 'three';
import { clamp, lerp, smooth } from '../core/util.js';
import { PAINT, GLASS, NOISE } from '../vehicle/DamageShader.js';
import { TEAR } from '../vehicle/Damage.js';
// Crash damage for traffic. Each hit bends a coarse grid once and is then only drawn, so a wreck costs next to nothing per frame.
// A wreck is a pure function of its list of hits and the clock: replays feed the same hits to a new one.
export const PARTS = ['', 'hood', 'boot', 'doorL', 'doorR', 'rdoorL', 'rdoorR', 'bumperF', 'bumperR', 'fenderL', 'fenderR', 'mirrorL', 'mirrorR', 'windscreen', 'rearGlass', 'doorGlassL', 'doorGlassR', 'rdoorGlassL', 'rdoorGlassR', 'lampL', 'lampR', 'tailL', 'tailR', 'wing'], PID = Object.fromEntries(PARTS.map((n, i) => [n, i]));
const N = [5, 4, 13], LO = [-1.06, 0, -3.1], SZ = [2.12, 2.2, 6.2], COUNT = N[0] * N[1] * N[2], SLOTS = 48, STEP = 1 / 60, SHATTER = { doorGlassL: 0.07, doorGlassR: 0.07, rdoorGlassL: 0.07, rdoorGlassR: 0.07, rearGlass: 0.09, lampL: 0.09, lampR: 0.09, tailL: 0.09, tailR: 0.09 };
const hash = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const Q0 = new THREE.Quaternion(), V0 = new THREE.Vector3(), V1 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
export class Wreck {
  constructor(B) { this.B = B; this.d = new Float32Array(COUNT * 4); this.mask = 0; this.pieces = []; this.wheels = [0, 0, 0, 0]; this.hub = null; this.pop = null; this.n = 0; this.T = 0; this.slot = -1; this.used = 0; this.dirty = true; this.front = 0; this.zc = (B.zF + B.zR) / 2; this.xc = 0; [this.hx, this.hz] = B.half; this.ev = []; }
  at(x, y, z) { const o = [0, 0, 0], f = [x, y, z].map((v, k) => clamp((v - LO[k]) / SZ[k], 0, 1) * (N[k] - 1)), a = f.map((v, k) => Math.min(N[k] - 2, Math.floor(v))), t = f.map((v, k) => v - a[k]); for (let c = 0; c < 8; c++) { const i = c & 1, j = c >> 1 & 1, k = c >> 2, w = (i ? t[0] : 1 - t[0]) * (j ? t[1] : 1 - t[1]) * (k ? t[2] : 1 - t[2]), q = (a[0] + i + N[0] * (a[1] + j + N[1] * (a[2] + k))) * 4; for (let m = 0; m < 3; m++) o[m] += this.d[q + m] * w; } return o; }
  depth(x, y, z) { return Math.hypot(...this.at(x, y, z)); }
  // h: { t, x, z contact point on the car, dx, dz push direction, k how deep, parts, pose [x, y, z, yaw, vx, vz] of the model }
  hit(h) {
    this.n++; this.T = Math.max(this.T, h.t); const { B, d } = this, L = B.zF - B.zR, c0 = B.zR + L * 0.24, c1 = B.zF - L * 0.3;
    for (let k = 0, q = 0, n = 0; k < N[2]; k++) for (let j = 0; j < N[1]; j++) for (let i = 0; i < N[0]; i++, q += 4, n++) { const x = LO[0] + i / (N[0] - 1) * SZ[0], y = LO[1] + j / (N[1] - 1) * SZ[1], z = LO[2] + k / (N[2] - 1) * SZ[2], rx = x - h.x, rz = z - h.z, a = rx * h.dx + rz * h.dz, p2 = rx * rx + rz * rz - a * a, cab = smooth(c0 - 0.3, c0 + 0.2, z) * smooth(c1 + 0.3, c1 - 0.2, z), w = Math.exp(-p2 / 0.6 - Math.max(0, y - 0.9) ** 2 / 0.7) * clamp(1.08 - Math.max(0, a) / (0.95 + h.k), 0, 1) * lerp(1, 0.42, cab) * h.k; if (w < 1e-3) continue;
      d[q] = clamp(d[q] + h.dx * w + (hash(n) - 0.5) * 0.3 * w, -0.5, 0.5); d[q + 1] = clamp(d[q + 1] + (y > 0.5 ? (hash(n + 9) - 0.25) * 0.5 : -0.1) * w * (1 - cab), -0.25, 0.4); d[q + 2] = clamp(d[q + 2] + h.dz * w + (hash(n + 5) - 0.5) * 0.2 * w, -0.95, 0.95); d[q + 3] = clamp(Math.hypot(d[q], d[q + 1], d[q + 2]) / 0.28, 0, 1); }
    this.dirty = true; const out = [], tough = 1 / Math.max(0.05, h.parts), M = B.parts, D = id => { const m = M[id], [x, y, z] = m.c, e = m.s[0] > 1 ? m.s[0] * 0.4 : 0; return e ? Math.max(this.depth(x, y, z), this.depth(x + e, y, z), this.depth(x - e, y, z)) : this.depth(x, y, z); };
    if (h.parts > 0) for (const s in M) { const id = +s, n = PARTS[id]; if (this.mask >> id & 1) continue; const v = D(id), T = TEAR[n]; if (n in SHATTER) { if (v > SHATTER[n] * tough) { this.mask |= 1 << id; out.push({ t: 'glass', p: this.world(M[id].c, h.pose), n: n.includes('Glass') ? 24 : 9 }); } } else if (T) { if (n === 'hood' && v > T[0] * tough && !this.pop) { this.pop = { t: h.t, a: 0.12 + Math.min(0.75, v) }; out.push({ t: 'pop' }); } if (v > T[1] * 0.85 * tough) { this.tear(id, h); out.push({ t: 'tear', big: M[id].s[0] > 1 || M[id].s[2] > 0.8 }); } } }
    // the outline that other cars hit shrinks with the metal
    const W = B.half[0], mean = f => Math.max(0, f.reduce((s, v) => s + v, 0) / f.length), F = mean([-0.6, 0, 0.6].map(u => -this.at(u * W, 0.55, B.zF)[2])), R = mean([-0.6, 0, 0.6].map(u => this.at(u * W, 0.55, B.zR)[2])), side = q => mean([-0.3, 0, 0.3].map(u => -q * this.at(q * W, 0.55, u * L)[0])), l = side(1), r = side(-1); this.front = Math.max(F, this.depth(W * 0.6, 0.5, B.zF), this.depth(-W * 0.6, 0.5, B.zF)); this.hz = B.half[1] - (F + R) / 2; this.zc = (B.zF + B.zR) / 2 - (F - R) / 2; this.hx = W - (l + r) / 2; this.xc = (r - l) / 2;
    this.hub = B.wheels.map(([x, y, z], i) => { const o = this.at(x, y, z), s = Math.hypot(o[0], o[2]); if (h.parts > 0 && s > 0.36 * tough && !this.wheels[i]) { this.wheels[i] = this.launch([x, y, z], [0.18, B.r * 2, B.r * 2], h, 90 + i); out.push({ t: 'tear', big: true }); } return [clamp(o[0] * 0.75, -0.2, 0.2), clamp(o[2] * 0.75, -0.3, 0.3), clamp((this.at(x, y, z + 0.3)[0] - this.at(x, y, z - 0.3)[0]) * 0.8, -0.4, 0.4)]; }); return out;
  }
  world(c, [x, y, z, yaw]) { const o = this.at(...c), s = Math.sin(yaw), k = Math.cos(yaw), a = c[0] + o[0], b = c[2] + o[2]; return [x + a * k + b * s, y + c[1] + o[1], z - a * s + b * k]; }
  tear(id, h) { this.mask |= 1 << id; if (id >= PID.doorL && id <= PID.rdoorR) this.mask |= 1 << id + PID.doorGlassL - PID.doorL; const P = this.B.parts[id]; this.pieces.push({ id, ...this.launch(P.c, P.s, h, id) }); }
  launch(c, s, h, id) { const p = this.world(c, h.pose), [x, , z, yaw, vx, vz] = h.pose, r = i => hash(id * 7.3 + i + (h.t % 97) * 3.1), dx = p[0] - x, dz = p[2] - z, l = Math.hypot(dx, dz) || 1, m = Math.min(...s), kick = 0.6 + h.k * 1.6; return { p, q: new THREE.Quaternion().setFromAxisAngle(UP, yaw), v: [vx * 0.8 + dx / l * kick * (1 + r(1)), 1 + r(2) * 2 * kick, vz * 0.8 + dz / l * kick * (1 + r(3))], w: [(r(4) - 0.5) * 9 * kick, (r(5) - 0.5) * 6 * kick, (r(6) - 0.5) * 9 * kick], h: m / 2, R: Math.max(...s) / 2, ax: s.indexOf(m), t: h.t, rest: false }; }
  // loose parts fly, bounce and settle on their broad side, in fixed steps so that they always land in the same place
  advance(T, height) {
    this.T = T; for (const d of [...this.pieces, ...this.wheels]) while (d && !d.rest && d.t + STEP <= T) {
      d.t += STEP; const { p, v, w } = d; v[1] -= 9.81 * STEP; for (let k = 0; k < 3; k++) p[k] += v[k] * STEP; const s = Math.hypot(...w); if (s > 1e-3) d.q.premultiply(Q0.setFromAxisAngle(V0.set(w[0] / s, w[1] / s, w[2] / s), s * STEP)); V0.set(+(d.ax === 0), +(d.ax === 1), +(d.ax === 2)).applyQuaternion(d.q); const up = Math.abs(V0.y), reach = up * d.h + Math.sqrt(Math.max(0, 1 - up * up)) * d.R * 0.75, g = height(p[0], p[2], p[1] + 0.6); if (p[1] - reach >= g) continue;
      p[1] = g + reach; v[1] = v[1] < -0.8 ? -v[1] * 0.3 : Math.max(0, v[1]); const f = Math.exp(-STEP * 4), k = Math.exp(-STEP * 7); v[0] *= f; v[2] *= f; for (let i = 0; i < 3; i++) w[i] *= k; const l = Math.hypot(V0.x, V0.z); if (l > 0.03) { const e = V0.y < 0 ? -1 : 1; d.q.premultiply(Q0.setFromAxisAngle(V1.set(-V0.z / l * e, 0, V0.x / l * e), Math.min(Math.asin(Math.min(1, l)), STEP * 5))); } else if (Math.hypot(...v) < 0.2) d.rest = true;
    }
  }
  get lid() { if (!this.pop) return 0; const t = Math.max(0, this.T - this.pop.t); return this.pop.a * (1 - Math.exp(-t * 3.2) * Math.cos(t * 11)); } // the bonnet springs open and settles
}
// all wrecks in one small 3D texture, a slot each. The slots go to the wrecks drawn most recently
export class WreckAtlas {
  constructor() { this.data = new Uint16Array(COUNT * SLOTS * 4); this.tex = new THREE.Data3DTexture(this.data, N[0], N[1] * SLOTS, N[2]); Object.assign(this.tex, { format: THREE.RGBAFormat, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); this.tex.needsUpdate = true; this.own = Array(SLOTS).fill(null); this.tick = 0; this.uploads = 0; this.u = { uW: { value: this.tex } }; }
  slot(w) {
    w.used = this.tick; if (this.own[w.slot] !== w) { let s = this.own.indexOf(null); if (s < 0) { s = 0; this.own.forEach((o, i) => { if (o.used < this.own[s].used) s = i; }); if (this.own[s].used >= this.tick) return -1; } this.own[s] = w; w.slot = s; w.dirty = true; }
    if (w.dirty) { w.dirty = false; const f = THREE.DataUtils.toHalfFloat, row = N[0] * 4; for (let k = 0; k < N[2]; k++) for (let j = 0; j < N[1]; j++) { const a = (k * N[1] + j) * row, b = (k * N[1] * SLOTS + w.slot * N[1] + j) * row; for (let i = 0; i < row; i++) this.data[b + i] = f(w.d[a + i]); } this.tex.needsUpdate = true; this.uploads++; } return w.slot;
  }
  free(w) { if (this.own[w.slot] === w) this.own[w.slot] = null; w.slot = -1; }
  dispose() { this.tex.dispose(); }
}
// aP: which part a point belongs to, and the bonnet hinge. aX: wreck slot, missing parts (or minus the only part to show), bonnet angle
const HEAD = `attribute vec3 aP, aX; uniform highp sampler3D uW; float wA; vec3 wP;
vec3 bendW(vec3 p, out float w) { vec3 n = vec3(${N.join('., ')}.), q = clamp((p - vec3(${LO.map(v => v.toFixed(3))})) / vec3(${SZ.map(v => v.toFixed(3))}), 0., 1.) * (n - 1.) + .5; q.y += n.y * floor(aX.x + .5); vec4 d = texture(uW, q / vec3(n.x, n.y * ${SLOTS}., n.z)); w = d.a; vec3 k = p * vec3(17., 21., 19.); return p + d.xyz + vec3(sin(k.y + k.z * 1.3), sin(k.x * 1.2 + k.z * .9) + .6 * sin(k.z * 2.7 + k.x), sin(k.x + k.y * 1.4)) * .016 * w; }
vec3 lidW(vec3 v) { float c = cos(aX.z), s = sin(aX.z); return vec3(v.x, v.y * c + v.z * s, v.z * c - v.y * s); }
bool goneW() { int p = int(aP.x + .5), m = int(aX.y); return m < 0 ? p != -m : p > 0 && ((m >> p) & 1) == 1; }`;
export function wreckable(mat, u, kind = '') {
  const base = mat.onBeforeCompile, key = mat.customProgramCacheKey?.() || ''; mat.onBeforeCompile = (s, r) => { base.call(mat, s, r); Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + (kind ? 'varying float vW; varying vec3 vQ;\n' : '') + HEAD).replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\nif (aX.x > -.5) { vec3 bn = objectNormal, bt = normalize(abs(bn.y) < .9 ? cross(bn, vec3(0., 1., 0.)) : cross(bn, vec3(1., 0., 0.))), bb = cross(bn, bt); float w1; vec3 g = bendW(position, wA); if (wA > .003) objectNormal = normalize(cross(bendW(position + bt * .06, w1) - g, bendW(position + bb * .06, w1) - g)); if (aP.x == 1. && aX.z != 0.) objectNormal = lidW(objectNormal); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nwA = 0.; if (aX.x > -.5) { transformed = bendW(position, wA); if (aP.x == 1. && aX.z != 0.) { vec3 h = vec3(0., aP.yz), o = bendW(h, wP.x); transformed = o + lidW(transformed - o); } if (goneW()) transformed = vec3(0.); }${kind ? ' vQ = position; vW = wA;' : ''}`);
    if (kind) s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + NOISE).replace('#include <map_fragment>', '#include <map_fragment>\n' + (kind === 'glass' ? GLASS : PAINT.slice(PAINT.indexOf('if (vW')))); };
  mat.customProgramCacheKey = () => key + 'wreck' + kind; return mat;
}
