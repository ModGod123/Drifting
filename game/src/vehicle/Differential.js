// Velocity-level clutch-pack differential. Locking acts as an impulse that equalises wheel speeds, limited by the lock torque.
export const DIFFS = { open: 'Open', lsd1: '1-way LSD', lsd15: '1.5-way LSD', lsd2: '2-way LSD', welded: 'Welded / spool' };
export class Differential {
  configure(t) { this.type = t.diffType; this.acc = t.diffAccel; this.dec = t.diffDecel; this.pre = t.diffPreload; }
  lockTorque(axleT) {
    switch (this.type) {
      case 'open': return 4;
      case 'welded': return 1e7;
      case 'lsd1': return this.pre + (axleT > 0 ? axleT * this.acc * 0.7 : 0);
      case 'lsd15': return this.pre + (axleT > 0 ? axleT * this.acc : -axleT * this.dec * 0.5) * 0.7;
      default: return this.pre + (axleT > 0 ? axleT * this.acc : -axleT * this.dec) * 0.7;
    }
  }
  apply(a, b, axleT, dt) { // a,b: wheels {w,I}
    a.w += axleT * 0.5 * dt / a.I; b.w += axleT * 0.5 * dt / b.I;
    const dw = a.w - b.w, need = dw / (1 / a.I + 1 / b.I), cap = this.lockTorque(axleT) * dt;
    const j = Math.max(-cap, Math.min(cap, need));
    a.w -= j / a.I; b.w += j / b.I;
  }
}
