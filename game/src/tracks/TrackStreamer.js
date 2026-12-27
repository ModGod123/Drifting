import * as THREE from 'three';
import { ENVS, envBase } from './Environments.js';
import { rng, clamp } from '../core/util.js';
import { groundMaterial, waterMaterial } from '../graphics/Materials.js';
import { RoadChunk } from './RoadGenerator.js';
import { PROPS, instanceGroup, disposeInstances, propSolid } from './Props.js';
// Keeps terrain and scenery tiles alive around the camera, and for endless mode extends the road ahead and recycles it behind.
const TILE = 96;
class Tile {
  constructor(i, j, lod, w, o) {
    this.i = i; this.j = j; this.lod = lod; const seg = [32, 16, 8][lod], cx = i * TILE, cz = j * TILE, n = seg + 3, st = TILE / seg, pos = new Float32Array(n * n * 3), rd = new Float32Array(n * n * 4), idx = []; let lo = 1e9, hi = -1e9;
    const sink = 5.4, H = new Float32Array(n * n), beach = ENVS[w.env].sea != null;
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
      const sk = a === 0 || b === 0 || a === n - 1 || b === n - 1, x = clamp(a - 1, 0, seg) * st, z = clamp(b - 1, 0, seg) * st, k = b * n + a, h = w.terrain(cx + x, cz + z, sink + (lod ? st * 0.6 : 0)) - (sk ? 2.5 : 0);
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z; rd[k * 4] = beach ? -1 : 0; if (!sk) { lo = Math.min(lo, h); hi = Math.max(hi, h); }
      if (a < n - 1 && b < n - 1) idx.push(k, k + n, k + 1, k + 1, k + n, k + n + 1);
    }
    const g = this.geo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aRoad', new THREE.BufferAttribute(rd, 4)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * n * 2), 2)); g.setIndex(idx);
    const N = new Float32Array(n * n * 3), e = 1.5; for (let k = 0; k < n * n; k++) { const x = cx + pos[k * 3], z = cz + pos[k * 3 + 2], dx = w.terrain(x + e, z) - w.terrain(x - e, z), dz = w.terrain(x, z + e) - w.terrain(x, z - e), l = 1 / Math.hypot(dx, 2 * e, dz); N[k * 3] = -dx * l; N[k * 3 + 1] = 2 * e * l; N[k * 3 + 2] = -dz * l; } g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    g.computeBoundingSphere(); this.owner = `t${i},${j}`; this.group = new THREE.Group(); const m = new THREE.Mesh(g, groundMaterial(ENVS[w.env].ground, 'terrain')); m.receiveShadow = true; m.position.set(cx, 0, cz); this.group.add(m); this.w = w;
    this.plant(cx, cz, o);
  }
  plant(cx, cz, o) {
    const E = ENVS[this.w.env], w = this.w, R = rng((this.i * 73856093 ^ this.j * 19349663) >>> 0), list = [], place = (t, x, z, r, s, y) => { y ??= w.terrain(x, z) - 0.05; if (E.sea != null && y < E.sea + 3.5 && t !== 'rock') return; list.push({ t, x, y, z, r, s }); const so = propSolid(t, x, y, z, r, s, this.owner); if (so && this.lod < 2) w.addSolid(so); };
    for (const [t, dens, near, far] of E.scenery) {
      if (t === 'tower') { this.city(cx, cz, place, R, w); continue; }
      const small = PROPS[t].small; if (small && this.lod > 0) continue;
      const count = Math.round(dens * o.density * (small ? 150 * o.grass : 60)), rad = PROPS[t].b ? Math.hypot(...PROPS[t].b) : PROPS[t].r || 0;
      for (let n = 0; n < count; n++) { const x = cx + R() * TILE, z = cz + R() * TILE, r = R() * 6.283, s = 0.75 + R() * 0.55, e = w.edge(x, z); if (e < near + rad * (PROPS[t].b ? 1 : 0.4) || e > far) continue; if (small && R() < e / far) continue;
        let rot = r, sc = s; if (PROPS[t].b) { rot = Math.round(r / 1.5708) * 1.5708 + (R() - 0.5) * 0.06; sc = 1; if (list.some(q => PROPS[q.t].b && Math.hypot(q.x - x, q.z - z) < rad + Math.hypot(...PROPS[q.t].b) + 1)) continue; if (t === 'vending' || t === 'billboard' || t === 'parkedcar') { const nr = w.nearest(x, z, null); if (nr) { const side = Math.sign(nr.lat); rot = Math.atan2(-side * nr.s.nx, -side * nr.s.nz) + (t === 'parkedcar' ? 1.5708 : 0); } } }
        place(t, x, z, rot, sc); }
    }
    if (list.length) { this.inst = instanceGroup(list, cx, 0, cz, this.lod < 1); this.group.add(this.inst); }
  }
  city(cx, cz, place, R, w) { // blocks packed on a grid wherever a building fits beside the streets
    const kinds = ['tower', 'towerB', 'shop', 'apartment', 'shop', 'apartment'];
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) { const t = kinds[R() * kinds.length | 0], x = cx + (a + 0.5) * 24 + (R() - 0.5) * 5, z = cz + (b + 0.5) * 24 + (R() - 0.5) * 5, B = PROPS[t].b, nr = w.nearest(x, z, null), rot = nr ? Math.atan2(nr.s.tx, nr.s.tz) : 0; if (w.edge(x, z) < Math.hypot(...B) * 0.92 + 3) continue; place(t, x, z, rot, 0.9 + R() * 0.25); }
  }
  dispose() { this.group.removeFromParent(); this.geo.dispose(); if (this.inst) disposeInstances(this.inst); this.w.removeSolids(this.owner); }
}
export class TrackStreamer {
  constructor(scene, world) { this.scene = scene; this.world = world; this.root = new THREE.Group(); scene.add(this.root); this.tiles = new Map(); this.opt = { view: 520, density: 1, grass: 1, lod: 1 }; this.dirty = new Set(); this.chunks = []; this.gen = null; this.uid = 0; this.tape = []; this.shown = null; }
  reset() { for (const t of this.tiles.values()) t.dispose(); this.tiles.clear(); this.chunks.forEach(c => c.dispose()); this.shown?.forEach(e => { if (!e.live) e.chunk?.dispose(); }); this.shown = null; this.tape = []; this.chunks = []; this.gen = null; this.dirty.clear(); this.carry = null; if (this.sea) { this.sea.removeFromParent(); this.sea.geometry.dispose(); this.sea = null; } }
  begin(env, gen) {
    this.env = env; this.gen = gen || null; const E = ENVS[env];
    if (E.sea != null) { this.sea = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000, 1, 1).rotateX(-Math.PI / 2), waterMaterial()); this.sea.position.y = E.sea; this.sea.receiveShadow = false; this.root.add(this.sea); }
    if (gen) this.extend(0, 1e9);
  }
  get lamps() { return this._l ||= (this.shown ? this.shown.map(e => e.chunk) : this.chunks).flatMap(c => c.lamps); }
  extend(playerS, budget = 1) { // endless road: ~640 m ahead, ~260 m kept behind, one 64 m piece per call
    const g = this.gen; let built = 0;
    while (g.s < playerS + 640 && built < budget) {
      const S = this.carry ? [this.carry] : []; while (S.length < 33) S.push(g.next()); this.carry = S[32];
      const fresh = S.slice(this.chunks.length ? 1 : 0); this.world.addSamples(fresh);
      const c = new RoadChunk(S, this.world, { env: this.env, order: 0, owner: 'r' + this.uid++ }); c.samples = S.slice(0, 32); c.s1 = S[32].s; this.root.add(c.group); this.chunks.push(c); built++; this._l = null; this.tape.push({ S, s0: S[0].s, s1: c.s1, chunk: c, live: true }); if (this.tape.length > 340) this.tape.shift();
      if (budget < 100) for (const s of fresh) if ((s.s / 2 | 0) % 8 === 0) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const k = Math.floor((s.x + i * 60) / TILE) + ',' + Math.floor((s.z + j * 60) / TILE); if (this.tiles.has(k)) this.dirty.add(k); }
    }
    while (this.chunks.length && this.chunks[0].s1 < playerS - 260) { const c = this.chunks.shift(), e = this.tape.find(q => q.chunk === c); if (e) { e.chunk = null; e.live = false; } c.dispose(); const set = new Set(c.samples); this.world.removeSamples(set); g.drop(c.samples.length); this._l = null; }
    return built;
  }
  // replays: put back the stretch of endless road that was there at distance s. Every piece built is remembered on a tape
  seek(s, jump) {
    if (!this.gen) return; const w = this.world, E = this.tape.filter(e => e.s1 > s - 260 && e.s0 < s + 470), old = this.shown || []; if (!E.length || this.shown && E[0] === old[0] && E.at(-1) === old.at(-1)) return;
    if (!this.shown) for (const c of this.chunks) c.group.visible = false; const added = E.filter(e => !old.includes(e)); for (const e of old) if (!E.includes(e)) { if (e.live) e.chunk.group.visible = false; else { e.chunk.dispose(); e.chunk = null; } }
    w.cells.clear(); w.count = 0; for (const e of E) { for (let i = 1; i < e.S.length; i++) { e.S[i].prev = e.S[i - 1]; e.S[i - 1].next = e.S[i]; } w.addSamples(e.S.slice(0, 32)); } w.addSamples([E.at(-1).S[32]]);
    for (const e of added) { if (e.live) e.chunk.group.visible = true; else { e.chunk = new RoadChunk(e.S, w, { env: this.env, order: 0, owner: 'p' + this.uid++ }); this.root.add(e.chunk.group); } this.touch(e.S); } this.shown = E; this._l = null; return added.length;
  }
  unseek() { // back to the live road
    if (!this.shown) return; for (const e of this.shown) if (!e.live) { e.chunk.dispose(); e.chunk = null; } this.shown = null; this._l = null; const w = this.world, g = this.gen; w.cells.clear(); w.count = 0; for (const c of this.chunks) { c.group.visible = true; w.addSamples(c.samples); this.touch(c.samples); } if (this.carry) w.addSamples([this.carry]); if (g.live[0]) g.live[0].prev = null;
  }
  touch(S) { for (let q = 0; q < S.length; q += 8) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const k = Math.floor((S[q].x + i * 60) / TILE) + ',' + Math.floor((S[q].z + j * 60) / TILE); if (this.tiles.has(k)) this.dirty.add(k); } }
  update(x, z, all) {
    const town = this.world.city; town?.stream(x, z, all);
    const V = this.opt.view, r = Math.ceil(V / TILE), ci = Math.floor(x / TILE), cj = Math.floor(z / TILE); let budget = all ? 1e9 : 1;
    if (this.sea) this.sea.position.set(x, this.sea.position.y, z);
    for (const [k, t] of this.tiles) { const d = Math.hypot((t.i + 0.5) * TILE - x, (t.j + 0.5) * TILE - z); if (d > V + TILE * 1.6) { t.dispose(); this.tiles.delete(k); this.dirty.delete(k); } }
    const want = this._want ||= []; want.length = 0;
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) { const a = ci + i, b = cj + j, d = Math.hypot((a + 0.5) * TILE - x, (b + 0.5) * TILE - z); if (d > V + TILE * 0.5 || town?.inside((a + 0.5) * TILE, (b + 0.5) * TILE, 12 + TILE * 0.5)) continue; const lod = d < 150 * this.opt.lod ? 0 : d < 330 * this.opt.lod ? 1 : 2, k = a + ',' + b, t = this.tiles.get(k); if (!t || t.lod > lod || (t.lod < lod - 1) || this.dirty.has(k)) want.push([d - (t ? 0 : 300) + (t && t.lod > lod ? -100 : 0), a, b, lod, k, t]); }
    if (want.length) { want.sort((p, q) => p[0] - q[0]); for (const [, a, b, lod, k, t] of want) { if (budget-- <= 0) break; if (t) t.dispose(); this.dirty.delete(k); const n = new Tile(a, b, lod, this.world, this.opt); this.tiles.set(k, n); this.root.add(n.group); } }
    return want.length;
  }
  rebuildTiles() { this.world.city?.relod(); for (const t of this.tiles.values()) t.dispose(); this.tiles.clear(); this.dirty.clear(); }
}
