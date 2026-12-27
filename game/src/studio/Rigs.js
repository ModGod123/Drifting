import * as THREE from 'three';
import { clamp, lerp } from '../core/util.js';
// Editor cameras. Every rig works out its view from the recording alone, so scrubbing, playing and exporting always give the same picture.
export const PATHW = 0.8; // seconds of travel a camera path averages over, so it does not whip round when the car hits something
const v = () => new THREE.Vector3(), RAD = Math.PI / 180, UP = new THREE.Vector3(0, 1, 0);
const base = { fov: 50, roll: 0, shake: 0, push: 0 }, fol = o => ({ kind: 'follow', yaw: 0, dist: 6.2, h: 1, aim: 0.15, lead: 1.2, spin: 0, lock: 'travel', smooth: 0.45, ...base, ...o }), mnt = o => ({ kind: 'mount', on: 'cockpit', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, ...base, fov: 66, ...o });
export const RIGS = {
  trackside: ['Trackside', () => ({ kind: 'tripod', at: null, q: null, track: true, zoom: 1, ...base })], chase: ['Chase', () => fol({ yaw: 10, h: 0.85, fov: 52 })], low: ['Low chase', () => fol({ yaw: 24, dist: 4.4, h: 0.05, fov: 60, aim: 0.2 })], front: ['Front', () => fol({ yaw: 158, dist: 5.4, h: 0.1, lead: 0, fov: 46 })], side: ['Side', () => fol({ yaw: 92, dist: 5.6, h: 0.3, lead: 0, fov: 44 })], orbit: ['Orbit', () => fol({ yaw: 30, dist: 5.6, h: 1, lead: 0, spin: 22, lock: 'world', fov: 46 })],
  drone: ['Drone', () => fol({ yaw: 28, dist: 10, h: 7, lead: 3, fov: 46 })], top: ['Overhead', () => fol({ yaw: 0, dist: 0.6, h: 17, lead: 2, aim: 0, fov: 48 })], cockpit: ['Cockpit', () => mnt({ on: 'cockpit' })], hood: ['Bonnet', () => mnt({ on: 'hood' })], bumper: ['Bumper', () => mnt({ on: 'bumper' })], wheel: ['Wheel', () => mnt({ on: 'wheel', fov: 62 })], driver: ['Facing driver', () => mnt({ on: 'driver', yaw: 180, fov: 48 })], path: ['Camera path', () => ({ kind: 'path', keys: [], space: 'car', aim: true, ...base })],
};
export const rigName = c => c.kind === 'tripod' ? 'Trackside' : c.kind === 'path' ? 'Camera path' : RIGS[c.preset]?.[0] || (c.kind === 'mount' ? 'On the car' : 'Follow');
export const makeRig = k => ({ ...RIGS[k][1](), preset: k });
const m4 = new THREE.Matrix4(), A = v(), B = v(), C = v(), D = v(), q1 = new THREE.Quaternion(), e1 = new THREE.Euler();
// where the car is and which way it is going at a moment of the recording
export function track(rec, T, w = 0.35, out = {}) {
  const P = t => { t = clamp(t, rec.t0, rec.t1); const j = rec.find(t), a = rec.at(j), b = rec.at(j + 1), f = clamp((t - a[0]) / (b[0] - a[0] || 1), 0, 1), g = Math.hypot(b[1] - a[1], b[3] - a[3]) > 6 ? 0 : f; return [a[1] + (b[1] - a[1]) * g, a[2] + (b[2] - a[2]) * g, a[3] + (b[3] - a[3]) * g, a]; };
  const p = P(T), a = P(T - w), b = P(T + w), r = p[3], qx = r[4], qy = r[5], qz = r[6], qw = r[7], fx = 2 * (qx * qz + qw * qy), fz = 1 - 2 * (qx * qx + qy * qy); let dx = b[0] - a[0], dz = b[2] - a[2]; if (Math.hypot(dx, dz) > 70 * w * 2 + 8) dx = dz = 0; dx += fx * 0.35; dz += fz * 0.35; const l = Math.hypot(dx, dz) || 1; out.x = p[0]; out.y = p[1]; out.z = p[2]; out.dx = dx / l; out.dz = dz / l; const n = Math.hypot(fx, fz) || 1; out.fx = fx / n; out.fz = fz / n; return out;
}
const lookQ = (pos, at, q) => { if (pos.distanceToSquared(at) < 1e-6) return q; const d = D.copy(at).sub(pos); m4.lookAt(pos, at, Math.abs(d.y) > d.length() * 0.999 ? C.set(0, 0, 1) : UP); return q.setFromRotationMatrix(m4); };
// ---- camera path: smooth curve through the saved views, stored in world space or relative to the moving car
const herm = (p0, p1, m0, m1, t) => { const a = t * t, b = a * t; return (2 * b - 3 * a + 1) * p0 + (b - 2 * a + t) * m0 + (3 * a - 2 * b) * p1 + (b - a) * m1; };
export function pathAt(cam, k) {
  const K = cam.keys; if (!K.length) return null; if (K.length === 1 || k <= K[0].k) return { p: [...K[0].p], q: [...K[0].q], fov: K[0].fov }; if (k >= K.at(-1).k) { const e = K.at(-1); return { p: [...e.p], q: [...e.q], fov: e.fov }; } let i = 0; while (K[i + 1].k < k) i++; const a = K[i], b = K[i + 1], h = b.k - a.k || 1e-6, t = (k - a.k) / h, tan = (j, f) => { const l = K[Math.max(0, j - 1)], r = K[Math.min(K.length - 1, j + 1)]; return j === 0 || j === K.length - 1 ? 0 : (f(r) - f(l)) / (r.k - l.k || 1) * h; };
  const g = f => herm(f(a), f(b), tan(i, f), tan(i + 1, f), t), s = t * t * (3 - 2 * t), q = q1.set(...a.q).slerp(new THREE.Quaternion(...b.q), s); return { p: [0, 1, 2].map(n => g(x => x.p[n])), q: q.toArray(), fov: g(x => x.fov) };
}
const frameYaw = f => Math.atan2(f.dx, f.dz);
export function toSpace(space, f, pos, q) { if (space === 'world') return { p: pos.toArray(), q: q.toArray() }; const y = frameYaw(f), i = new THREE.Quaternion().setFromAxisAngle(UP, -y); return { p: pos.clone().sub(A.set(f.x, f.y, f.z)).applyQuaternion(i).toArray(), q: i.multiply(q).toArray() }; }
export function fromSpace(space, f, k, pos, q) { pos.set(...k.p); q.set(...k.q); if (space === 'world') return; const i = new THREE.Quaternion().setFromAxisAngle(UP, frameYaw(f)); pos.applyQuaternion(i).add(A.set(f.x, f.y, f.z)); q.premultiply(i); }
// writes position, rotation, field of view and focus distance into o
export function solve(cam, ctx, o) {
  const { car, rec, T, lt, k, world, tt } = ctx, R = car.root, p = R.position, f = track(rec, T, cam.kind === 'follow' ? 0.12 + cam.smooth * 0.9 : PATHW, o.f ||= {}); let fov = cam.fov, floor = true;
  if (cam.kind === 'follow') {
    const dx = cam.lock === 'car' ? f.fx : cam.lock === 'world' ? 0 : f.dx, dz = cam.lock === 'car' ? f.fz : cam.lock === 'world' ? 1 : f.dz, a = (cam.yaw + cam.spin * lt) * RAD, s = Math.sin(a), c = Math.cos(a), bx = -(dx * c + dz * s), bz = -(dz * c - dx * s), d = cam.dist * (1 - cam.push * k * 0.75); o.pos.set(p.x + bx * d, p.y + cam.h, p.z + bz * d); B.set(p.x + f.dx * cam.lead, p.y + cam.aim, p.z + f.dz * cam.lead); if (cam.dist < 1.5) { m4.lookAt(o.pos, B, C.set(dx, 0, dz)); o.q.setFromRotationMatrix(m4); } else floor = B.clone();
  } else if (cam.kind === 'mount') {
    const S = car.shape, O = car.off, at = { cockpit: () => [car.eye[0], car.eye[1] + O[1], car.eye[2] + O[2]], hood: () => [0, S.b.hoodY + 0.27 + O[1], S.b.cowl + 0.1 + O[2]], bumper: () => [0, 0.46 + O[1], S.zF + 0.06 + O[2]], wheel: () => [S.W + 0.75, 0.42 + O[1], -1.7 + O[2]], driver: () => [0.12, S.b.hoodY + 0.5 + O[1], S.b.cowl + 0.75 + O[2]] }[cam.on](); o.pos.set(at[0] + cam.x, at[1] + cam.y, at[2] + cam.z).applyQuaternion(R.quaternion).add(p); B.set(0, cam.on === 'driver' ? -0.12 : -0.05, 1).applyAxisAngle(C.set(1, 0, 0), -cam.pitch * RAD).applyAxisAngle(UP, (cam.yaw - (cam.on === 'wheel' ? 12 : 0)) * RAD).applyQuaternion(R.quaternion).add(o.pos); C.set(0, 1, 0).applyQuaternion(R.quaternion).lerp(UP, 0.15).normalize(); m4.lookAt(o.pos, B, C); o.q.setFromRotationMatrix(m4); fov *= 1 - cam.push * k * 0.5; floor = false;
  } else if (cam.kind === 'tripod') {
    o.pos.set(...(cam.at || [p.x + 6, p.y + 1.5, p.z + 6])); if (cam.track || !cam.q) { lookQ(o.pos, B.copy(p).setY(p.y + 0.15), o.q); fov = clamp(620 / Math.max(6, o.pos.distanceTo(p)) / cam.zoom, 6, 85); } else o.q.set(...cam.q); fov = clamp(fov * (1 - cam.push * k * 0.6), 5, 110);
  } else { const g = pathAt(cam, k); if (g) { fromSpace(cam.space, f, g, o.pos, o.q); fov = g.fov; } else { o.pos.set(p.x - f.dx * 6, p.y + 1.2, p.z - f.dz * 6); lookQ(o.pos, p, o.q); } if (cam.aim) floor = B.copy(p).setY(p.y + 0.15).clone(); }
  if (floor) { const g = world.height(o.pos.x, o.pos.z, p.y + 3) + 0.22; if (o.pos.y < g) o.pos.y = g; if (floor !== true) lookQ(o.pos, floor, o.q); }
  if (cam.shake) { const s = cam.shake, n = (a, b) => Math.sin(tt * a) * 0.6 + Math.sin(tt * a * 2.3 + b) * 0.4, m = Math.min(1, 0.45 + car.phys.speed / 40); e1.set(n(1.9, 1) * 0.02 * s + n(11, 2) * 0.004 * s * m, n(1.4, 4) * 0.026 * s + n(9, 1) * 0.004 * s * m, n(1.1, 3) * 0.014 * s); o.q.multiply(q1.setFromEuler(e1)); o.pos.y += n(7, 2) * 0.012 * s * m; }
  if (cam.roll) o.q.multiply(q1.setFromAxisAngle(C.set(0, 0, 1), cam.roll * RAD)); o.fov = clamp(fov, 4, 120); o.focus = o.pos.distanceTo(p); return o;
}
// pick a roadside spot that can see the car through as much of the shot as possible
export function placeTripod(G, rec, c) {
  const M = G.cam, best = { s: -1, at: null }, pts = [0.08, 0.3, 0.5, 0.7, 0.92].map(u => track(rec, lerp(c.a, c.b, u), 0.3)), mid = pts[2];
  for (let i = 0; i < 14; i++) { const src = pts[i % 3 === 0 ? 0 : 1], T = lerp(c.a, c.b, i % 3 === 0 ? 0.08 : 0.3), r = rec.at(rec.find(T)), car = { phys: { v: [r[8], r[9], r[10]], speed: Math.hypot(r[8], r[9], r[10]) } }, s = M.pickShot(A.set(src.x, src.y, src.z).clone(), new THREE.Vector3(src.dx, 0, src.dz), car, 'low'); let at = s.at; if (s.kind !== 'side') { const l = (i % 2 ? 1 : -1) * (6 + i * 0.4); at = v().set(mid.x + mid.dz * l, 0, mid.z - mid.dx * l); at.y = G.world.height(at.x, at.z, mid.y + 6) + 1.4; } let n = s.kind === 'side' ? 0.5 : 0; for (const q of pts) { const d = Math.hypot(q.x - at.x, q.z - at.z); if (d > 3 && d < 60 && M.sees(at, B.set(q.x, q.y + 0.3, q.z))) n += 1 + (d < 30 ? 0.3 : 0); if (d < 2.4) n -= 3; } if (n > best.s) { best.s = n; best.at = at.toArray(); } } return best.at || [mid.x + mid.dz * 7, mid.y + 1.5, mid.z - mid.dx * 7];
}
