import * as THREE from 'three';
import { Vehicle } from '../vehicle/Vehicle.js';
import { placePanel } from '../vehicle/Damage.js';
import { bendable } from '../vehicle/DamageShader.js';
import { unpack } from './ReplaySystem.js';
// A stand-in for one recorded car. It is built undamaged and then shows, for any moment, exactly the damage the real car had then.
const M = new THREE.Matrix4(), P0 = new THREE.Vector3(), Q0 = new THREE.Quaternion(), Q1 = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1);
export class ReplayActor {
  constructor(world, scene, car, rec) {
    this.rec = rec; this.scene = scene; this.world = world; const v = this.car = new Vehicle(world, { ghost: car.ghost }); v.images = car.images; v.setup(car.cfg); scene.add(v.root); this.panels = new Map(); this.shards = []; this.wheels = []; this.snapped = undefined; this.fxT = null;
    const D = v.dmg; for (const m of rec.marks) if ((m.k === 'open' || m.k === 'tear') && !this.panels.has(m.name)) { const g = D.extract(m.own); if (!g) continue; g.matrixAutoUpdate = false; v.shell.add(g); this.panels.set(m.name, { g, mats: new Map() }); }
    for (const m of rec.marks) { if (m.k === 'break') { const L = [], pick = o => { if (o.userData.of === m.name && (!m.mats || m.mats.includes(o.name))) L.push(o); }; for (const p of this.panels.values()) p.g.traverse(pick); if (!L.length && !this.shards.some(s => s.name === m.name)) { const g = D.extract([m.name]); if (g) { v.shell.add(g); g.traverse(pick); } } if (L.length && !this.shards.some(s => s.name === m.name)) this.shards.push({ name: m.name, L }); }
      if (m.k === 'wheel' && !this.wheels[m.i]) { const g = new THREE.Group(), s = v.wheels[m.i].spin.clone(); s.rotation.set(0, 0, 0); s.position.set(0, 0, 0); s.scale.set(v.phys.wheels[m.i].side, 1, 1); g.add(s); g.visible = false; scene.add(g); this.wheels[m.i] = g; } }
  }
  state(T) { const S = new Map(); for (const m of this.rec.marks) { if (m.t > T) break; if (m.k === 'mend') S.clear(); else S.set(m.name, m); } return S; }
  frozen(m) { // materials of a torn-off part keep the shape it had at that moment
    const D = this.car.dmg, S = this.car.phys.soft, s = this.rec.snap(m.t + 1e-4); unpack(S, s?.q); D.lat.update(S); this.snapped = undefined; return D.lat.freeze();
  }
  show(T, dt, on = true) {
    const { rec, car } = this, C = car.phys, D = car.dmg, live = on && T >= rec.t0 - 0.05 && rec.n > 2; car.root.visible = live; if (!live) { for (const p of this.panels.values()) p.g.visible = false; for (const w of this.wheels) if (w) w.visible = false; return null; }
    const st = this.state(T), sn = rec.snap(T); for (const [name, p] of this.panels) { const m = st.get(name); if (m?.k === 'tear' && !p.mats.has(m)) p.mats.set(m, this.frozen(m)); }
    if (sn !== this.snapped) { this.snapped = sn; unpack(C.soft, sn?.q); for (const w of C.wheels) { w.x = w.x0; w.z = w.z0; w.bend = w.hurt = 0; } D.measure(); } D.gone = new Set([...st.values()].filter(m => m.k !== 'open').map(m => m.name)); C.wheels.forEach((w, i) => { w.off = st.has('wheel' + i); });
    const fr = rec.apply(C, T, this.world); car.savePrev(); car.sync(1);
    for (const [name, p] of this.panels) {
      const m = st.get(name), g = p.g; if (m?.k === 'tear') { const a = fr.aux?.d[m.id], b = fr.next?.d[m.id] || a; g.visible = !!a; if (!a) continue; if (g.parent !== this.scene) this.scene.add(g); this.skin(p, m); this.pose(a, b, fr.f); g.matrix.copy(M).multiply(m.rel); g.matrixWorldNeedsUpdate = true; continue; }
      g.visible = true; if (g.parent !== car.shell) car.shell.add(g); this.skin(p, null); if (m?.k === 'open') { const a = fr.aux?.h[name] ?? 0, b = fr.next?.h[name] ?? a; placePanel(g, name, car.pins[name], a + (b - a) * fr.f, C.soft); } else g.matrix.identity(); g.matrixWorldNeedsUpdate = true;
    }
    for (const s of this.shards) { const off = st.has(s.name); for (const o of s.L) o.visible = !off; }
    this.wheels.forEach((g, i) => { const m = st.get('wheel' + i), a = m && fr.aux?.d[m.id]; g.visible = !!a; if (a) { this.pose(a, fr.next?.d[m.id] || a, fr.f); M.decompose(g.position, g.quaternion, g.scale); } });
    const fx = []; if (this.fxT != null && T > this.fxT && T - this.fxT < 0.5) for (const e of rec.fx) if (e.t > this.fxT && e.t <= T) fx.push(e); this.fxT = T; return { ...fr, fx };
  }
  pose(a, b, f) { P0.set(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f); Q0.set(a[3], a[4], a[5], a[6]).slerp(Q1.set(b[3], b[4], b[5], b[6]), f); M.compose(P0, Q0, ONE); }
  skin(p, m) { if (p.now === m) return; p.now = m; const u = m && p.mats.get(m); p.g.traverse(o => { if (!o.isMesh) return; o.userData.m0 ||= o.material; if (!u) { o.material = o.userData.m0; return; } const k = o.userData.m0; if (!k.userData.bend) return; const c = (u.made ||= new Map()).get(k) || k.clone(); if (!u.made.has(k)) { bendable(c, u, k.userData.bend === 'plain' ? '' : k.userData.bend); u.made.set(k, c); } o.material = c; }); }
  dispose() { for (const p of this.panels.values()) { p.g.traverse(o => { if (o.isMesh) { o.geometry.dispose(); if (o.userData.m0) o.material = o.userData.m0; } }); p.g.removeFromParent(); for (const u of p.mats.values()) { u.uLat.value.dispose(); u.made?.forEach(m => m.dispose()); } } this.wheels.forEach(w => w?.removeFromParent()); this.car.dispose(); }
}
