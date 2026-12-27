import { clamp, lerp, DEG } from '../core/util.js';
import { surfIndex } from '../vehicle/TireModel.js';
import { ENVS } from './Environments.js';
// Turns editor nodes into evenly spaced road samples through cubic Bezier segments. Samples carry the full road frame.
export const SPACING = 2;
let RID = 1;
export const nextRoadId = () => RID++;
export function bezierHandles(nodes, closed) {
  const n = nodes.length;
  return nodes.map((p, i) => {
    const a = nodes[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = nodes[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    let tx = b.x - a.x, tz = b.z - a.z; const da = Math.hypot(p.x - a.x, p.z - a.z), db = Math.hypot(b.x - p.x, b.z - p.z), h = Math.hypot(tx, tz) || 1; tx /= h; tz /= h;
    const run = da + db || 1, slope = (b.y - a.y) / run;
    return { tx, tz, slope, in: da * 0.36 * p.curv, out: db * 0.36 * p.curv };
  });
}
const bez = (a, b, c, d, t) => { const u = 1 - t; return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d; };
export function finishSamples(S, closed) {
  const n = S.length;
  let s = S[0].s || 0;
  for (let i = 0; i < n; i++) {
    const a = S[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = S[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], c = S[i];
    let tx = b.x - a.x, tz = b.z - a.z; const l = Math.hypot(tx, tz) || 1; c.tx = tx / l; c.tz = tz / l; c.nx = c.tz; c.nz = -c.tx;
    c.gy = (b.y - a.y) / l;
    if (i) s += Math.hypot(c.x - S[i - 1].x, c.z - S[i - 1].z); c.s = s;
    c.prev = i ? S[i - 1] : closed ? S[n - 1] : null; c.next = i < n - 1 ? S[i + 1] : closed ? S[0] : null;
  }
  for (const c of S) { const a = c.prev || c, b = c.next || c, d = Math.atan2(a.tz * b.tx - a.tx * b.tz, a.tx * b.tx + a.tz * b.tz); c.k = d / (a === c || b === c ? SPACING : SPACING * 2); }
  return S;
}
export function sampleRoad(road, env) {
  const { nodes, closed } = road, E = ENVS[env], H = bezierHandles(nodes, closed), out = [], rid = nextRoadId(), n = nodes.length;
  // pass 1: dense Bezier evaluation; pass 2: arc-length resample
  const dense = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = nodes[i], b = nodes[(i + 1) % n], ha = H[i], hb = H[(i + 1) % n], len = Math.hypot(b.x - a.x, b.z - a.z), N = Math.max(4, Math.ceil(len / 1.2));
    for (let j = 0; j < N; j++) {
      const t = j / N;
      dense.push({ x: bez(a.x, a.x + ha.tx * ha.out, b.x - hb.tx * hb.in, b.x, t), z: bez(a.z, a.z + ha.tz * ha.out, b.z - hb.tz * hb.in, b.z, t), y: bez(a.y, a.y + ha.slope * len * 0.33, b.y - hb.slope * len * 0.33, b.y, t), i, t });
    }
  }
  dense.push(closed ? { ...dense[0], i: n - 1, t: 1 } : { x: nodes[n - 1].x, y: nodes[n - 1].y, z: nodes[n - 1].z, i: n - 2, t: 1 });
  let total = 0; const cum = [0]; for (let i = 1; i < dense.length; i++) cum.push(total += Math.hypot(dense[i].x - dense[i - 1].x, dense[i].z - dense[i - 1].z));
  const count = Math.max(3, Math.round(total / SPACING)); let j = 0;
  for (let i = 0; i < (closed ? count : count + 1); i++) {
    const s = total * i / count; while (j < cum.length - 2 && cum[j + 1] < s) j++;
    const f = clamp((s - cum[j]) / (cum[j + 1] - cum[j] || 1), 0, 1), p = dense[j], q = dense[j + 1];
    const t = q.i === p.i ? lerp(p.t, q.t, f) : lerp(p.t, 1, f), a = nodes[p.i], b = nodes[(p.i + 1) % n], e = t * t * (3 - 2 * t), near = t < 0.5 ? a : b;
    out.push({ x: lerp(p.x, q.x, f), y: lerp(p.y, q.y, f), z: lerp(p.z, q.z, f), hw: lerp(a.w, b.w, e) / 2, sl: -Math.tan(lerp(a.bank, b.bank, e) * DEG), surf: surfIndex(near.surf), grip: lerp(a.grip, b.grip, e), rough: lerp(a.rough, b.rough, e), wet: lerp(a.wet, b.wet, e), bl: near.bl, br: near.br, sh: E.sh, rid, mark: road.mark, bridge: road.bridge, node: p.i });
  }
  finishSamples(out, closed);
  // positive bank in the editor raises the outside of whichever way the road bends
  const half = 8; const sgn = out.map((c, i) => { let k = 0; for (let d = -half; d <= half; d++) k += out[closed ? (i + d + out.length) % out.length : clamp(i + d, 0, out.length - 1)].k; return clamp(k / (2 * half + 1) * 160, -1, 1); });
  out.forEach((c, i) => c.sl *= sgn[i]);
  out.length_ = total; return out;
}
