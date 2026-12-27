import { clamp } from '../core/util.js';
import { RPM } from './Engine.js';
export class Transmission {
  constructor() { this.gear = 1; this.timer = 0; this.engage = 1; this.next = 1; this.events = []; this.limTime = 0; this.hold = 0; }
  configure(t) {
    this.ratios = t.gears.slice(0, t.gearCount); this.final = t.finalDrive; this.mode = t.gearbox; // auto | manual | sequential
    this.time = t.shiftTime * (t.gearbox === 'sequential' ? 0.45 : 1); this.bite = t.clutchBite; this.cap = t.clutchTorque;
    this.gear = Math.min(this.gear, this.ratios.length);
  }
  ratio(g = this.gear) { return g === 0 ? 0 : g < 0 ? -this.ratios[0] * 1.05 * this.final : this.ratios[g - 1] * this.final; }
  shift(d) { this.to(clamp(this.next + d, -1, this.ratios.length)); }
  to(g) { if (g === this.next) return; this.next = g; this.timer = this.time; this.engage = 0; this.events.push('shift'); }
  update(dt, st) { // st:{rpm,limit,speed(m/s fwd),wheelR,throttle,brake,drift}
    if (this.timer > 0) { this.timer -= dt; if (this.timer <= 0) this.gear = this.next; }
    else this.engage = Math.min(1, this.engage + dt * this.bite * 9);
    this.hold -= dt;
    if (this.mode !== 'auto' || this.timer > 0) return;
    if (this.gear > 0) {
      const gRpm = Math.abs(st.speed) / st.wheelR * this.ratio() * RPM;
      this.limTime = st.rpm > st.limit * 0.9 ? this.limTime + dt : Math.max(0, this.limTime - dt);
      if (this.gear < this.ratios.length && st.rpm > st.limit * 0.93 && this.hold <= 0 && (gRpm > st.limit * (st.drift ? 0.74 : 0.66) || this.limTime > (st.drift ? 1.1 : 0.7) && gRpm * this.ratios[this.gear] / this.ratios[this.gear - 1] > st.limit * 0.3)) { this.shift(1); this.hold = 0.7; this.limTime = 0; }
      else if (this.gear > (st.speed > 6.5 && (st.drift || st.throttle < 0.5 || st.speed > 10) ? 2 : 1) && this.hold <= 0) {
        const down = gRpm * this.ratios[this.gear - 2] / this.ratios[this.gear - 1];
        if (down < st.limit * (st.throttle > 0.6 ? 0.66 : 0.5) && st.rpm < st.limit * (st.drift ? 0.5 : 0.6)) { this.shift(-1); this.hold = 0.55; }
      }
    }
  }
}
