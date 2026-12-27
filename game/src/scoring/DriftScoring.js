import { clamp, damp, Emitter } from '../core/util.js';
// Live drift scoring. It only reads the simulation; relaxed mode can switch it off entirely.
export class DriftScoring extends Emitter {
  constructor() { super(); this.reset(); }
  reset() { this.cur = null; this.combo = 1; this.pending = 0; this.total = 0; this.best = 0; this.bestAngle = 0; this.longest = 0; this.drifts = []; this.grace = 0; this.clipMeter = new Map(); this.angle = 0; this.clipsHit = 0; this.judged = { angle: 0, line: 0, speed: 0, n: 0 }; }
  update(dt, car, track, { strict = false } = {}) {
    const P = car.phys, v = P.speed, deg = Math.abs(P.beta) * 57.3, on = deg > 10 && deg < 130 && v > 6.5 && P.grounded >= 2; this.angle = v > 3 ? P.beta * 57.3 : 0;
    const sg = Math.sign(P.beta); let c = this.cur;
    if (on) {
      if (!c) c = this.cur = { t: 0, dist: 0, score: 0, max: 0, sum: 0, v0: v, vsum: 0, vmin: v, trans: 0, tq: [], jerk: 0, clip: [], last: sg, off: 0, log: [], lt: 0, prev: deg, hits: 0 };
      const da = clamp(deg, 0, 60), rate = da * v * 0.55; c.t += dt; c.dist += v * dt; c.max = Math.max(c.max, deg); c.sum += deg * dt; c.vsum += v * dt; c.vmin = Math.min(c.vmin, v); c.jerk += Math.abs(deg - c.prev); c.prev = deg; c.score += rate * dt * this.combo; this.grace = 1.3;
      if (sg !== c.last && deg > 12) { c.trans++; const q = clamp(1.25 - (c.off || 0) / 1.4, 0.2, 1); c.tq.push(q); c.last = sg; this.combo = Math.min(10, this.combo + 0.5 + q * 0.5); c.score += 150 * q * this.combo; this.emit('transition', q); } c.off = 0;
      this.combo = Math.min(10, this.combo + dt * 0.07); this.judged.angle += clamp(deg / 45, 0, 1) * dt; this.judged.speed += clamp(v / 22, 0, 1) * dt; this.judged.n += dt;
    } else if (c) { c.off += dt; this.grace -= dt; if (this.grace <= 0 || v < 2) this.finish(); }
    if (c) { c.lt -= dt; if (c.lt <= 0 && c.log.length < 1200) { c.lt = 0.1; c.log.push([+c.t.toFixed(1), Math.round(P.beta * 57.3), Math.round(v * 3.6), +(P.in.throttle).toFixed(2), +(P.steer * 57.3).toFixed(0)]); } }
    if (track?.clips.length) for (const k of track.clips) { const d = Math.hypot(k.x - P.p[0], k.z - P.p[2]), m = this.clipMeter.get(k); if (d < 9) { // distance from the nearest part of the body to the clip
        const lx = (k.x - P.p[0]) * P.X[0] + (k.z - P.p[2]) * P.X[2], lz = (k.x - P.p[0]) * P.Z[0] + (k.z - P.p[2]) * P.Z[2], g = Math.hypot(Math.max(0, Math.abs(lx) - P.half[0]), Math.max(0, Math.abs(lz - P.zc) - P.half[2])); if (!m) this.clipMeter.set(k, { d: g, on: on }); else { m.d = Math.min(m.d, g); m.on ||= on; } } else if (m && d > 11) { this.clipMeter.delete(k); if (m.on && m.d < 3.5) { const q = clamp(1 - m.d / 3.5, 0, 1); (this.cur || { clip: [] }).clip.push(q); const pts = Math.round(q * 600 * this.combo); if (this.cur) this.cur.score += pts; this.clipsHit++; this.judged.line += q; this.emit('clip', q, m.d, pts, k.type); } else if (strict) this.judged.line += 0; this.judged.clips = (this.judged.clips || 0) + 1; } }
    for (const i of P.impacts) if (i.vn > 2.2 && c && i.kind !== 'cone') { c.hits++; if (strict) { c.score *= 0.5; this.combo = 1; this.emit('hit'); } }
  }
  finish() { const c = this.cur; if (!c) return; this.cur = null; this.combo = 1; if (c.t < 0.6) return; c.score = Math.round(c.score); this.total += c.score; const nb = c.score > this.best; this.best = Math.max(this.best, c.score); this.bestAngle = Math.max(this.bestAngle, c.max); this.longest = Math.max(this.longest, c.dist); const a = analyze(c); this.drifts.push(a); if (this.drifts.length > 60) this.drifts.shift(); this.emit('drift', a, nb); }
  verdict() { const j = this.judged, n = j.n || 1, a = j.angle / n * 35, s = j.speed / n * 25, l = j.clips ? j.line / j.clips * 40 : 0; return { angle: a, speed: s, line: l, total: a + s + l }; }
}
export function analyze(c) {
  const avg = c.sum / c.t, mean = c.vsum / c.t; return { score: c.score, time: c.t, dist: c.dist, max: c.max, avg, speed: mean * 3.6, transitions: c.trans, transitionQ: c.tq.length ? c.tq.reduce((a, b) => a + b) / c.tq.length : null, smooth: clamp(1 - (c.jerk / c.t - c.max / c.t * 1.6) / 70, 0, 1), keep: clamp(c.vmin / Math.max(c.v0, 1), 0, 1.2), line: c.clip.length ? c.clip.reduce((a, b) => a + b) / c.clip.length : null, hits: c.hits, log: c.log, at: Date.now() };
}
