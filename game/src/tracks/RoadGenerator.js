import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ENVS } from './Environments.js';
import { SURFACES } from '../vehicle/TireModel.js';
import { groundMaterial, propMaterial } from '../graphics/Materials.js';
import { part, box, instanceGroup, disposeInstances, propSolid } from './Props.js';
// Builds the visible road from spline samples: surface, painted shoulder, blended verge, barriers and lamp posts.
const DIV = 10;
function ribbon(S, lats, heightFn, attrs, ox, oy, oz) { // S includes one overlapping sample at the end
  const n = S.length, m = lats(S[0]).length, pos = new Float32Array(n * m * 3), nor = new Float32Array(n * m * 3), uv = new Float32Array(n * m * 2), rd = new Float32Array(n * m * 4), wt = new Float32Array(n * m), idx = [];
  const s0 = Math.floor(S[0].s / 24) * 24;
  for (let i = 0; i < n; i++) {
    const s = S[i], L = lats(s), sAlong = i && s.s < S[i - 1].s ? S[i - 1].s + 2 : s.s; // closed loops wrap at the last quad
    for (let j = 0; j < m; j++) {
      const k = i * m + j, lat = L[j], x = s.x + s.nx * lat, z = s.z + s.nz * lat, y = heightFn(s, lat, x, z, j);
      pos[k * 3] = x - ox; pos[k * 3 + 1] = y - oy; pos[k * 3 + 2] = z - oz; uv[k * 2] = lat; uv[k * 2 + 1] = sAlong - s0;
      const il = 1 / Math.sqrt(1 + s.sl * s.sl + s.gy * s.gy); nor[k * 3] = (-s.sl * s.nx - s.gy * s.tx) * il; nor[k * 3 + 1] = il; nor[k * 3 + 2] = (-s.sl * s.nz - s.gy * s.tz) * il;
      attrs(s, lat, x, z, rd, k * 4); wt[k] = s.wet;
      if (i < n - 1 && j < m - 1) { const a = k, b = k + 1, c = k + m, d = c + 1; idx.push(a, c, b, b, c, d); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aRoad', new THREE.BufferAttribute(rd, 4)); g.setAttribute('aWet', new THREE.BufferAttribute(wt, 1));
  g.setIndex(pos.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(idx), 1) : idx); g.computeBoundingSphere(); return g;
}
const between = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
function railGeometry(S, side, type, world, ox, oy, oz) {
  const pr = type === 1 ? [[0, 0.42], [-0.05, 0.47], [0, 0.53], [0, 0.61], [-0.05, 0.67], [0, 0.73], [0.03, 0.73], [0.03, 0.42]] : type === 2 ? [[-0.3, -0.1], [-0.28, 0.12], [-0.12, 0.35], [-0.09, 0.95], [0.09, 0.95], [0.3, -0.1]] : [[-0.35, -0.1], [-0.4, 0.2], [-0.33, 0.5], [-0.4, 0.75], [-0.2, 1.02], [0.2, 1.02], [0.4, 0.5], [0.35, -0.1]];
  const parts = [], n = S.length, m = pr.length, pos = new Float32Array(n * m * 3), uv = new Float32Array(n * m * 2), idx = [];
  S.forEach((s, i) => { const lat = side * (s.hw + s.sh), hy = s.y + side * s.hw * s.sl; pr.forEach(([a, h], j) => { const l = lat + side * a, k = i * m + j; pos[k * 3] = s.x + s.nx * l - ox; pos[k * 3 + 1] = hy + h - oy; pos[k * 3 + 2] = s.z + s.nz * l - oz; uv[k * 2] = s.s; uv[k * 2 + 1] = h;
    if (i < n - 1 && j < m - 1) { const a = k, b = k + 1, c = k + m, d = c + 1; side > 0 ? idx.push(a, c, b, b, c, d) : idx.push(a, b, c, b, d, c); } }); });
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  g = part(g, type === 1 ? '#b4b8ba' : type === 2 ? '#a9a69f' : '#202123');
  if (type === 3) { const c = g.attributes.color, p = g.attributes.uv; for (let i = 0; i < c.count; i++) if (Math.floor(p.getX(i) / 6) % 2 === 0 && p.getY(i) > 0.4) c.setXYZ(i, 0.55, 0.04, 0.03); }
  if (type === 2) { const c = g.attributes.color, p = g.attributes.uv; for (let i = 0; i < c.count; i++) if (p.getY(i) < 0.13) c.setXYZ(i, 0.22, 0.21, 0.2); }
  parts.push(g);
  if (type === 1) S.forEach((s, i) => { if (i % 2 || i === n - 1) return; const l = side * (s.hw + s.sh + 0.08); parts.push(part(box(0.1, 0.95, 0.1), '#787d80', { p: [s.x + s.nx * l - ox, s.y + side * s.hw * s.sl + 0.27 - oy, s.z + s.nz * l - oz], r: [0, Math.atan2(s.tx, s.tz), 0] })); if (i % 8 === 0) parts.push(part(box(0.05, 0.1, 0.02), side > 0 ? '#ff5a1e' : '#fff2d8', { p: [s.x + s.nx * (l - side * 0.12) - ox, s.y + side * s.hw * s.sl + 0.58 - oy, s.z + s.nz * (l - side * 0.12) - oz], r: [0, Math.atan2(s.tx, s.tz), 0], e: 1.2 })); });
  return parts;
}
export class RoadChunk {
  constructor(S, world, { env, order = 0, lamps = true, owner }) {
    this.group = new THREE.Group(); this.owner = owner; this.world = world; this.lamps = []; const E = ENVS[env], o = S[0], ox = o.x, oy = o.y, oz = o.z, g = this.group; g.position.set(ox, oy, oz); this.geos = []; this.center = S[S.length >> 1];
    const lift = 0.006 + (order % 6) * 0.004;
    const add = (geo, mat, cast) => { const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.castShadow = !!cast; m.matrixAutoUpdate = false; g.add(m); this.geos.push(geo); return m; };
    // split where the surface changes so each section uses its own material
    let i0 = 0; while (i0 < S.length - 1) {
      let i1 = i0 + 1; while (i1 < S.length - 1 && S[i1].surf === S[i0].surf) i1++;
      const run = S.slice(i0, i1 + 1), name = SURFACES[S[i0].surf].id;
      const geo = ribbon(run, s => between(-s.hw, s.hw, DIV), (s, lat, x, z) => { const h = world.hard(x, z, s.y + 0.8 + Math.abs(lat * s.sl)); return (h > -1e8 ? h : s.y + lat * s.sl) + lift; }, (s, lat, x, z, a, k) => { a[k] = s.hw; a[k + 1] = s.mark; a[k + 2] = s.k; a[k + 3] = lat; if (s.mark && world.multi && world.multi(x, z, s)) a[k + 1] = 0; }, ox, oy, oz);
      const mesh = add(geo, groundMaterial(name, 'road')); mesh.userData.road = true; mesh.renderOrder = order; i0 = i1;
    }
    for (const side of [-1, 1]) {
      const lat = f => s => side > 0 ? f(s) : f(s).map(v => -v).reverse();
      add(ribbon(S, lat(s => [s.hw, s.hw + s.sh * 0.5, s.hw + s.sh]), (s, l) => s.y + side * s.hw * s.sl + (Math.abs(l) - s.hw) * side * s.sl + lift - 0.003, (s, l, x, z, a, k) => { a[k] = s.hw; a[k + 3] = l; }, ox, oy, oz), groundMaterial(E.shoulder, 'shoulder'));
      if (!o.bridge) add(ribbon(S, lat(s => [s.hw + s.sh, s.hw + s.sh + 1.4, s.hw + s.sh + 3.2, s.hw + s.sh + 5.6]), (s, l, x, z) => { const e = Math.abs(l) - s.hw - s.sh; return e < 0.01 ? s.y + side * s.hw * s.sl + s.sh * side * side * s.sl * side + lift - 0.004 : world.terrain(x, z) - (e > 5 ? 0.35 : 0.0) + 0.01; }, (s, l, x, z, a, k) => { a[k] = s.hw; a[k + 3] = l; }, ox, oy, oz), groundMaterial(E.ground, 'verge')).geometry.computeVertexNormals();
      else { const w = [], hy = s => s.y + side * (s.hw + s.sh) * s.sl; for (let i = 0; i < S.length - 1; i++) { const a = S[i], b = S[i + 1], l = side * (a.hw + a.sh), dy = Math.min(0.9, Math.max(0.1, hy(a) - world.terrain(a.x, a.z))); w.push(part(box(0.3, dy, Math.hypot(b.x - a.x, b.z - a.z) + 0.15), '#9a978f', { p: [(a.x + b.x) / 2 + a.nx * l - ox, (hy(a) + hy(b)) / 2 - dy / 2 - oy - 0.01, (a.z + b.z) / 2 + a.nz * l - oz], r: [-Math.atan(a.gy), Math.atan2(a.tx, a.tz), 0] })); if (i % 9 === 4 && hy(a) - world.terrain(a.x, a.z) > 2.2 && side > 0 && !world.city?.inside(a.x, a.z)) { const H = a.y - world.terrain(a.x, a.z); w.push(part(box(a.hw * 1.6, H, 0.8), '#8d8a83', { p: [a.x - ox, a.y - H / 2 - 0.5 - oy, a.z - oz], r: [0, Math.atan2(a.tx, a.tz), 0] })); } } add(mergeGeometries(w), propMaterial(), true); }
      let a = 0; while (a < S.length - 1) { const t = side > 0 ? S[a].bl : S[a].br; let b = a + 1; while (b < S.length - 1 && (side > 0 ? S[b].bl : S[b].br) === t) b++; if (t) add(mergeGeometries(railGeometry(S.slice(a, b + 1), side, t, world, ox, oy, oz)), propMaterial(t === 1 ? 'd' : ''), true); a = b; }
    }
    if (E.lamps && lamps) {
      const list = [], every = Math.round(E.lamps / 2);
      S.slice(0, -1).forEach(s => { const q = Math.round(s.s / 2); if (q % every) return; const side = (q / every) % 2 ? 1 : -1, l = side * (s.hw + s.sh + 0.5), x = s.x + s.nx * l, z = s.z + s.nz * l, y = s.y + side * s.hw * s.sl - 0.1, r = Math.atan2(-side * s.nx, -side * s.nz); if (world.multi && world.multi(x, z, s)) return; list.push({ t: 'lamp', x, y, z, r, s: 1 }); this.lamps.push({ x: x + Math.sin(r) * 1.9, y: y + 7.3, z: z + Math.cos(r) * 1.9, c: '#ffc98a' }); world.addSolid(propSolid('lamp', x, y, z, r, 1, owner)); });
      if (list.length) { this.inst = instanceGroup(list, ox, oy, oz); this.inst.position.set(0, 0, 0); g.add(this.inst); }
    }
    const gate = S.find(s => s.gate); if (gate) { const w = (gate.hw + gate.sh + 0.4) / 9, y = gate.y; const list = [{ t: 'arch', x: gate.x, y, z: gate.z, r: Math.atan2(gate.tx, gate.tz), s: w }]; this.gate = instanceGroup(list, ox, oy, oz); this.gate.position.set(0, 0, 0); g.add(this.gate); for (const d of [-1, 1]) world.addSolid({ x: gate.x + gate.nx * 9 * w * d, z: gate.z + gate.nz * 9 * w * d, y0: y, y1: y + 6, r: 0.35, owner, kind: 'post' }); }
  }
  dispose() { this.group.removeFromParent(); this.geos.forEach(g => g.dispose()); if (this.inst) disposeInstances(this.inst); if (this.gate) disposeInstances(this.gate); this.world.removeSolids(this.owner); }
}
export function buildPad(p, world) {
  const g = new THREE.Group(), n = Math.max(1, Math.round(p.w / 12)), m = Math.max(1, Math.round(p.d / 12)), geo = new THREE.PlaneGeometry(p.w, p.d, n, m).rotateX(-Math.PI / 2), k = geo.attributes.position.count, rd = new Float32Array(k * 4), uv = geo.attributes.uv, P = geo.attributes.position;
  for (let i = 0; i < k; i++) { rd[i * 4] = p.w / 2; rd[i * 4 + 1] = p.mark ? 1 : 0; rd[i * 4 + 3] = P.getX(i); uv.setXY(i, P.getX(i), P.getZ(i)); }
  geo.setAttribute('aRoad', new THREE.BufferAttribute(rd, 4)); geo.setAttribute('aWet', new THREE.BufferAttribute(new Float32Array(k).fill(p.wet), 1));
  const mesh = new THREE.Mesh(geo, groundMaterial(p.surf, 'road')); mesh.receiveShadow = true; mesh.userData.road = true; mesh.position.y = 0.004; g.add(mesh); const geos = [geo];
  const extra = [];
  if (p.y > 1.5) { extra.push(part(box(p.w, 0.5, p.d), '#8f8c86', { p: [0, -0.27, 0] })); for (const s of [-1, 1]) extra.push(part(box(0.3, 0.9, p.d), '#a5a29c', { p: [s * p.w / 2, 0.45, 0] })); extra.push(part(box(p.w, 0.9, 0.3), '#a5a29c', { p: [0, 0.45, -p.d / 2] })); }
  if (p.y > 1.5) { const c = Math.cos(p.r), sn = Math.sin(p.r), wall = (lx, lz, hx, hz) => world.addSolid({ x: p.x + lx * c + lz * sn, z: p.z - lx * sn + lz * c, y0: p.y - 0.2, y1: p.y + 1.6, hx, hz, c, sn, kind: 'wall', owner: 'pad' }); for (const s of [-1, 1]) wall(s * p.w / 2, 0, 0.2, p.d / 2); wall(0, -p.d / 2, p.w / 2, 0.2); }
  if (extra.length) { const e = mergeGeometries(extra); geos.push(e); const x = new THREE.Mesh(e, propMaterial()); x.castShadow = x.receiveShadow = true; g.add(x); }
  if (p.mark === 2) { // parking bays
    const l = []; for (let x = -p.w / 2 + 6; x < p.w / 2 - 6; x += 2.8) for (const z of [-p.d / 2 + 3, p.d / 2 - 3]) l.push(part(box(0.1, 0.01, 5), '#d9d7d0', { p: [x, 0.014, z] })); const e = mergeGeometries(l); geos.push(e); g.add(new THREE.Mesh(e, propMaterial())); }
  g.position.set(p.x, p.y, p.z); g.rotation.y = p.r; g.userData.dispose = () => { g.removeFromParent(); geos.forEach(x => x.dispose()); }; return g;
}
