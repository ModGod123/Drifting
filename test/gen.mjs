import { ProceduralGenerator, STYLES, defaultGen } from '../game/src/tracks/ProceduralGenerator.js';
import { TrackPhysics } from '../game/src/tracks/TrackPhysics.js';
for (const st in STYLES) {
  const g = new ProceduralGenerator({ ...defaultGen(st), seed: 'T1' }); let minD = 1e9, maxGrade = 0, gap = 0, maxK=0, prev; const t = performance.now(); let checks=0;
  for (let i = 0; i < 12000; i++) { const s = g.next(); if (prev) gap = Math.max(gap, Math.abs(Math.hypot(s.x - prev.x, s.z - prev.z) - 2)); prev = s; maxGrade = Math.max(maxGrade, Math.abs(s.gy)); maxK=Math.max(maxK,Math.abs(s.k));
    if (g.live.length > 650) g.drop(32);
    if (i % 5 == 0) for (let j = 0; j < g.live.length - 30; j += 2) minD = Math.min(minD, Math.hypot(s.x - g.live[j].x, s.z - g.live[j].z)); }
  const per = [1,2,3].map(l => g.features.filter(f => f.lap === g.lap-l-1).map(f => f.type[0] + (f.dir > 0 ? 'L' : f.dir<0?'R':'') + (f.r|0)).slice(0, 9).join(' '));
  console.log(st.padEnd(10), 'laps', g.lap, 'minSep', minD.toFixed(1), 'width', g.P.width, 'grade', maxGrade.toFixed(3), 'gap', gap.toFixed(3), 'Rmin', (1/maxK).toFixed(1), (performance.now() - t).toFixed(0) + 'ms\n  ', per.join('\n   '));
}
// determinism + ground continuity
const a = new ProceduralGenerator({ ...defaultGen('touge') }), b = new ProceduralGenerator({ ...defaultGen('touge') }); let same = true; for (let i = 0; i < 3000; i++) { const p = a.next(), q = b.next(); if (p.x !== q.x || p.y !== q.y) same = false; } console.log('same seed same road:', same);
const w = new TrackPhysics(); w.reset('touge', 1); const g = new ProceduralGenerator(defaultGen('touge')); const S = []; for (let i = 0; i < 700; i++) S.push(g.next()); w.addSamples(S);
let jump = 0, o = {}, last = null; for (let i = 5; i < 690; i++) for (let f = 0; f < 1; f += .1) { const s = S[i], x = s.x + s.tx * 2 * f + s.nx * 2, z = s.z + s.tz * 2 * f + s.nz * 2; w.ground(x, z, s.y + 1, o); if (last != null) jump = Math.max(jump, Math.abs(o.h - last)); last = o.h; }
let lj = 0; for (let i = 20; i < 600; i += 7) { let l = null; for (let d = -30; d <= 30; d += .1) { const s = S[i], x = s.x + s.nx * d, z = s.z + s.nz * d; w.ground(x, z, (l ?? s.y) + .5, o); if (l != null && Math.abs(o.h-l)>lj) { lj = Math.abs(o.h - l); w.at = [i, d.toFixed(1), s.hw.toFixed(1), (1/s.k).toFixed(0), s.y.toFixed(1), l.toFixed(2), o.h.toFixed(2)]; } l = o.h; } }
console.log('max step along road per 20cm', jump.toFixed(3), 'across per 10cm', lj.toFixed(3), w.at.join(' '));
