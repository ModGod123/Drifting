import * as THREE from 'three';
import { ENVS } from './Environments.js';
import { sampleRoad } from './RoadSpline.js';
import { RoadChunk, buildPad } from './RoadGenerator.js';
import { PROPS, instanceGroup, disposeInstances, propSolid, propParts } from './Props.js';
import { ProceduralGenerator } from './ProceduralGenerator.js';
import { City } from '../city/City.js';
import { clamp } from '../core/util.js';
// The active world: either an authored JSON track or an endless generated one, sharing the same physics, streaming and scenery.
export class Track {
  constructor(scene, world, streamer) { this.scene = scene; this.world = world; this.st = streamer; this.group = new THREE.Group(); scene.add(this.group); this.pieces = []; this.main = null; this.clips = []; }
  clear() { this.city?.dispose(); this.city = null; this.pieces.forEach(p => p.dispose()); this.pieces = []; this.st.reset(); this.main = null; this.def = null; this.genP = null; this.clips = []; this.coneMesh = null; this.lampList = []; if (this.clipG) { disposeInstances(this.clipG); this.clipG.removeFromParent(); this.clipG = null; } }
  load(def) {
    this.clear(); this.def = def; const W = this.world, env = def.env; W.reset(env, def.elev); this.env = env; if (def.city) W.city = this.city = new City(this);
    const all = def.roads.map(r => sampleRoad(r, env)); all.forEach(S => W.addSamples(S)); def.pads.forEach(p => W.addPad({ ...p }));
    W.multi = all.length > 1 || def.pads.length || def.city ? (x, z, s) => { const c = W.nearestOther(x, z, s); return c; } : null;
    all.forEach((S, o) => { for (let i = 0; i < S.length - (def.roads[o].closed ? 0 : 1); i += 32) { const run = S.slice(i, i + 33); if (run.length < 33 && def.roads[o].closed) run.push(S[0]); if (run.length < 2) continue; const c = new RoadChunk(run, W, { env, order: o, owner: `c${o}-${i}` }); this.group.add(c.group); this.pieces.push(c); } });
    if (!def.city) W.pads.forEach(p => { const g = buildPad(p, W); this.group.add(g); this.pieces.push({ dispose: () => g.userData.dispose() }); });
    this.placeObjects(def.objects);
    this.main = all.map((S, i) => [S, def.roads[i]]).sort((a, b) => (b[1].closed - a[1].closed) || b[0].length - a[0].length)[0]?.[0] || null; this.closed = !!this.main && def.roads.some((r, i) => all[i] === this.main && r.closed); this.length = this.main?.length_ || 0;
    this.lampList = [...this.pieces.flatMap(p => p.lamps || []), ...def.objects.filter(o => PROPS[o.t]?.light).map(o => { const l = PROPS[o.t].light, y = o.y ?? W.height(o.x, o.z); return { x: o.x + Math.sin(o.r) * l[2], y: y + l[1], z: o.z + Math.cos(o.r) * l[2], c: l[3] }; }), ...def.pads.filter(p => p.roof).flatMap(p => { const o = [], c = Math.cos(p.r), s = Math.sin(p.r); for (let a = -p.w / 2 + 12; a < p.w / 2; a += 24) for (let b = -p.d / 2 + 12; b < p.d / 2; b += 24) o.push({ x: p.x + a * c + b * s, y: p.y + 3.1, z: p.z - a * s + b * c, c: '#dfe9ff', always: 1 }); return o; })];
    this.st.begin(env); this.makeClips();
  }
  endless(params) { this.clear(); this.genP = params; this.env = params.env; this.world.reset(params.env, params.elevation); this.world.multi = null; const g = this.gen = new ProceduralGenerator(params); this.st.opt.density = params.scenery; this.st.begin(params.env, g); this.closed = false; this.length = params.lapLength; }
  get lamps() { return this.genP ? this.st.lamps : this.city ? [...this.lampList, ...this.city.lamps] : this.lampList; }
  placeObjects(list) {
    const W = this.world, stat = [], cones = [];
    for (const o of list) { const P = PROPS[o.t]; if (!P) continue; const y = o.y ?? W.height(o.x, o.z); if (P.cone) { cones.push({ ...o, y }); continue; } stat.push({ ...o, y }); const s = propSolid(o.t, o.x, y, o.z, o.r, o.s, 'obj'); if (s) W.addSolid(s); if (P.wide) for (const d of [-1, 1]) W.addSolid({ x: o.x + Math.cos(o.r) * 9 * o.s * d, z: o.z - Math.sin(o.r) * 9 * o.s * d, y0: y, y1: y + 6, r: 0.35, kind: 'post', owner: 'obj' }); }
    if (stat.length) { const ox = stat[0].x, oz = stat[0].z, g = instanceGroup(stat, ox, 0, oz); this.group.add(g); this.pieces.push({ dispose: () => { g.removeFromParent(); disposeInstances(g); } }); }
    this.setCones(cones);
  }
  setCones(list) { const W = this.world; W.cones = list.map(c => ({ x: c.x, y: c.y, z: c.z, hx: c.x, hy: c.y, hz: c.z, r: c.r, vx: 0, vy: 0, vz: 0, tilt: 0, spin: 0, s: c.s || 1 })); if (this.coneMesh) { this.coneMesh.forEach(m => { m.removeFromParent(); m.dispose(); }); this.coneMesh = null; } if (!list.length) return; this.coneMesh = propParts('cone').map(p => { const m = new THREE.InstancedMesh(p.geo, p.mat, list.length); m.castShadow = true; m.frustumCulled = false; this.group.add(m); return m; }); this.pieces.push({ dispose: () => { this.coneMesh?.forEach(m => { m.removeFromParent(); m.dispose(); }); this.coneMesh = null; } }); this.drawCones(true); }
  resetCones() { for (const c of this.world.cones) { c.x = c.hx; c.y = c.hy; c.z = c.hz; c.vx = c.vy = c.vz = c.tilt = 0; c.live = 0; } this.drawCones(true); }
  drawCones(force) { if (!this.coneMesh) return; const o = this.world.origin || [0, 0]; let any = force; this.world.cones.forEach((c, i) => { if (!force && !c.live) return; any = true; D.position.set(c.x, c.y + Math.sin(Math.min(1.57, c.tilt)) * 0.13, c.z); D.rotation.set(c.tilt, c.r, 0, 'YXZ'); D.scale.setScalar(c.s); D.updateMatrix(); this.coneMesh.forEach(m => m.setMatrixAt(i, D.matrix)); }); if (any) this.coneMesh.forEach(m => m.instanceMatrix.needsUpdate = true); }
  stepCones(dt) { for (const c of this.world.cones) { if (!c.live) continue; c.vy -= 9.8 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.tilt = Math.min(1.5708, c.tilt + dt * c.spin * 0.6); c.r += c.spin * dt; const h = this.world.height(c.x, c.z, c.y + 1); if (c.y < h) { c.y = h; c.vy = Math.abs(c.vy) > 1 ? -c.vy * 0.35 : 0; const f = Math.exp(-dt * 30 * (c.vy === 0 ? 0.2 : 1)); c.vx *= f; c.vz *= f; c.spin *= f; if (Math.hypot(c.vx, c.vz) < 0.1 && c.vy === 0) c.live = c.spin = 0; } } this.drawCones(); }
  spawn() {
    if (this.def?.spawn) { const s = this.def.spawn; return { x: s.x, y: this.world.height(s.x, s.z, (s.y || 0) + 1.5), z: s.z, yaw: s.r }; }
    const S = this.genP ? this.gen.live : this.main; if (!S) { const p = this.def.pads[0]; return { x: p.x, y: p.y, z: p.z, yaw: p.r }; }
    const s = S[this.genP ? 10 : Math.min(3, S.length - 1)]; return { x: s.x, y: s.y, z: s.z, yaw: Math.atan2(s.tx, s.tz) };
  }
  nearestSpawn(x, y, z) { if (this.city && this.world.nearest(x, z, y, {}, 4)?.s.city) { const { s, lat } = this.world.nearest(x, z, y, {}, 4), d = (lat > 0 ? -1 : 1) * this.city.P.side, off = Math.min(s.hw - 3, s.hw > 14 ? 9.4 : 2.7); return { x: s.x - s.nx * off * d, y: this.world.height(s.x - s.nx * off * d, s.z - s.nz * off * d, y + 1), z: s.z - s.nz * off * d, yaw: Math.atan2(s.tx * d, s.tz * d) }; } if (this.city && x < this.city.P.XS[0]) { const p = this.city.P.SPOTS[2]; return { x: p.x, y: this.world.height(p.x, p.z), z: p.z, yaw: p.r }; } const n = this.world.nearest(x, z, y, {}, 12) || this.world.nearest(x, z, null, {}); if (!n) { let bp = null, bd = 1e9; for (const p of this.world.pads) { const d = Math.hypot(x - p.x, z - p.z); if (d < bd) { bd = d; bp = p; } } if (bp) return { x: clamp(x, bp.x - bp.w * 0.35, bp.x + bp.w * 0.35), y: bp.y, z: clamp(z, bp.z - bp.d * 0.35, bp.z + bp.d * 0.35), yaw: bp.r }; if (this.genP) { const s = this.gen.live[20]; return { x: s.x, y: s.y, z: s.z, yaw: Math.atan2(s.tx, s.tz) }; } return this.spawn(); } const s = n.s; return { x: s.x, y: s.y, z: s.z, yaw: Math.atan2(s.tx, s.tz) }; }
  // Clipping points sit at the inside of each apex, with an outer zone on corner exit
  makeClips() {
    this.clips = []; const S = this.main; if (!S || S.length < 40) return; if (this.def.clips) { this.clips = this.def.clips; return; } let i = 0; const n = S.length;
    while (i < n) { if (Math.abs(S[i].k) < 1 / 95) { i++; continue; } const sg = Math.sign(S[i].k); let j = i, best = i; while (j < n && S[j].k * sg > 1 / 110) { if (Math.abs(S[j].k) > Math.abs(S[best].k) * 1.02) best = j; j++; } if (j - i > 5) { best = (i + j) >> 1; const a = S[best], b = S[Math.min(n - 1, j - 1)]; this.clips.push({ s: a.s, x: a.x + a.nx * sg * (a.hw - 0.55), z: a.z + a.nz * sg * (a.hw - 0.55), y: a.y, side: sg, type: 'in' }, { s: b.s, x: b.x - b.nx * sg * (b.hw - 1.1), z: b.z - b.nz * sg * (b.hw - 1.1), y: b.y, side: -sg, type: 'out' }); } i = j + 1; }
  }
  showClips(on) { if (this.clipG) { disposeInstances(this.clipG); this.clipG.removeFromParent(); this.clipG = null; } if (!on || !this.clips.length) return; const W = this.world, l = []; for (const c of this.clips) { const s = W.nearest(c.x, c.z, c.y, {}); const a = s ? Math.atan2(s.s.tx, s.s.tz) : 0; l.push({ t: 'paint', x: c.x, y: W.height(c.x, c.z, c.y + 1), z: c.z, r: a, s: 1 }); } this.clipG = instanceGroup(l, l[0].x, 0, l[0].z); this.group.add(this.clipG); }
}
const D = new THREE.Object3D();
