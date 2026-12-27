import * as THREE from 'three';
import { clamp, clone, Emitter } from '../core/util.js';
import { Edit, newClip, uAt, clipMain } from './Edit.js';
import { solve, makeRig, placeTripod, toSpace, track, PATHW } from './Rigs.js';
import { analyse } from './Auto.js';
import { drawOverlay } from './Overlay.js';
import { G as U } from '../graphics/Materials.js';
import { CARS } from '../vehicle/CarData.js';
const view = () => ({ pos: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 50, focus: 6 }), D1 = new THREE.Vector3(), Q1 = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
export const ASPECTS = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1, '4:5': 0.8, '21:9': 21 / 9 };
// Runs the replay from the edit instead of from the clock: which car, which moment, which camera, which look.
export class ReplayEditor extends Emitter {
  constructor(G) { super(); this.G = G; this.on_ = false; this.edit = new Edit(); this.t = 0; this.playing = false; this.loop = false; this.o = view(); this.o2 = view(); this.last = null; this.sdt = 0; this.mus = null; this.sel = null; }
  get active() { return this.on_; }
  get p() { return this.edit.p; }
  get recs() { return this.G.actors.map(a => a.rec); }
  get q() { return this.edit.at(this.t); }
  open() {
    const G = this.G, R = G.replay; if (G.state !== 'replay' || this.on_) return; if (this.sess !== R.sess) { this.sess = R.sess; this.edit = new Edit(); this.info = null; this.t = 0; }
    this.edit.fit(R.t0, R.t1); this.info = analyse(R); if (!this.p.clips.length) { this.p.clips.push(newClip(Math.max(R.t0, R.t1 - 12), R.t1, makeRig('chase'))); } this.edit.last = JSON.stringify(this.p); this.edit.undoS.length = this.edit.redoS.length = 0; this.sel = this.p.clips[0].id; this.t = clamp(this.t, 0, this.edit.length);
    this.back = { car: G.car, rp: { ...G.rp }, wx: { ...G.env.wx }, s: G.env.s, left: G.env.left, music: G.music.playing }; if (this.back.music) G.music.pause(); const S = G.settings; G.env.s = { time: { ...S.time, auto: false }, weather: { ...clone(S.weather), cycle: false } }; this.on_ = true; this.playing = false; this.last = null; this.world(); this.setMusic(); G.emit('state');
  }
  close() {
    if (!this.on_) return; const G = this.G, b = this.back; this.edit.commit(); this.playing = false; this.on_ = false; this.music(true); if (G.audio.sfx) G.audio.sfx.gain.value = 1; G.env.s = b.s; Object.assign(G.env.wx, b.wx); G.env.left = b.left; G.light.envKey = ''; G.car = b.car; G.gfx.frame = G.gfx.out = null; G.gfx.apply(); Object.assign(G.rp, b.rp, { last: -9 }); G.fx.clear(); G.cam.set('cine'); G.camera.fov = 50; G.camera.up.set(0, 1, 0); if (b.music) G.music.play(); G.emit('state');
  }
  // time of day and weather for the video only; the game's own settings are never touched
  world() { const E = this.G.env, S = this.G.settings, p = this.p; E.s.time.hour = p.hour ?? this.back.s.time.hour; if (p.weather) { E.preset(p.weather); E.snapNow(); } else { Object.assign(E.s.weather, clone(S.weather), { cycle: false }); Object.assign(E.wx, this.back.wx); } this.G.light.envKey = ''; this.G.light.envT = 0; }
  // ---- playing
  play(v = !this.playing) { if (!this.on_) return; this.playing = v; this.fly = null; if (v) { this.G.audio.init(); if (this.t >= this.edit.length - 0.02) this.seek(0); } this.music(); this.emit('play', v); }
  seek(t) { this.t = clamp(t, 0, Math.max(0, this.edit.length - 1e-4)); this.fly = null; this.music(true); }
  advance(dt) {
    const L = this.edit.length; if (this.playing && !this.ex) { this.t += dt; if (this.t >= L) { if (this.loop) { this.t = 0; this.music(true); } else { this.t = Math.max(0, L - 1e-4); this.playing = false; this.emit('play', false); } } } this.t = clamp(this.t, 0, Math.max(0, L - 1e-5)); const q = this.now = this.edit.at(this.t), l = this.last, run = this.playing || !!this.ex; this.run = run; this.jump = !l || !q || Math.abs(q.T - l.T) > 0.5 || (run && l.id !== q.c.id && Math.abs(q.T - l.T) > dt * 5 + 0.02); this.cut = this.jump || !run || l.id !== q.c.id && q.c.tr !== 'move'; this.sdt = run && !this.jump ? Math.abs(q.T - l.T) : 0; this.rate = q ? Math.abs(q.speed) : 1; this.last = q ? { T: q.T, id: q.c.id } : null; this.dt = dt; this.music(); return this.sdt;
  }
  frame() {
    const G = this.G, q = this.now; if (!q) return; const R = G.replay, f = R.at(R.find(q.T)); if (this.jump) { G.fx.clear(); this.settle = 0.22; } if (G.track.genP) G.streamer.seek(f[40], this.jump); const ci = Math.min(q.c.car, G.actors.length - 1), me = G.actors[ci], a = me.rec.at(me.rec.find(q.T)); G.streamer.update(a[1], a[3], this.jump || !!this.ex); G.car = me.car; G.rp.play = this.sdt > 0; G.rp.speed = this.sdt / Math.max(this.dt, 1e-4);
    if (this.settle != null) { if (this.run && this.jump) { this.preroll(q); this.settle = null; } else if (!this.run && (this.settle -= this.dt) <= 0) { this.preroll(q); this.settle = null; } }
    this.step(q.T, this.sdt, !this.ex);
  }
  // puts every car where it was at T, and lets smoke, sparks and sounds run on for h seconds
  step(T, h, sound) { const G = this.G, wx = G.env.wx; G.actors.forEach((a, i) => { const o = a.show(T, h); if (!o) return; if (h > 0) { G.fx.wheels('r' + i, a.car, h, wx.wet, wx.snow); G.steam(a.car, h); for (const e of o.fx) if (e.k !== 'play' || sound) G.effect(null, e); } }); }
  // smoke and tyre marks need a moment to build up, so a shot never starts in clean air
  preroll(q) { const G = this.G, n = 34, h = 0.05, s = q.speed < 0 ? -1 : 1, g = G.settings.gfx, R = G.replay; G.fx.clear(); for (let i = n; i > 0; i--) { const T = q.T - s * i * h; if (T < R.t0 || T > R.t1) continue; this.step(T, h, false); G.car.root.updateMatrixWorld(); G.fx.update(h, G.camera, G.cam.vel.set(0, 0, 0), G.light, G.env.wx, g.part, G.world, G.car, G.renderer.domElement.height); } for (const a of G.actors) a.fxT = null; }
  ctx(q, c = q.c, k = q.k, lt = q.lt) { const a = this.G.actors[Math.min(c.car, this.G.actors.length - 1)]; return { car: a.car, rec: a.rec, T: q.T, lt, k, world: this.G.world, tt: this.t }; }
  camera(dt) {
    const G = this.G, q = this.now, M = G.cam, c = G.camera; if (!q) return; const C = q.c, cam = C.cam; if (cam.kind === 'tripod' && !cam.at) { cam.at = placeTripod(G, G.actors[Math.min(C.car, G.actors.length - 1)].rec, C); this.edit.last = JSON.stringify(this.p); }
    const o = solve(cam, this.ctx(q), this.o); if (this.fly) { o.pos.copy(this.fly.pos); o.q.copy(this.fly.q); o.fov = this.fly.fov; if (cam.aim) this.aim(o.pos, o.q); } if (!this.run) this.move(dt, q, o);
    if (C.tr === 'move' && q.i && q.lt < C.trd) { const P = this.p.clips[q.i - 1], n = clipMain(P) + P.hold; if (!(P.cam.kind === 'tripod' && !P.cam.at)) { const w = solve(P.cam, this.ctx(q, P, 1, n), this.o2), x = q.lt / C.trd, s = x * x * (3 - 2 * x); o.pos.lerpVectors(w.pos, o.pos, s); o.q.slerpQuaternions(w.q, Q1.copy(o.q), s); o.fov = w.fov + (o.fov - w.fov) * s; o.focus = w.focus + (o.focus - w.focus) * s; } }
    c.position.copy(o.pos); c.quaternion.copy(o.q); if (Math.abs(c.fov - o.fov) > 1e-3) { c.fov = o.fov; c.updateProjectionMatrix(); } M.mode = cam.kind === 'mount' && ['cockpit'].includes(cam.on) ? 'cockpit' : 'cine'; M.vel.copy(c.position).sub(M.lastP).divideScalar(Math.max(this.sdt || dt, 1e-3)); if (this.cut || M.vel.lengthSq() > 2e4) M.vel.set(0, 0, 0); M.cut = this.cut; M.lastP.copy(c.position); M.snap = false; M.fov = o.fov; M.focus = o.focus;
  }
  aim(pos, q) { const p = this.G.car.root.position, m = new THREE.Matrix4().lookAt(pos, D1.set(p.x, p.y + 0.15, p.z), UP); q.setFromRotationMatrix(m); }
  // ---- moving the camera by hand
  get free() { const c = this.now?.c.cam; return !!c && (c.kind === 'path' || c.kind === 'tripod'); }
  hand(q, o) { if (this.now.c.cam.kind === 'path') this.fly = { pos: o.pos.clone(), q: o.q.clone(), fov: o.fov }; else { const c = this.now.c.cam; c.at = o.pos.toArray(); if (!c.track) { c.q = o.q.toArray(); } } this.changed(); }
  move(dt, q, o) {
    const cam = q.c.cam; if (!this.free || document.activeElement?.matches('input:not([type=range]):not([type=checkbox]),textarea,select')) return; const K = this.G.input.keys, k = a => K.has(a) ? 1 : 0, x = k('KeyD') - k('KeyA'), y = k('KeyE') - k('KeyQ'), z = k('KeyS') - k('KeyW'); if (!x && !y && !z || K.has('ControlLeft') || K.has('MetaLeft')) return; const v = dt * (k('ShiftLeft') ? 26 : 7); D1.set(x, 0, z).applyQuaternion(o.q); if (cam.track || cam.aim) { const l = Math.hypot(D1.x, D1.z) || 1; D1.y = 0; D1.multiplyScalar(Math.hypot(x, z) / l); } o.pos.addScaledVector(D1, v); o.pos.y += y * v * 0.7; if (cam.track || cam.aim) this.aim(o.pos, o.q); this.hand(q, o);
  }
  drag(dx, dy) {
    const q = this.now; if (!q || this.run) return; const cam = q.c.cam, o = this.o; if (cam.kind === 'follow') { cam.yaw = wrap(cam.yaw - dx * 0.3); cam.h = clamp(cam.h + dy * 0.012 * Math.max(1, cam.dist / 6), -0.4, 40); } else if (cam.kind === 'mount') { cam.yaw = wrap(cam.yaw - dx * 0.12); cam.pitch = clamp(cam.pitch + dy * 0.12, -80, 80); } else if (cam.track || cam.aim) { const p = this.G.car.root.position; D1.copy(o.pos).sub(p).applyAxisAngle(UP, -dx * 0.005); D1.y = clamp(D1.y + dy * 0.02 * Math.max(1, D1.length() / 8), -0.4, 60); o.pos.copy(p).add(D1); this.aim(o.pos, o.q); this.hand(q, o); return; } else { o.q.premultiply(Q1.setFromAxisAngle(UP, dx * 0.0022 * o.fov / 50)); o.q.multiply(Q1.setFromAxisAngle(D1.set(1, 0, 0), dy * 0.0022 * o.fov / 50)); this.hand(q, o); return; } this.changed();
  }
  wheel(d) { const q = this.now; if (!q || this.run) return; const cam = q.c.cam, s = 1 + clamp(d, -300, 300) * 0.0009; if (cam.kind === 'follow') cam.dist = clamp(cam.dist * s, 0.6, 60); else if (cam.kind === 'tripod' && cam.track) cam.zoom = clamp(cam.zoom / s, 0.3, 6); else if (cam.kind === 'path') { this.o.fov = clamp(this.o.fov * s, 5, 110); this.hand(q, this.o); } else cam.fov = clamp(cam.fov * s, 5, 110); this.changed(); }
  changed() { this.emit('touch'); }
  // ---- camera path points
  addKey() { const q = this.now, cam = q.c.cam; if (cam.kind !== 'path') return; const f = track(this.ctx(q).rec, q.T, PATHW), s = toSpace(cam.space, f, this.o.pos, this.o.q), k = q.k; cam.keys = cam.keys.filter(x => Math.abs(x.k - k) > 0.012); cam.keys.push({ k, p: s.p, q: s.q, fov: this.o.fov }); cam.keys.sort((a, b) => a.k - b.k); this.fly = null; this.changed(); }
  setSpace(cam, c, space) { if (cam.space === space) return; const rec = this.ctx({ T: 0 }, c, 0, 0).rec; cam.keys = cam.keys.map(k => { const T = this.srcOf(c, k.k), f = track(rec, T, PATHW), pos = new THREE.Vector3(...k.p), q = new THREE.Quaternion(...k.q), y = Math.atan2(f.dx, f.dz); if (space === 'car') return { ...k, ...toSpace('car', f, pos, q) }; const r = new THREE.Quaternion().setFromAxisAngle(UP, y); return { ...k, p: pos.applyQuaternion(r).add(D1.set(f.x, f.y, f.z)).toArray(), q: r.multiply(q).toArray() }; }); cam.space = space; }
  srcOf(c, k) { const u = uAt(c, k * (clipMain(c) + c.hold)); return c.rev ? c.b - (c.b - c.a) * u : c.a + (c.b - c.a) * u; }
  setRig(c, kind) { // new camera for a shot; free cameras start from the view on screen
    const n = makeRig(kind), o = this.o, live = this.now?.c === c; if (n.kind === 'path' && live) { const q = this.now, f = track(this.ctx(q).rec, q.T, PATHW), s = toSpace(n.space, f, o.pos, o.q); n.keys = [{ k: q.k, p: s.p, q: s.q, fov: o.fov }]; } c.cam = n; this.fly = null;
  }
  get ratio() { return ASPECTS[this.p.aspect] || 16 / 9; }
  big(w, h) { this.G.gfx.out = { w, h }; this.G.gfx.resize(); } small() { this.G.gfx.out = null; this.G.gfx.resize(); }
  cyl() { return CARS[this.G.car.cfg.car]?.cyl || 4; }
  get night() { return U.uNight.value; }
  // the sound pass needs the cars and the road under them, but no smoke and no picture
  frameSound() { const G = this.G, q = this.now, R = G.replay, f = R.at(R.find(q.T)); if (G.track.genP) G.streamer.seek(f[40], this.jump); if (this.jump) for (const a of G.actors) a.fxT = null; G.car = G.actors[Math.min(q.c.car, G.actors.length - 1)].car; for (const a of G.actors) { const o = a.show(q.T, this.sdt); if (o && this.sdt > 0) for (const e of o.fx) if (e.k === 'play') G.audio.play(...e.a); } }
  // ---- picture settings for this shot, in the units the renderer wants
  get grade() { const L = this.now?.c.look; if (!L) return null; const w = L.tint; return { exp: 2 ** (L.exp * 1.5), con: 0.18 + L.con * 0.8, sat: 1.06 * (1 + L.sat), warm: 0.12 + L.warm * 3, vig: 0.32 * (Math.max(0, L.vig) / 0.3) ** 1.3, grain: L.grain, lift: L.fade * 0.16, tint: [1 + w * 0.14, 1 - Math.abs(w) * 0.02, 1 - w * 0.2], mb: L.blur, dof: L.dof }; }
  hudInfo() { const P = this.G.car.phys, mph = this.G.settings.hud.units === 'mph'; return { speed: P.speed * (mph ? 2.237 : 3.6), unit: mph ? 'mph' : 'km/h', angle: P.speed > 3 && P.gearbox.gear >= 0 ? P.beta * 57.3 : 0 }; }
  overlay(g, W, H) { drawOverlay(g, W, H, this.p, this.t, this.edit.length, this.now, this.p.hud ? this.hudInfo() : null, !this.playing && !this.ex); }
  // ---- music
  async setMusic() {
    const m = this.p.music, G = this.G; if (m && this.mus?.id === m.id) return; this.mus?.el.pause(); if (this.mus) URL.revokeObjectURL(this.mus.url); this.mus = null; if (!m) return; const b = await G.lib.store.blob(m.id); if (!b || this.p.music?.id !== m.id) { if (!b) this.p.music = null; return; } const el = new Audio(), M = this.mus = { id: m.id, el, url: URL.createObjectURL(b), blob: b }; el.src = M.url; el.preload = 'auto'; this.music(true);
    try { G.audio.init(); M.node = G.audio.ctx.createMediaElementSource(el); M.gain = G.audio.ctx.createGain(); M.node.connect(M.gain).connect(G.audio.master); M.buf = await G.audio.ctx.decodeAudioData(await b.arrayBuffer()); const d = M.buf.getChannelData(0), n = Math.ceil(M.buf.duration * 20), s = d.length / n; M.peaks = Float32Array.from({ length: n }, (_, i) => { let x = 0; for (let j = i * s | 0, e = (i + 1) * s; j < e; j += 7) x = Math.max(x, Math.abs(d[j] || 0)); return x; }); m.dur = M.buf.duration; } catch (e) { console.info('Song could not be read', e?.message); } this.emit('music');
  }
  fadeGain(t = this.t) { const p = this.p, L = this.edit.length; return clamp(p.fadeIn ? t / p.fadeIn : 1, 0, 1) * clamp(p.fadeOut ? (L - t) / p.fadeOut : 1, 0, 1); }
  music(hard) { const G = this.G, f = this.fadeGain(), go = this.on_ && this.playing && !this.ex; if (G.audio.sfx && this.on_) G.audio.sfx.gain.value = this.p.sfx * (go ? f : 1); const M = this.mus, m = this.p.music; if (!M || !m) return; if (M.gain) M.gain.gain.value = m.vol * f; const at = this.t + m.off, ok = go && at < (m.dur || 1e9); if (!ok) { if (!M.el.paused) M.el.pause(); } if (ok && (hard || M.el.paused || Math.abs(M.el.currentTime - at) > 0.18)) M.el.currentTime = at; if (ok && M.el.paused) M.el.play().catch(() => { }); }
}
const wrap = a => ((a + 180) % 360 + 360) % 360 - 180;
