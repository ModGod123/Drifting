import { rng, clamp, smooth, damp } from '../core/util.js';
// Engine voice: combustion pulses are synthesised per cylinder into seamless loops at several reference speeds,
// then cross-faded by rpm and by load, so throttle and revs both change the timbre.
const REF = [1000, 2000, 3400, 5200, 7400];
function loop(ctx, cyl, rpm, load, seed) {
  const sr = ctx.sampleRate, cycle = 120 / rpm, cycles = Math.max(4, Math.round(0.9 / cycle)), N = Math.round(cycles * cycle * sr), buf = ctx.createBuffer(1, N, sr), d = buf.getChannelData(0), r = rng(seed), amps = Array.from({ length: cyl }, () => 0.8 + r() * 0.4), off = Array.from({ length: cyl }, (_, i) => cyl === 8 ? [0, -0.035, 0.02, 0.05, 0, -0.03, 0.03, -0.02][i] : (r() - 0.5) * 0.012);
  const modes = [[62 + cyl * 5, 22, 0.9], [130 + cyl * 9, 30, 0.75], [255, 48, load ? 0.55 : 0.28], [480, 75, load ? 0.42 : 0.16], [910, 120, load ? 0.26 : 0.07], [1750, 210, load ? 0.13 : 0.03]];
  for (let c = 0; c < cycles; c++) for (let i = 0; i < cyl; i++) { const t0 = Math.floor((c + (i + off[i]) / cyl) * cycle * sr + N) % N, a = amps[i] * (0.9 + r() * 0.2), len = Math.floor(Math.min(0.06, cycle * 1.2) * sr); let n1 = 0; for (let k = 0; k < len; k++) { const t = k / sr; let s = 0; for (const [f, q, g] of modes) s += Math.sin(6.2832 * f * t) * Math.exp(-q * t) * g; n1 += ((r() * 2 - 1) - n1) * 0.35; s += n1 * Math.exp(-t * 90) * (load ? 0.8 : 0.25); d[(t0 + k) % N] += s * a; } }
  let m = 0, dc = 0; for (let i = 0; i < N; i++) dc += d[i]; dc /= N; for (let i = 0; i < N; i++) { d[i] -= dc; m = Math.max(m, Math.abs(d[i])); } for (let i = 0; i < N; i++) { const x = d[i] / m * (load ? 2.1 : 1.3); d[i] = Math.tanh(x) * 0.62; } return buf;
}
const cache = new Map();
export class EngineAudio {
  constructor(ctx, out, cyl, { light = false } = {}) {
    this.ctx = ctx; this.out = ctx.createGain(); this.out.gain.value = 0; this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 3000; this.body = ctx.createBiquadFilter(); this.body.type = 'peaking'; this.body.frequency.value = 180; this.body.gain.value = 5; this.lp.connect(this.body).connect(this.out).connect(out); this.v = [];
    const refs = light ? [1400, 4200] : REF; for (const rpm of refs) for (const load of [0, 1]) { const k = cyl + '-' + rpm + '-' + load; if (!cache.has(k)) cache.set(k, loop(ctx, cyl, rpm, load, cyl * 100 + rpm + load)); const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = cache.get(k); s.loop = true; g.gain.value = 0; s.connect(g).connect(this.lp); s.start(0, Math.random() * 0.5); this.v.push({ s, g, rpm, load }); } this.refs = refs; this.load = 0;
  }
  update(dt, rpm, thr, o = {}) {
    const t = this.ctx.currentTime, R = this.refs; this.load = damp(this.load, thr, 14, dt); const jit = 1 + (Math.random() - 0.5) * 0.004; let i = 0; while (i < R.length - 2 && rpm > R[i + 1]) i++; const f = clamp((Math.log(rpm) - Math.log(R[i])) / (Math.log(R[i + 1]) - Math.log(R[i])), 0, 1);
    for (const v of this.v) { const k = R.indexOf(v.rpm), w = k === i ? Math.cos(f * 1.5708) : k === i + 1 ? Math.sin(f * 1.5708) : 0, l = v.load ? Math.sqrt(this.load) : Math.sqrt(1 - this.load) * 0.62; v.g.gain.setTargetAtTime(w * l, t, 0.02); v.s.playbackRate.setTargetAtTime(clamp(rpm / v.rpm * jit, 0.2, 4), t, 0.015); }
    this.lp.frequency.setTargetAtTime((700 + rpm * 0.55 + this.load * 3800) * (o.open ?? 1) * (o.muffle ?? 1), t, 0.03); this.out.gain.setTargetAtTime((0.34 + 0.4 * this.load + 0.22 * clamp(rpm / 8000, 0, 1)) * (o.gain ?? 1), t, 0.04);
  }
  stop() { for (const v of this.v) { try { v.s.stop(); } catch { } v.s.disconnect(); v.g.disconnect(); } this.out.disconnect(); }
}
