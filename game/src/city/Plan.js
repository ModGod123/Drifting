import { clamp, lerp, smooth, fbm, rng } from '../core/util.js';
// The city on paper: streets, blocks, districts, special places and the big roads around them.
// Physics, scenery, traffic and the map all read this one plan, so they always agree. Same city every time.
const run = (a, gaps) => gaps.reduce((o, g) => (o.push(o.at(-1) + g), o), [a]);
export const XS = run(-700, [110, 120, 130, 110, 100, 110, 120, 110, 130, 120, 110, 130]), ZS = run(-640, [120, 110, 120, 130, 110, 100, 110, 120, 110, 130, 120]);
export const VW = XS.map((_, i) => i % 3 === 0 ? 20 : 14), HW = ZS.map((_, j) => j === 5 ? 34 : [0, 3, 8, 11].includes(j) ? 20 : 14); // street widths
const NI = XS.length - 1, NJ = ZS.length - 1, KERB = 0.13, QUAY = 26, PAVE = 5;
export const BOUND = { x0: XS[0] - VW[0] / 2 - QUAY, x1: XS[NI] + VW[NI] / 2 + PAVE, z0: ZS[0] - HW[0] / 2 - PAVE, z1: ZS[NJ] + HW[NJ] / 2 + PAVE };
const RX = BOUND.x1 + 70, RZ0 = BOUND.z0 - 70, RZ1 = BOUND.z1 + 70, SEA = -3; export const RING = { x: RX, z0: RZ0, z1: RZ1, bx: BOUND.x0 - 130 };
export const DISTRICTS = {
  docks: { name: 'Kurogane Docks', c: '#5d6c78' }, harbour: { name: 'Old Harbour', c: '#7a6a5c' }, neon: { name: 'Kogane Lights', c: '#8a4f7d' }, downtown: { name: 'Shirogane Centre', c: '#4f6f9a' }, midtown: { name: 'Midtown', c: '#5b7a8a' }, uptown: { name: 'North Rise', c: '#7c7f96' },
  arena: { name: 'Arena Park', c: '#9a7a45' }, oldtown: { name: 'Lantern Town', c: '#96604a' }, flats: { name: 'Sakura Court', c: '#80906a' }, homes: { name: 'Willow Heights', c: '#6d8a5c' }, park: { name: 'Midori Park', c: '#3f7a4a' }, strip: { name: 'Eastgate Strip', c: '#94805a' },
};
const MERGE = [{ i0: 7, i1: 8, j0: 6, j1: 7, d: 'park', kind: 'park' }, { i0: 9, i1: 10, j0: 1, j1: 2, d: 'arena', kind: 'arena' }, { i0: 0, i1: 1, j0: 3, j1: 4, d: 'docks', kind: 'yard' }];
const SPECIAL = { '3,3': 'carpark', '9,3': 'petrol', '5,9': 'petrol', '1,7': 'market', '5,5': 'plaza', '10,3': 'retail', '9,0': 'retail', '10,0': 'retail', '11,1': 'retail', '11,3': 'retail' };
const district = (i, j) => i < 2 ? (j < 6 ? 'docks' : 'harbour') : i >= 9 ? (j < 4 ? 'strip' : 'homes') : j >= 8 ? (i < 7 ? 'oldtown' : 'flats') : j === 0 ? 'uptown' : (i <= 5 && j <= 3) ? 'neon' : (i >= 3 && i <= 6 && j >= 4) || (i === 7 && j <= 5 && j >= 4) ? 'downtown' : 'midtown';
export const BLOCKS = [], CELL = Array.from({ length: NI }, () => Array(NJ).fill(null));
{ const add = (i0, i1, j0, j1, d, kind) => { const b = { id: BLOCKS.length, i0, i1, j0, j1, d, kind, x0: XS[i0] + VW[i0] / 2, x1: XS[i1 + 1] - VW[i1 + 1] / 2, z0: ZS[j0] + HW[j0] / 2, z1: ZS[j1 + 1] - HW[j1 + 1] / 2, r: kind === 'yard' ? 8 : 5.5, low: kind === 'yard' || kind === 'petrol' || kind === 'retail' }; b.x = (b.x0 + b.x1) / 2; b.z = (b.z0 + b.z1) / 2; b.w = b.x1 - b.x0; b.h = b.z1 - b.z0; BLOCKS.push(b); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) CELL[i][j] = b; };
  for (const m of MERGE) add(m.i0, m.i1, m.j0, m.j1, m.d, m.kind); for (let i = 0; i < NI; i++) for (let j = 0; j < NJ; j++) if (!CELL[i][j]) add(i, i, j, j, district(i, j), SPECIAL[i + ',' + j] || (district(i, j) === 'docks' ? 'port' : 'lots')); }
