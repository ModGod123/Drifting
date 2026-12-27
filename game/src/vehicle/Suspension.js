import { clamp } from '../core/util.js';
// One corner: spring, bump/rebound damper and bump stop. Anti-roll bars are applied per axle by VehiclePhysics.
export class Corner {
  constructor() { this.comp = 0; this.vel = 0; this.len = 0.3; this.fz = 0; this.contact = false; this.travel = 0; }
  configure({ k, bump, rebound, static: fz, ride, maxTravel = 0.16 }) {
    this.k = k; this.cb = bump; this.cr = rebound;
    this.L0 = ride + fz / k;            // spring seat is set so the car settles exactly at the requested ride height
    this.ride = ride; this.min = Math.max(0.02, ride - maxTravel * 0.55);
  }
  solve(len, vel, arb) {
    this.len = clamp(len, this.min * 0.6, this.L0);
    const comp = this.comp = this.L0 - len;
    this.vel = vel; this.contact = comp > 0;
    if (!this.contact) { this.fz = 0; this.travel = -(this.L0 - this.ride); return 0; }
    let f = this.k * comp + (vel > 0 ? this.cb : this.cr) * vel + arb;
    if (len < this.min) f += (this.min - len) * this.k * 9 + Math.max(0, vel) * this.cb;
    this.travel = this.ride - len;
    return this.fz = Math.max(0, f);
  }
}
