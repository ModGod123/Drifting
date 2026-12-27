import { clamp, lerp, approach } from '../core/util.js';
export const RPM = 60 / (2 * Math.PI);
export const ECU = { street: { name: 'Street', p: 1, thr: 1, pops: 0.25 }, sport: { name: 'Sport', p: 1.04, thr: 0.8, pops: 0.6 }, race: { name: 'Race', p: 1.08, thr: 0.62, pops: 0.9 }, antilag: { name: 'Anti-lag', p: 1.05, thr: 0.7, pops: 1, lag: 0.55 }, eco: { name: 'Eco', p: 0.88, thr: 1.5, pops: 0 } };
const STAGE = [1, 1.03, 1.06, 1.1];
export class Engine {
  constructor() { this.w = 95; this.boost = 0; this.thr = 0; this.cut = 0; this.events = []; this.torque = 0; this.health = 1; }
  configure(t) {
    this.t = t; this.ecu = ECU[t.ecu] || ECU.street;
    this.limit = t.rpmLimit; this.idle = 850;
    const flow = STAGE[t.intake] * STAGE[t.exhaust];
    const boostGain = 1 + t.boost * 0.42;                   // figures quoted by the UI are at full boost
    const pRpm = this.limit * 0.88;
    this.peakT = t.torque * flow * this.ecu.p;
    this.pT = Math.min(t.hp * flow * this.ecu.p * 7120 / pRpm, this.peakT * 1.02);
    this.base = 1 / boostGain;
    this.lowFill = clamp(0.42 + t.displacement * 0.07, 0.45, 0.85);
    this.inertia = 0.10 + t.displacement * 0.022;
    this.brakeT = (12 + t.displacement * 13) * t.engineBrake;
    this.spool = t.turboResponse * (1 + 0.12 * t.exhaust);
  }
  curve(rpm) { // full-throttle, full-boost torque
    const x = rpm / this.limit;
    if (x < 0.12) return this.peakT * this.lowFill * 0.8;
    if (x < 0.45) return this.peakT * lerp(this.lowFill * 0.8, 1, Math.sin((x - 0.12) / 0.33 * Math.PI / 2));
    if (x < 0.62) return this.peakT;
    if (x < 0.88) return lerp(this.peakT, this.pT, (x - 0.62) / 0.26);
    return this.pT * (1 - (x - 0.88) * 1.6);
  }
  peakPower() { let p = 0; for (let r = 1500; r < this.limit; r += 100) p = Math.max(p, this.curve(r) * r / 7120); return p; }
  // returns net crank torque
  update(dt, pedal) {
    const rpm = this.w * RPM, t = this.t;
    pedal = Math.pow(pedal, this.ecu.thr);
    this.thr = approach(this.thr, pedal, dt * t.throttleResponse * 7);
    if (t.boost > 0.01) {
      const lag = this.ecu.lag || 0;
      const want = t.boost * clamp((rpm - this.limit * 0.22) / (this.limit * 0.25), 0, 1) * Math.max(this.thr, rpm > 3500 ? lag : 0);
      this.boost += (want - this.boost) * Math.min(1, dt * (want > this.boost ? 2.2 * this.spool : 7));
      if (this.boost > 0.35 && pedal < 0.15 && !this.bov) { this.bov = 1; this.events.push('bov'); }
      if (pedal > 0.4) this.bov = 0;
    } else this.boost = 0;
    if (rpm > this.limit) { if (this.cut <= 0) this.events.push('limiter'); this.cut = 0.05; }
    this.cut -= dt;
    const live = this.cut > 0 ? 0 : 1;
    const boosted = this.base * (1 + this.boost * 0.42);
    let T = this.curve(rpm) * this.thr * boosted * live * this.health;
    const x = rpm / this.limit;
    T -= this.brakeT * (0.35 + 0.65 * x) * (1 - 0.75 * this.thr) + 4;
    if (rpm < this.idle + 100) T += clamp((this.idle + 60 - rpm) * 0.35, 0, 130);
    if (this.prevThr > 0.6 && pedal < 0.1 && rpm > this.limit * 0.55 && Math.random() < this.ecu.pops) this.events.push('pop');
    this.prevThr += (pedal - (this.prevThr || 0)) * Math.min(1, dt * 12); if (!(this.prevThr >= 0)) this.prevThr = 0;
    return this.torque = T;
  }
  get rpm() { return this.w * RPM; }
}