export const byKind = k => BLOCKS.find(b => b.kind === k);
// a street piece exists unless a merged block covers it
export const segV = (i, j) => j >= 0 && j < NJ && i >= 0 && i <= NI && !(i > 0 && i < NI && CELL[i - 1][j] === CELL[i][j]);
export const segH = (i, j) => i >= 0 && i < NI && j >= 0 && j <= NJ && !(j > 0 && j < NJ && CELL[i][j - 1] === CELL[i][j]);
export const JUNCTIONS = []; { for (let i = 0; i <= NI; i++) for (let j = 0; j <= NJ; j++) { const e = [segV(i, j - 1), segV(i, j), segH(i - 1, j), segH(i, j)]; if (e.filter(Boolean).length > 1) JUNCTIONS.push({ i, j, e, x: XS[i], z: ZS[j], hx: VW[i] / 2, hz: HW[j] / 2, phase: (i * 3 + j * 5) % 4 }); } }
// where a street runs out of town to meet the ring road
export const MOUTHS = [[3, 0], [6, 0], [9, 0], [3, 1], [6, 1], [9, 1]].map(([i, n]) => ({ v: 1, c: XS[i], w: VW[i], n })).concat([3, 5, 8].map(j => ({ v: 0, c: ZS[j], w: HW[j] > 24 ? 20 : HW[j], n: 1 })));
// ---- hills east of town
const KX = RX + 330, KZ = ZS[5] + 30, TOP = 50;
export const base = (x, z) => { const wild = smooth(0, 120, Math.max(x - RX - 20, z - RZ1 - 20, RZ0 - 20 - z)), k = Math.hypot(x - KX, (z - KZ) * 1.05); let h = wild * (fbm(x / 210 + 3, z / 210, 3) * 26 - 7 + (fbm(x / 60, z / 60 + 5, 2) - 0.5) * 6); h = Math.max(h * smooth(0.9, 0.2, Math.exp(-((k / 230) ** 2))), 0) + TOP * Math.min(1, 1.22 * Math.exp(-((k / 185) ** 2))) * smooth(RX + 12, RX + 90, x); return lerp(-11, h, smooth(BOUND.x0 - 16, BOUND.x0 - 1, x)); };
// ---- spline roads in the same format as every other track
const N = (x, z, y = 0, o = {}) => ({ x, z, y, w: 16, bl: 1, br: 1, ...o });
function ring() {
  const L = [], c = 85, side = (a, b, at, mk) => { const dir = Math.sign(b - a), pts = []; const open = at.map(m => m).sort((p, q) => (p - q) * dir); let s = a; for (const m of open) { pts.push([m - 60 * dir, 1, m], [m - 34 * dir, 1], [m - 12 * dir, 0], [m + 12 * dir, 0], [m + 34 * dir, 1]); } pts.unshift([a, 1]); pts.push([b, 1]); const out = [pts[0]]; for (const p of pts.slice(1)) { while ((p[0] - out.at(-1)[0]) * dir > 105) out.push([out.at(-1)[0] + dir * 80, 1]); if ((p[0] - out.at(-1)[0]) * dir > 8) out.push(p); } return out.map(([v, r]) => { const near = Math.min(...at.map(m => Math.abs(v - m)), 999), y = near < 70 ? 0 : 1.6 + 1.4 * Math.sin(v * 0.013); return mk(v, r, y); }); };
  const X = [3, 6, 9].map(i => XS[i]), Z = [3, 5, 8].map(j => ZS[j]);
  L.push(...side(BOUND.x0 + 30, RX - c, X, (v, r, y) => N(v, RZ1, y, { bl: r }))); L.push(N(RX - c * 0.29, RZ1 - c * 0.29, 1, { bank: 4 }));
  L.push(...side(RZ1 - c, RZ0 + c, Z, (v, r, y) => N(RX, v, y, { bl: r, br: Math.abs(v - ZS[5]) < 13 ? 0 : 1 }))); L.push(N(RX - c * 0.29, RZ0 + c * 0.29, 1, { bank: 4 })); L.push(...side(RX - c, BOUND.x0 + 30, X, (v, r, y) => N(v, RZ0, y, { bl: r }))); return L;
}
function bridge() { const bx = RING.bx, c = 95, L = [N(BOUND.x0 + 62, RZ0, 1.6 + 1.4 * Math.sin((BOUND.x0 + 62) * 0.013)), N(BOUND.x0 + 10, RZ0, 1.4), N(bx + c, RZ0, 4), N(bx + c * 0.29, RZ0 + c * 0.29, 6.5)]; for (let k = 0; k <= 8; k++) { const z = lerp(RZ0 + c, RZ1 - c, k / 8); L.push(N(bx, z, 9 + 9 * Math.sin(k / 8 * Math.PI))); } L.push(N(bx + c * 0.29, RZ1 - c * 0.29, 6.5), N(bx + c, RZ1, 4), N(BOUND.x0 + 10, RZ1, 1.4), N(BOUND.x0 + 62, RZ1, 1.6 + 1.4 * Math.sin((BOUND.x0 + 62) * 0.013))); return L.map(n => ({ ...n, bl: 2, br: 2 })); }
const FZ = ZS[5]; export const FLY = { z: FZ, x0: XS[2] + 26, x1: XS[10] - 26, top: 6.6, hw: 5, rise: 74 };
function flyover() { const { x0, x1, top, rise } = FLY, o = { w: 10, bl: 2, br: 2 }, f = t => top * smooth(0, 1, t), L = [N(x0 - 10, FZ, 0.01, { ...o, bl: 0, br: 0 }), N(x0, FZ, 0.03, { ...o, bl: 0, br: 0 })]; for (const t of [0.25, 0.5, 0.75, 1]) L.push(N(x0 + rise * t, FZ, f(t), o)); for (let x = x0 + rise + 70; x < x1 - rise - 40; x += 70) L.push(N(x, FZ, top, o)); for (const t of [1, 0.75, 0.5, 0.25]) L.push(N(x1 - rise * t, FZ, f(t), o)); L.push(N(x1, FZ, 0.03, { ...o, bl: 0, br: 0 }), N(x1 + 10, FZ, 0.01, { ...o, bl: 0, br: 0 })); return L; }
function kasa() { // switchbacks to the lookout
  const P = [[0, 0], [34, 0], [90, 14], [150, 70], [150, 150], [205, 205], [290, 190], [330, 235], [410, 215], [430, 130], [380, 100], [300, 118], [235, 95], [235, 30], [290, 0], [360, 22], [440, 10], [470, -70], [420, -130], [330, -120], [262, -150], [205, -95], [250, -50], [325, -58], [380, -20], [352, 40], [322, 62]].map(([x, z]) => [RX + x, FZ + z]); let y = P.map(([x, z], i) => i < 2 ? 0 : base(x, z) + 0.7); for (let k = 0; k < 6; k++) y = y.map((v, i) => i < 2 ? 0 : i > y.length - 3 ? v : (y[i - 1] + 2 * v + y[i + 1]) / 4); return P.map(([x, z], i) => N(x, z, y[i], { w: i < 2 ? 14 : i > P.length - 3 ? 24 : 9.5, bl: i < 2 ? 0 : 1, br: i < 2 ? 0 : 1 }));
}
const spur = m => { const o = { w: m.w - 2, bl: 0, br: 0 }; if (m.v) { const a = m.n ? BOUND.z1 - 8 : BOUND.z0 + 8, b = m.n ? RZ1 : RZ0, k = Math.sign(b - a); return [N(m.c, a, 0.005, o), N(m.c, a + 25 * k, 0.01, o), N(m.c, b - 26 * k, 0.01, o), N(m.c, b - 5 * k, 0.005, o)]; } return [N(BOUND.x1 - 8, m.c, 0.005, o), N(BOUND.x1 + 17, m.c, 0.01, o), N(RX - 26, m.c, 0.01, o), N(RX - 5, m.c, 0.005, o)]; };
// ---- three-storey car park: decks are flat pads, ramps are short bridge roads
const CP = byKind('carpark'); export const DECK = 3.6, PARK = { x: CP.x, z: CP.z, w: 76, d: 34, s: 10.5, block: CP };
export const PADS = [], RAMPS = []; { const { x, z, w, d, s } = PARK, W = w / 2, D = d / 2; for (let k = 1; k <= 3; k++) { const y = KERB + DECK * k, n = k % 2 ? 1 : -1; PADS.push({ x, y, z, w, d, r: 0, surf: 'concrete', grip: 1, wet: 0, roof: k < 3 }); PADS.push({ x: x + n * (W - 13), y, z: z + n * (D + s / 2), w: 26, d: s, r: 0, surf: 'concrete', grip: 1, wet: 0, roof: k < 3 }); if (k < 3) PADS.push({ x: x + n * (W - 8), y, z: z - n * (D + s / 2), w: 16, d: s, r: 0, surf: 'concrete', grip: 1, wet: 0, roof: true });
    const X = u => x + n * u, zz = z + n * (D + s / 2), a = KERB + DECK * (k - 1), o = { w: s - 2.4, bl: 0, br: 0, surf: 'concrete' }; RAMPS.push([N(X(-W + 3), zz, a, o), N(X(-W + 11), zz, a + 0.02, o), N(X(-W + 20), zz, a + DECK * 0.24, o), N(X(-W + 40), zz, a + DECK * 0.83, o), N(X(W - 25), zz, y - 0.02, o), N(X(W - 18), zz, y, o)]); } }
