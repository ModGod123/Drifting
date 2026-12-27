import { clamp } from '../core/util.js';
// Pacejka-style tyre: one normalised magic-formula curve driven by combined slip, with
// contact-patch relaxation, load sensitivity, temperature, pressure, camber and wear.
export const COMPOUNDS = {
  eco:   { name: 'Economy',     mu: 0.86, C: 1.30, tOpt: 60,  tWid: 70, wet: 0.24, heat: 0.8, wear: 0.5, smoke: 0.8 },
  street:{ name: 'Street',      mu: 1.04, C: 1.30, tOpt: 70,  tWid: 70, wet: 0.24, heat: 0.95, wear: 0.8, smoke: 1 },
  drift: { name: 'Drift',       mu: 1.08, C: 1.25, tOpt: 85,  tWid: 85, wet: 0.32, heat: 1.0, wear: 1.0, smoke: 1.35 },
  semi:  { name: 'Semi-slick',  mu: 1.20, C: 1.36, tOpt: 90,  tWid: 60, wet: 0.42, heat: 1.1, wear: 1.3, smoke: 1.15 },
  slick: { name: 'Slick',       mu: 1.36, C: 1.42, tOpt: 98,  tWid: 50, wet: 0.62, heat: 1.2, wear: 1.7, smoke: 1.1 },
  rain:  { name: 'Wet weather', mu: 0.95, C: 1.30, tOpt: 50,  tWid: 45, wet: 0.09, heat: 1.35, wear: 1.8, smoke: 0.9 },
  gravel:{ name: 'Gravel',      mu: 0.90, C: 1.22, tOpt: 60,  tWid: 80, wet: 0.16, heat: 0.9, wear: 1.0, smoke: 0.8, loose: 0.35 },
  snow:  { name: 'Studded snow',mu: 0.80, C: 1.25, tOpt: 20,  tWid: 70, wet: 0.14, heat: 1.0, wear: 1.8, smoke: 0.6, loose: 0.7 },
};
export const SURFACES = [
  { id: 'asphalt',  name: 'Asphalt',       grip: 1.00, rough: 0.0,  loose: 0, wetK: 1.0 },
  { id: 'oldasphalt', name: 'Worn asphalt', grip: 0.93, rough: 0.35, loose: 0, wetK: 1.0 },
  { id: 'concrete', name: 'Concrete',      grip: 0.95, rough: 0.12, loose: 0, wetK: 1.05 },
  { id: 'gravel',   name: 'Gravel',        grip: 0.62, rough: 0.8,  loose: 1, wetK: 0.35 },
  { id: 'dirt',     name: 'Dirt',          grip: 0.58, rough: 0.7,  loose: 1, wetK: 0.9 },
  { id: 'grass',    name: 'Grass',         grip: 0.48, rough: 0.8,  loose: 1, wetK: 0.9 },
  { id: 'snow',     name: 'Snow',          grip: 0.36, rough: 0.35, loose: 1, wetK: 0.2 },
  { id: 'polished', name: 'Polished floor',grip: 0.80, rough: 0.0,  loose: 0, wetK: 1.2 },
];
export const surfIndex = id => Math.max(0, SURFACES.findIndex(s => s.id === id));

export class Tire {
  constructor() { this.ux = 0; this.uy = 0; this.temp = 45; this.wear = 0; this.fx = 0; this.fy = 0; this.slip = 0; this.kappa = 0; this.alpha = 0; this.slipV = 0; this.mu = 1; }
  configure(o) { // {compound,width(mm),pressure(bar),grip,fz0}
    const c = this.c = COMPOUNDS[o.compound] || COMPOUNDS.street;
    this.width = o.width;
    const w = o.width / 235;
    this.muBase = c.mu * o.grip * Math.pow(w, 0.16);
    const pOpt = 2.1, dp = o.pressure - pOpt;
    this.muBase *= 1 - 0.07 * dp * dp;                       // over/under inflation costs grip
    this.peakY = 0.150 * (1 - 0.13 * dp) / Math.pow(w, 0.12);// soft tyre = larger peak slip angle
    this.peakX = 0.105 * (1 - 0.08 * dp);
    this.heatK = c.heat * (1 - 0.12 * dp) / w;               // low pressure flexes and heats more
    this.fz0 = o.fz0;
    this.loadSens = 0.13 / Math.pow(w, 0.5);
    this.B = Math.tan(Math.PI / (2 * c.C));
  }
  gripFactor(surf, wet, gripMul, speed, puddle) {
    const c = this.c, dt = (this.temp - c.tOpt) / c.tWid;
    let mu = this.muBase * (1 - 0.24 * Math.min(1, dt * dt)) * (1 - 0.28 * this.wear * this.wear);
    let g = surf.grip * gripMul;
    if (surf.loose) g += (c.loose || 0) * (0.85 - surf.grip) * 0.8;
    g *= 1 - clamp(wet * c.wet * surf.wetK, 0, 0.75);
    if (puddle > 0) g *= 1 - clamp(puddle * smoothAqua(speed) * (c.wet + 0.15), 0, 0.7);
    return mu * g;
  }
  // vx,vy: contact patch velocity in tyre frame; wr: wheel surface speed. Forces returned in this.fx, this.fy
  update(dt, vx, vy, wr, fz, mu, camber) {
    const av = Math.abs(vx), sx = 0.11, sy = 0.32, vsx = wr - vx, vsy = -vy;
    this.ux = (this.ux + dt * vsx) / (1 + dt * av / sx);
    this.uy = (this.uy + dt * vsy) / (1 + dt * av / sy);
    let kx = this.ux / sx / this.peakX, ky = this.uy / sy / this.peakY;
    const m0 = Math.hypot(kx, ky), lim = 9;
    if (m0 > lim) { const q = lim / m0; kx *= q; ky *= q; this.ux *= q; this.uy *= q; }
    const tau = 0.012 / (1 + av * 0.6);                      // carcass damping, matters near standstill
    const ex = kx + vsx * tau / this.peakX, ey = ky + vsy * tau / this.peakY;
    const rho = Math.hypot(ex, ey);
    this.kappa = vsx / Math.max(av, 1.5); this.alpha = Math.atan2(vy, Math.max(av, 0.6)); this.slip = rho;
    this.slipV = Math.hypot(vsx, vsy);
    if (fz <= 0) { this.fx = this.fy = 0; this.mu = mu; return; }
    const load = clamp(1 - this.loadSens * (fz / this.fz0 - 1), 0.55, 1.2);
    const cam = 1 - 1.6 * Math.pow(camber + 0.045 * Math.sign(this.uy || 1) * 0, 2);
    const D = mu * load * cam * fz;
    const F = D * Math.sin(this.c.C * Math.atan(this.B * rho));
    const inv = rho > 1e-6 ? F / rho : 0;
    this.fx = inv * ex; this.fy = inv * ey + camber * fz * 0.55; // camber thrust
    this.mu = mu;
  }
  thermal(dt, speed, ambient, wet, wearRate) {
    const P = Math.hypot(this.fx, this.fy) * this.slipV;
    this.temp += dt * (P * 5.2e-5 * this.heatK - (this.temp - ambient) * (0.016 + speed * 0.0007 + wet * 0.03));
    this.temp = clamp(this.temp, -20, 260);
    this.wear = clamp(this.wear + dt * P * 2.2e-8 * this.c.wear * wearRate, 0, 1);
    return P;
  }
}
const smoothAqua = v => clamp((v - 14) / 22, 0, 1);
