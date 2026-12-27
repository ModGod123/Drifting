import * as THREE from 'three';
// Joins every triangle of a car into one mesh per material, sorted by panel, with smooth normals across curves and crisp ones at folds.
const CREASE = Math.cos(38 * Math.PI / 180), FLAT = new Set(['gap', 'plate', 'screen', 'mesh', 'mirror']);
export function finish(g) { // {material: [geometry with .part]} -> {material: {geometry, ranges: {panel: [start, count]}}}
  const out = {}; for (const mat in g) {
    const L = g[mat].slice().sort((a, b) => a.part < b.part ? -1 : a.part > b.part ? 1 : 0); let n = 0; for (const q of L) n += q.attributes.position.count; const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), R = {}; let o = 0;
    for (const q of L) { const c = q.attributes.position.count; P.set(q.attributes.position.array, o * 3); if (q.attributes.normal) N.set(q.attributes.normal.array, o * 3); if (q.attributes.uv) U.set(q.attributes.uv.array.subarray(0, c * 2), o * 2); const r = R[q.part]; r ? r[1] += c : R[q.part] = [o, c]; o += c; q.dispose(); }
    if (!FLAT.has(mat)) smoothNormals(P, N); const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.BufferAttribute(P, 3)); m.setAttribute('normal', new THREE.BufferAttribute(N, 3)); m.setAttribute('uv', new THREE.BufferAttribute(U, 2)); out[mat] = { geometry: m, ranges: R };
  } return out;
}
function smoothNormals(P, N) { // area-weighted average of the faces that meet at a point, ignoring faces across a fold
  const n = P.length / 3, F = new Float32Array(n), next = new Int32Array(n).fill(-1), size = 1 << Math.ceil(Math.log2(n * 1.5 + 16)), head = new Int32Array(size).fill(-1), key = new Int32Array(n * 3);
  const f = new Float32Array(n * 3); for (let i = 0; i < n; i += 3) { const a = i * 3, ux = P[a + 3] - P[a], uy = P[a + 4] - P[a + 1], uz = P[a + 5] - P[a + 2], vx = P[a + 6] - P[a], vy = P[a + 7] - P[a + 1], vz = P[a + 8] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z); for (let k = 0; k < 3; k++) { const j = a + k * 3; f[j] = l ? x / l : 0; f[j + 1] = l ? y / l : 0; f[j + 2] = l ? z / l : 0; F[i + k] = l; } }
  for (let i = 0; i < n; i++) { const x = key[i * 3] = Math.round(P[i * 3] * 4000), y = key[i * 3 + 1] = Math.round(P[i * 3 + 1] * 4000), z = key[i * 3 + 2] = Math.round(P[i * 3 + 2] * 4000), h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (size - 1); next[i] = head[h]; head[h] = i; }
  for (let i = 0; i < n; i++) { const i3 = i * 3, X = key[i3], Y = key[i3 + 1], Z = key[i3 + 2], a = f[i3], b = f[i3 + 1], c = f[i3 + 2]; if (!F[i]) { N[i3 + 1] = 1; continue; } let sx = 0, sy = 0, sz = 0; const h = (Math.imul(X, 73856093) ^ Math.imul(Y, 19349663) ^ Math.imul(Z, 83492791)) & (size - 1); for (let j = head[h]; j >= 0; j = next[j]) { const q = j * 3; if (key[q] !== X || key[q + 1] !== Y || key[q + 2] !== Z) continue; let d = f[q] * a + f[q + 1] * b + f[q + 2] * c; const w = d < 0 && d < -CREASE ? -F[j] : d > CREASE ? F[j] : 0; if (!w) continue; sx += f[q] * w; sy += f[q + 1] * w; sz += f[q + 2] * w; } const l = Math.hypot(sx, sy, sz) || 1; N[i3] = sx / l; N[i3 + 1] = sy / l; N[i3 + 2] = sz / l; }
}
export function creased(g) { g = g.index ? g.toNonIndexed() : g; g.computeVertexNormals(); smoothNormals(g.attributes.position.array, g.attributes.normal.array); return g; }