// ---- jump ramps in the dock yard and at the arena
export const JUMPS = []; { const Y = byKind('yard'), J = (x, z, dx, l, t) => JUMPS.push({ x, z, dx, l, t, n: [N(x, z, 0.03), N(x + dx * l * 0.3, z, t * 0.2), N(x + dx * l * 0.7, z, t * 0.72), N(x + dx * l, z, t)].map(n => ({ ...n, w: 6.5, bl: 0, br: 0, surf: 'concrete' })) }); J(Y.x - 58, Y.z + 74, 1, 17, 2.1); J(Y.x + 58, Y.z - 74, -1, 13, 1.4); }
const road = (nodes, bridge = false, mark = 2) => ({ closed: false, bridge, mark, nodes });
export const CITY_DEF = { v: 1, type: 'track', id: 'p-metro', name: 'Kasugai City', env: 'metro', roads: [road(ring()), road(bridge(), true), road(flyover(), true), road(kasa()), ...MOUTHS.map(m => road(spur(m))), ...RAMPS.map(n => road(n, true, 0)), ...JUMPS.map(j => road(j.n, true, 0))], pads: [], objects: [], spawn: { x: XS[6] + 2.6, z: ZS[7] + 40, y: 0, r: Math.PI } };
// ---- places on the map you can jump to
const Y = byKind('yard'), A = byKind('arena'), PK = byKind('park');
export const SPOTS = [['Shirogane Centre', XS[6] + 2.6, ZS[7] - 30, Math.PI], ['Kogane Lights', XS[4] - 2.6, ZS[2] + 30, 0], ['Dock drift yard', Y.x, Y.z - 60, 0], ['Car park roof', PARK.x - 25, PARK.z, Math.PI / 2, KERB + DECK * 3], ['Arena car park', A.x - 60, A.z + 72, Math.PI / 2], ['Harbour bridge', RING.bx - 4, 0, 0, 17], ['Mount Kasa lookout', RX + 340, FZ + 50, 2.2, TOP], ['Midori Park', PK.x - 30, ZS[8] - 6, -Math.PI / 2], ['Lantern Town', XS[4] - 2.6, ZS[9] + 40, 0], ['Willow Heights', XS[10] - 2.6, ZS[6] + 30, 0], ['Ring road', RX - 4, ZS[2], Math.PI, 2]].map(([name, x, z, r, y = 0]) => ({ name, x, z, r, y }));
// ---- street samples: the same linked list of points the spline roads use, so cameras and drivers can follow any street
const RUNS_V = [], RUNS_H = []; let rid = -1;
const line = (n, m, has, at, w) => { const out = Array(n); for (let k = 0; k < n; k++) out[k] = null; let L = null, prev = null; for (let k = 0; k < n; k++) { if (!has(k)) { prev = null; L = null; continue; } if (!L) { L = { id: rid-- }; prev = null; } const c = Math.round((m[k + 1] - m[k]) / 2), S = []; for (let q = 0; q <= c; q++) { if (q === c && has(k + 1)) continue; const s = at(m[k] + (m[k + 1] - m[k]) * q / c); Object.assign(s, { y: 0, hw: w / 2, sl: 0, surf: 0, grip: 1, rough: 0, wet: 0, bl: 0, br: 0, sh: 0.2, rid: L.id, mark: 0, bridge: false, s: m[k] + (m[k + 1] - m[k]) * q / c - m[0], k: 0, gy: 0, prev, next: null, city: 1 }); s.nx = s.tz; s.nz = -s.tx; if (prev) prev.next = s; prev = s; S.push(s); } out[k] = S; } return out; };
XS.forEach((x, i) => RUNS_V.push(line(NJ, ZS, j => segV(i, j), z => ({ x, z, tx: 0, tz: 1 }), VW[i]))); ZS.forEach((z, j) => RUNS_H.push(line(NI, XS, i => segH(i, j), x => ({ x, z, tx: 1, tz: 0 }), HW[j])));
const idx = (A, v) => { let i = 0; while (i < A.length - 2 && v >= A[i + 1]) i++; return i; };
const pickRun = (R, m, v) => { const k = idx(m, v), S = R[k]; return S ? S[clamp(Math.round((v - m[k]) / (m[k + 1] - m[k]) * Math.round((m[k + 1] - m[k]) / 2)), 0, S.length - 1)] : null; };
export function streetNear(x, z, o) { // closest street centre line
  const i = idx(XS, x), j = idx(ZS, z); let best = 1e9, s = null; for (const a of [i, i + 1]) { const q = pickRun(RUNS_V[a], ZS, z); if (!q) continue; const d = Math.max(Math.abs(x - XS[a]) - VW[a] / 2, -1) * 1e3 + Math.abs(x - XS[a]) + Math.max(0, ZS[0] - z, z - ZS[NJ]); if (d < best) { best = d; s = q; } } for (const b of [j, j + 1]) { const q = pickRun(RUNS_H[b], XS, x); if (!q) continue; const d = Math.max(Math.abs(z - ZS[b]) - HW[b] / 2, -1) * 1e3 + Math.abs(z - ZS[b]) + Math.max(0, XS[0] - x, x - XS[NI]); if (d < best) { best = d; s = q; } }
  if (!s) return null; o.s = s; o.t = 0; o.lat = (x - s.x) * s.nx + (z - s.z) * s.nz; o.y = 0; o.hw = s.hw; o.sl = 0; o.dist = s.s; return o;
}
export const inTown = (x, z, m = 0) => x > BOUND.x0 + m && x < BOUND.x1 - m && z > BOUND.z0 + m && z < BOUND.z1 - m;
const rr = (b, x, z) => { const qx = Math.abs(x - b.x) - b.w / 2 + b.r, qz = Math.abs(z - b.z) - b.h / 2 + b.r; return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - b.r; };
export const blockAt = (x, z) => x < XS[0] || x > XS[NI] || z < ZS[0] || z > ZS[NJ] ? null : CELL[idx(XS, x)][idx(ZS, z)];
export const kerbHeight = b => b.low ? 0.035 : KERB;
const SF = { asphalt: 0, concrete: 2, grass: 5 };
// height and surface of the town floor. d is the distance inside the kerb
export function floor(x, z, o) {
  let b = blockAt(x, z), d; if (b) d = -rr(b, x, z); else { d = Math.max(XS[0] - VW[0] / 2 - x, x - XS[NI] - VW[NI] / 2, ZS[0] - HW[0] / 2 - z, z - ZS[NJ] - HW[NJ] / 2); if (d > 0) for (const m of MOUTHS) if (m.v ? (m.n ? z > 0 : z < 0) && Math.abs(x - m.c) < m.w / 2 + 1 : x > 0 && Math.abs(z - m.c) < m.w / 2 + 1) d = -1; }
  const H = b ? kerbHeight(b) : KERB; o.h = d <= 0 ? 0 : H * Math.min(1, d / 0.3); o.surf = d <= 0.15 ? SF.asphalt : b?.kind === 'park' && parkGrass(b, x, z) ? SF.grass : (b?.kind === 'arena' && d > 5) || b?.kind === 'carpark' && d > 5 || (b?.low && d > 1 && b.kind !== 'yard') ? SF.asphalt : (b?.d === 'homes' && d > PAVE) ? SF.grass : SF.concrete; o.slope = d > 0 && d < 0.3 ? 1 : 0; return o;
}
const PATH = 3.2; export const parkGrass = (b, x, z) => { const dx = x - b.x, dz = z - b.z, r = Math.hypot(dx, dz), e = Math.min(b.w / 2 - Math.abs(dx), b.h / 2 - Math.abs(dz)); return e > PAVE && r > 26 && Math.abs(r - 62) > PATH && !(r < 62 && (Math.abs(dx) < PATH || Math.abs(dz) < PATH)) && !(r >= 62 && (Math.abs(dx - dz) < PATH * 1.4 || Math.abs(dx + dz) < PATH * 1.4)); };
export const districtAt = (x, z) => { const b = blockAt(x, z); if (b) return DISTRICTS[b.d].name; if (x < BOUND.x0) return 'Harbour bridge'; if (x > RX + 20) return 'Mount Kasa'; return inTown(x, z) ? '' : 'Ring road'; };
export const seaLevel = SEA;
// ---- traffic lights: north-south, all red, east-west, all red
export const CYCLE = 26; export function signal(j, axis, T) { const t = (T + j.phase * 6.5) % CYCLE, g = axis === 'v' ? t : (t + CYCLE / 2) % CYCLE; return g < 9.5 ? 'g' : g < 11.8 ? 'y' : 'r'; }
export { KERB, PAVE, QUAY, NI, NJ };
