import { clamp, clone, uid } from '../core/util.js';
import { SURFACES } from '../vehicle/TireModel.js';
import { ENVS } from './Environments.js';
// JSON track format. Everything that enters the game (files, share codes, old saves) passes through normalizeTrack.
export const VERSION = 1;
const num = (v, d, a, b) => { v = +v; return Number.isFinite(v) ? clamp(v, a, b) : d; };
const surf = v => SURFACES.some(s => s.id === v) ? v : null;
export function normalizeNode(n, env) {
  const E = ENVS[env];
  return { x: num(n.x, 0, -9e3, 9e3), y: num(n.y, 0, -200, 400), z: num(n.z, 0, -9e3, 9e3), w: num(n.w, E.road, 3, 60), bank: num(n.bank, 0, -35, 35), curv: num(n.curv, 1, 0.1, 2.2),
    surf: surf(n.surf) || E.surf, grip: num(n.grip, 1, 0.2, 1.6), rough: num(n.rough, 0, 0, 1), wet: num(n.wet, 0, 0, 1), bl: num(n.bl, E.barrier, 0, 3) | 0, br: num(n.br, E.barrier, 0, 3) | 0 };
}
export function normalizeTrack(t) {
  if (!t || typeof t !== 'object') throw new Error('That is not track data');
  if (t.type && t.type !== 'track') throw new Error(`This file holds a ${t.type}, not a track`);
  if (t.data) t = t.data;
  const env = ENVS[t.env] ? t.env : 'circuit';
  const roads = (Array.isArray(t.roads) ? t.roads : []).slice(0, 40).map(r => ({ closed: !!r.closed, bridge: !!r.bridge, mark: num(r.mark, ENVS[env].mark, 0, 3) | 0, nodes: (Array.isArray(r.nodes) ? r.nodes : []).slice(0, 400).map(n => normalizeNode(n, env)) })).filter(r => r.nodes.length > 1);
  const pads = (Array.isArray(t.pads) ? t.pads : []).slice(0, 40).map(p => ({ x: num(p.x, 0, -9e3, 9e3), y: num(p.y, 0, -100, 200), z: num(p.z, 0, -9e3, 9e3), w: num(p.w, 60, 4, 900), d: num(p.d, 60, 4, 900), r: num(p.r, 0, -7, 7), surf: surf(p.surf) || 'asphalt', mark: num(p.mark, 0, 0, 3) | 0, roof: !!p.roof, grip: num(p.grip, 1, 0.2, 1.6), wet: num(p.wet, 0, 0, 1) }));
  if (!roads.length && !pads.length) throw new Error('The track has no road');
  return { v: VERSION, type: 'track', id: String(t.id || uid()).slice(0, 40), name: String(t.name || 'Untitled track').slice(0, 60), env, elev: num(t.elev, 1, 0, 3), roads, pads,
    objects: (Array.isArray(t.objects) ? t.objects : []).slice(0, 4000).filter(o => typeof o.t === 'string').map(o => ({ t: o.t.slice(0, 24), x: num(o.x, 0, -9e3, 9e3), z: num(o.z, 0, -9e3, 9e3), y: o.y == null ? null : num(o.y, 0, -200, 400), r: num(o.r, 0, -50, 50), s: num(o.s, 1, 0.2, 6) })),
    clips: Array.isArray(t.clips) ? t.clips : null, spawn: t.spawn && Number.isFinite(+t.spawn.x) ? { x: +t.spawn.x, z: +t.spawn.z, y: +t.spawn.y || 0, r: +t.spawn.r || 0 } : null };
}
export const encodeShare = o => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function decodeShare(s) {
  s = s.trim();
  if (s.startsWith('{')) return JSON.parse(s);
  return JSON.parse(decodeURIComponent(escape(atob(s.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/')))));
}
export const duplicateTrack = t => ({ ...clone(t), id: uid(), name: (t.name + ' copy').slice(0, 60) });
