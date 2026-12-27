import { clamp, lerp, smooth, approach, DEG } from '../core/util.js';
import { Tire, SURFACES } from './TireModel.js';
import { Corner } from './Suspension.js';
import { Engine, RPM } from './Engine.js';
import { Transmission } from './Transmission.js';
import { Differential } from './Differential.js';
// Six-degree-of-freedom rigid body on four independent wheels.
// Body axes: +X left, +Y up, +Z forward. Wheels: 0 front-left, 1 front-right, 2 rear-left, 3 rear-right.
export const STEP = 1 / 400;
const G = 9.81;
const cross = (a, b, o) => { const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0]; o[0] = x; o[1] = y; o[2] = z; return o; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export class VehiclePhysics {
  constructor(world) {
    this.world = world;
    this.p = [0, 1, 0]; this.q = [0, 0, 0, 1]; this.v = [0, 0, 0]; this.o = [0, 0, 0]; // o: body-frame angular velocity
    this.X = [1, 0, 0]; this.Y = [0, 1, 0]; this.Z = [0, 0, 1];
    this.wheels = [0, 1, 2, 3].map(i => ({ i, w: 0, rot: 0, steer: 0, tire: new Tire(), sus: new Corner(), g: { h: 0, nx: 0, ny: 1, nz: 0, grip: 1, rough: 0, wet: 0, surf: 0, puddle: 0 }, cp: [0, 0, 0], power: 0, abs: 1 }));
    this.engine = new Engine(); this.gearbox = new Transmission(); this.diffF = new Differential(); this.diffR = new Differential();
    this.in = { throttle: 0, brake: 0, steer: 0, hand: 0, clutch: 0 };
    this.steer = 0; this.speed = 0; this.beta = 0; this.acc = [0, 0, 0]; this.impacts = []; this.odometer = 0;
    this.assist = { abs: true, tc: 0, wearRate: 1, ambient: 20, stability: 0 }; this.align = 0; this.tcCut = 1;
    this.F = [0, 0, 0]; this.T = [0, 0, 0]; this.airTime = 0;
  }
  configure(spec, t) {
    this.spec = spec; this.t = t;
    const m = this.m = spec.mass + (t.ballast || 0), L = this.L = spec.wheelbase, wf = spec.weightFront;
    this.a = L * (1 - wf); this.b = L * wf; this.cgh = spec.cgHeight;
    const H = spec.height, W = spec.width, Len = spec.length;
    this.I = [m * (Len * Len + H * H) / 12 * 0.92, m * (Len * Len + W * W) / 12 * 0.98, m * (W * W + H * H) / 12 * 1.05];
    this.engine.configure(t); this.gearbox.configure(t); this.diffF.configure({ ...t, diffType: spec.drive === 'RWD' ? 'open' : t.diffType, diffPreload: t.diffPreload * 0.6 }); this.diffR.configure(t);
    this.drive = t.drive || spec.drive; this.split = this.drive === 'RWD' ? 0 : this.drive === 'FWD' ? 1 : t.awdSplit;
    for (const w of this.wheels) {
      const f = w.i < 2, side = w.i % 2 ? -1 : 1, k = f ? 'F' : 'R';
      const rad = t['rimD' + k] * 0.0127 + t['tireW' + k] * 0.001 * t['aspect' + k] / 100;
      w.r = rad; w.I = 0.55 + 1.5 * (t['rimD' + k] / 18) ** 2 * (t['tireW' + k] / 245) * 0.75;
      const track = spec.track + t['offset' + k] * 0.002;
      w.x = w.x0 = side * track / 2; w.z = w.z0 = f ? this.a : -this.b;
      const fz = m * G * (f ? this.b : this.a) / L / 2;
      const ride = 0.30 + t['ride' + k] / 1000;                   // tuning value is mm above/below stock clearance
      w.hy = (spec.body?.wr || 0.317) + 0.30 - this.cgh;                             // hardpoint height in body frame
      w.sus.configure({ k: t['spring' + k] * 1000, bump: t['bump' + k] * 1000, rebound: t['rebound' + k] * 1000, static: fz, ride });
      w.camber = t['camber' + k] * DEG; w.toe = t['toe' + k] * DEG; w.side = side;
      w.tire.configure({ compound: t['compound' + k], width: t['tireW' + k], pressure: t['press' + k], grip: t['grip' + k], fz0: 3600 });
    }
    this.arb = [t.arbF * 1000, t.arbR * 1000];
    this.rc = 0.09; this.cd = spec.cd * 0.5 * 1.2 * W * H * 0.82; this.cl = (spec.downforce || 0) + (t.aero || 0);
    this.half = [W / 2, H / 2, Len / 2];
    this.zc = (spec.frontOverhang + this.a - (L - this.a) - (Len - L - spec.frontOverhang)) / 2; // body box centre relative to CG
  }
  setPose(x, y, z, yaw, speed = 0) {
    this.q = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)]; this.axes();
    this.p = [x, y + this.cgh + 0.03, z]; this.v = [this.Z[0] * speed, 0, this.Z[2] * speed]; this.o = [0, 0, 0];
    for (const w of this.wheels) { w.w = speed / w.r; w.tire.ux = w.tire.uy = 0; }
    this.speed = Math.abs(speed); this.still = 0; this.steer = 0; this.gearbox.gear = this.gearbox.next = 1; this.gearbox.engage = 1; this.gearbox.timer = 0; this.engine.w = 95; this.beta = 0; this.beta0 = 0; this.betaRate = 0;
  }
  mend() { for (const w of this.wheels) { w.off = false; w.hurt = 0; w.bend = 0; w.x = w.x0; w.z = w.z0; } this.align = 0; this.engine.health = 1; this.soft?.reset(); }
  freshTires() { for (const w of this.wheels) { w.tire.temp = Math.max(this.assist.ambient, w.tire.c.tOpt > 86 ? w.tire.c.tOpt * 0.85 : 45); w.tire.wear = 0; } }
  axes() {
    const [x, y, z, w] = this.q;
    this.X[0] = 1 - 2 * (y * y + z * z); this.X[1] = 2 * (x * y + z * w); this.X[2] = 2 * (x * z - y * w);
    this.Y[0] = 2 * (x * y - z * w); this.Y[1] = 1 - 2 * (x * x + z * z); this.Y[2] = 2 * (y * z + x * w);
    this.Z[0] = 2 * (x * z + y * w); this.Z[1] = 2 * (y * z - x * w); this.Z[2] = 1 - 2 * (x * x + y * y);
  }
  toWorld(b, o) { const { X, Y, Z } = this; o[0] = X[0] * b[0] + Y[0] * b[1] + Z[0] * b[2]; o[1] = X[1] * b[0] + Y[1] * b[1] + Z[1] * b[2]; o[2] = X[2] * b[0] + Y[2] * b[1] + Z[2] * b[2]; return o; }
  addForce(f, r) { const F = this.F, T = this.T; F[0] += f[0]; F[1] += f[1]; F[2] += f[2]; T[0] += r[1] * f[2] - r[2] * f[1]; T[1] += r[2] * f[0] - r[0] * f[2]; T[2] += r[0] * f[1] - r[1] * f[0]; }
  pointVel(r, o) { // r in world axes from CG
    const w = this.toWorld(this.o, _w); cross(w, r, o); o[0] += this.v[0]; o[1] += this.v[1]; o[2] += this.v[2]; return o;
  }
  impulse(j, r) { // world impulse at offset r
    const { X, Y, Z, I, m } = this; this.v[0] += j[0] / m; this.v[1] += j[1] / m; this.v[2] += j[2] / m;
    cross(r, j, _t); this.o[0] += dot(_t, X) / I[0]; this.o[1] += dot(_t, Y) / I[1]; this.o[2] += dot(_t, Z) / I[2];
  }
  effMass(r, n) { cross(r, n, _t); const a = dot(_t, this.X), b = dot(_t, this.Y), c = dot(_t, this.Z); return 1 / (1 / this.m + a * a / this.I[0] + b * b / this.I[1] + c * c / this.I[2]); }

  updateSteering(dt) {
    const t = this.t, vz = dot(this.v, this.Z), vx = dot(this.v, this.X) + this.o[1] * this.a, inp = this.in;
    const max = t.steerAngle * DEG, sp = Math.max(0, vz);
    const dir = sp > 2.5 ? Math.atan2(vx, vz) * smooth(2.5, 7, sp) : 0;     // direction the front axle is really travelling
    const follow = clamp(t.counterAssist + (t.caster - 3) * 0.035, 0, 1);    // caster trail self-steers the front wheels into a slide
    const free = lerp(max, clamp(Math.atan(this.L * 11 / (sp * sp + 1)) + 0.19, 0.16, max), smooth(4, 16, sp) * clamp(1.15 - t.steerRatio * 0.02 + (follow - 0.5) * 0.3, 0.5, 1));
    // the self-steer also reacts to how fast the slide is growing, as a loose steering wheel does
    const rate = clamp((this.beta - (this.beta0 ?? this.beta)) / dt, -4, 4); this.beta0 = this.beta;
    this.betaRate = (this.betaRate || 0) + (rate - (this.betaRate || 0)) * Math.min(1, dt * 18);
    const catchUp = sp > 4 ? this.betaRate * 0.26 * follow : 0;
    const target = clamp(inp.steer * free * t.steerSens + follow * clamp(dir + catchUp, -max, max), -max, max) + this.align;
    this.steer = approach(this.steer, clamp(target, -max, max), dt * t.steerSpeed * (15 / t.steerRatio));
    const d = this.steer, tr = this.spec.track, W = this.wheels;
    if (Math.abs(d) > 1e-4) {
      const R = this.L / Math.tan(d), il = Math.atan(this.L / (R - tr / 2)), ir = Math.atan(this.L / (R + tr / 2));
      const fix = (a) => Math.abs(R) < tr ? d : a;
      W[0].steer = lerp(d, fix(il), t.ackermann); W[1].steer = lerp(d, fix(ir), t.ackermann);
    } else W[0].steer = W[1].steer = d;
    W[0].steer -= W[0].toe; W[1].steer += W[1].toe; W[2].steer = -W[2].toe; W[3].steer = W[3].toe;   // positive toe = toe-in
    for (const w of W) if (w.bend) w.steer += w.bend;
  }
  autoReverse() { // automatic box: brake pedal becomes reverse once stopped
    const gb = this.gearbox, inp = this.in, vz = dot(this.v, this.Z);
    let th = inp.throttle, br = inp.brake;
    if (gb.mode === 'auto') {
      this.still = Math.abs(vz) < 0.8 && br > 0.2 ? (this.still || 0) + 1 : 0;
      if (gb.gear >= 0 && br > 0.2 && th < 0.1 && this.still > 100 && gb.timer <= 0) gb.to(-1);
      else if (gb.gear < 0 && th > 0.1 && vz > -1.5 && gb.timer <= 0) gb.to(1);
      if (gb.gear < 0 || gb.next < 0) [th, br] = [br, th];
      if (th < 0.02 && br < 0.02 && Math.abs(vz) < 0.6) br = 0.35; // hill hold
    }
    return [th, br];
  }
  step(dt) {
    const { X, Y, Z, F, T, p, v, wheels: W, t, engine: E, gearbox: GB } = this;
    this.axes(); F.fill(0); T.fill(0); F[1] = -this.m * G;
    this.updateSteering(dt);
    let [thr, brk] = this.autoReverse();
    const vz = dot(v, Z), vx = dot(v, X); this.speed = Math.hypot(v[0], v[1], v[2]);
    this.beta = Math.hypot(vz, vx) > 2.2 ? Math.atan2(vx, Math.abs(vz) < 0.01 ? 0.01 : vz) : 0;
    // --- suspension
    let grounded = 0;
    for (const w of W) {
      const hx = p[0] + X[0] * w.x + Y[0] * w.hy + Z[0] * w.z, hy = p[1] + X[1] * w.x + Y[1] * w.hy + Z[1] * w.z, hz = p[2] + X[2] * w.x + Y[2] * w.hy + Z[2] * w.z;
      const L = w.sus.len + w.r, gx = hx - Y[0] * L, gz = hz - Y[2] * L;
      this.world.ground(gx, gz, hy, w.g);
      const len = (hy - w.g.h) / Math.max(0.25, Y[1]) - w.r;
      w.cp[0] = gx - p[0]; w.cp[1] = w.g.h - p[1]; w.cp[2] = gz - p[2];
      this.pointVel(w.cp, _pv);
      w.vn = _pv[0] * w.g.nx + _pv[1] * w.g.ny + _pv[2] * w.g.nz; w.vel3 ||= [0, 0, 0]; w.vel3[0] = _pv[0]; w.vel3[1] = _pv[1]; w.vel3[2] = _pv[2];
      w.newLen = w.off ? 9 : len; // a wheel that has been torn off carries nothing
    }
    for (let ax = 0; ax < 2; ax++) {
      const a = W[ax * 2], b = W[ax * 2 + 1], ca = Math.max(0, a.sus.L0 - a.newLen), cb = Math.max(0, b.sus.L0 - b.newLen), arb = this.arb[ax] * (ca - cb);
      a.fz = a.sus.solve(a.newLen, -a.vn, arb); b.fz = b.sus.solve(b.newLen, -b.vn, -arb);
    }
    // --- tyres
    let slipMax = 0;
    for (const w of W) {
      const g = w.g, n = [g.nx, g.ny, g.nz], cs = Math.cos(w.steer), sn = Math.sin(w.steer);
      let f = [Z[0] * cs + X[0] * sn, Z[1] * cs + X[1] * sn, Z[2] * cs + X[2] * sn];
      const fn = dot(f, n); f[0] -= n[0] * fn; f[1] -= n[1] * fn; f[2] -= n[2] * fn;
      const il = 1 / Math.hypot(f[0], f[1], f[2]); f[0] *= il; f[1] *= il; f[2] *= il;
      const l = cross(n, f, [0, 0, 0]);
      const Vx = dot(w.vel3, f), Vy = dot(w.vel3, l);
      const s = SURFACES[g.surf], roll = Math.asin(clamp(X[1], -1, 1));
      const caster = w.i < 2 ? -t.caster * DEG * Math.sin(w.steer) * 0.9 : 0;
      // inclination of the wheel top toward +X (left), static negative camber leans tops inward
      const incl = w.camber * w.side + caster - roll * 0.35;
      w.incl = incl;
      const mu = w.tire.gripFactor(s, g.wet, g.grip, Math.abs(Vx), g.puddle) * (1 - (w.hurt || 0) * 0.55);
      w.Vx = Vx; w.Vy = Vy; w.fdir = f;
      w.tire.update(dt, Vx, Vy, w.w * w.r, w.fz, mu, incl);
      if (w.fz > 0) {
        grounded++;
        const { fx, fy } = w.tire, r = w.cp, rr = w.fz * (0.012 + s.loose * 0.045 + (w.hurt || 0) * 0.09) * clamp(Vx, -1, 1);
        this.addForce([n[0] * w.fz + f[0] * (fx - rr), n[1] * w.fz + f[1] * (fx - rr), n[2] * w.fz + f[2] * (fx - rr)], r);
        this.addForce([l[0] * fy, l[1] * fy, l[2] * fy], [r[0] + Y[0] * this.rc, r[1] + Y[1] * this.rc, r[2] + Y[2] * this.rc]);
      }
      w.power = w.tire.thermal(dt, this.speed, this.assist.ambient, g.wet, this.assist.wearRate);
      w.w -= w.tire.fx * w.r * dt / w.I;
    }
    this.grounded = grounded; this.airTime = grounded ? 0 : this.airTime + dt;
    // --- driveline
    const driven = this.split === 0 ? [W[2], W[3]] : this.split === 1 ? [W[0], W[1]] : W;
    for (const w of driven) slipMax = Math.max(slipMax, w.Vx > 1 || w.w * w.r > 3 ? (Math.abs(w.w * w.r) - Math.abs(w.Vx)) / Math.max(Math.abs(w.Vx), 4) : 0);
    const tc = t.tcs && t.tcs !== 'auto' ? +t.tcs : this.assist.tc;
    if (tc > 0) { const lim = tc === 2 ? 0.12 : 0.75; this.tcCut = approach(this.tcCut, slipMax > lim ? clamp(1 - (slipMax - lim) * 2.5, 0.12, 1) : 1, dt * 9); } else this.tcCut = 1;
    // stability control (part of full traction control): brake the outside front wheel and trim power once the tail steps out
    const esc = tc === 2 && this.speed > 6 && this.in.hand < 0.2 && vz > 0 ? clamp((Math.abs(this.beta) - 0.07 + Math.max(0, Math.sign(this.beta) * this.betaRate) * 0.12) * 7, 0, 1) : 0;
    this.esc = esc; if (esc > 0) this.tcCut = Math.min(this.tcCut, 1 - esc * 0.9);
    const drift = Math.abs(this.beta) > 0.2 && this.speed > 5;
    GB.update(dt, { rpm: E.rpm, limit: E.limit, speed: this.speed * Math.cos(this.beta), wheelR: W[2].r, throttle: thr, brake: brk, drift });
    let pedal = thr * this.tcCut; if (GB.timer > 0) pedal *= GB.next < GB.gear ? 0.75 : 0.1;
    E.w = Math.max(25, E.w + E.update(dt, pedal) * dt / E.inertia);
    const ratio = GB.ratio();
    let axT = 0;
    if (ratio && GB.timer <= 0) {
      const wf = (W[0].w + W[1].w) / 2, wr = (W[2].w + W[3].w) / 2, gw = (this.split === 0 ? wr : this.split === 1 ? wf : wf * this.split + wr * (1 - this.split)) * ratio;
      let press = 1 - Math.max(this.in.clutch, GB.mode === 'auto' || this.t.autoClutch ? smooth(0.2, 0.6, this.in.hand) : 0);
      if (this.t.autoClutch !== false && Math.abs(gw) * RPM < 1700) press *= clamp((E.rpm - 1000) / 1700, 0, 1) + clamp((Math.abs(gw) * RPM - 800) / 900, 0, 1) * 0.7;
      const cap = GB.cap * Math.min(1, press) * GB.engage;
      const Iw = driven.reduce((s, w) => s + w.I, 0) / (ratio * ratio);
      const j = clamp((E.w - gw) / (1 / E.inertia + 1 / Iw), -cap * dt, cap * dt);
      E.w -= j / E.inertia; axT = j / dt * ratio * 0.92; this.clutchT = j / dt;
    }
    const tf = axT * this.split, tr = axT - tf;
    if (this.split < 1) this.diffR.apply(W[2], W[3], tr, dt);
    if (this.split > 0) this.diffF.apply(W[0], W[1], tf, dt);
    if (this.split > 0 && this.split < 1) { // centre viscous coupling
      const dw = (W[0].w + W[1].w - W[2].w - W[3].w) / 2, j = clamp(dw * 90, -650, 650) * dt / 2;
      W[0].w -= j / W[0].I; W[1].w -= j / W[1].I; W[2].w += j / W[2].I; W[3].w += j / W[3].I;
    }
    // --- brakes (friction impulses never reverse the wheel)
    for (const w of W) {
      const front = w.i < 2;
      let bt = brk * t.brakeForce * (front ? t.brakeBias : 1 - t.brakeBias) * 0.5;
      if (this.assist.abs && brk > 0.05 && Math.abs(w.Vx) > 2.5) { const k = w.tire.kappa * Math.sign(w.Vx); w.abs = approach(w.abs, k < -0.13 ? 0.05 : 1, dt * 28); bt *= w.abs; }
      if (!front) bt += this.in.hand * t.handbrake;
      if (esc > 0 && front && w.side === Math.sign(this.beta)) bt += esc * t.brakeForce * 0.3;
      const j = bt * dt / w.I; w.w = Math.abs(w.w) <= j ? 0 : w.w - Math.sign(w.w) * j;
      w.w = clamp(w.w, -320, 320); w.rot += w.w * dt;
    }
    // --- aero
    const q = this.speed; F[0] -= v[0] * q * this.cd; F[1] -= v[1] * q * this.cd; F[2] -= v[2] * q * this.cd;
    const df = vz * vz * this.cl; F[0] -= Y[0] * df; F[1] -= Y[1] * df; F[2] -= Y[2] * df;
    // --- body against ground (bottoming out, rollovers)
    for (let i = 0; i < 8; i++) {
      const lx = (i & 1 ? 1 : -1) * this.half[0] * 0.92, top = i & 4, ly = (top ? this.spec.height : 0.12 + (this.spec.body?.lift || 0)) - this.cgh, lz = this.zc + (i & 2 ? 1 : -1) * this.half[2] * (top ? 0.35 : 0.96);
      const r = this.toWorld([lx * (top ? 0.75 : 1), ly, lz], _r), wy = p[1] + r[1];
      const g = this.world.ground(p[0] + r[0], p[2] + r[2], wy + 0.6, _g), d = g.h - wy;
      if (d > 0) {
        this.pointVel(r, _pv); const vn = _pv[1], N = Math.max(0, d * 90000 - vn * 5000), hv = Math.hypot(_pv[0], _pv[2]) + 0.1;
        this.addForce([-_pv[0] / hv * N * 0.35, N, -_pv[2] / hv * N * 0.35], [r[0], r[1], r[2]]);
        const S = this.soft; if (top && S?.on && vn < -0.6) { const x = lx * 0.75 - S.off[0], y2 = ly - S.off[1], z2 = lz - S.off[2], c = S.depth(x, y2, z2); if (N * S.sens > 26000 && c < 0.32) { const a = Math.min(0.02, -vn * dt * 0.8); S.push(x, y2, z2, X[1] * a, Y[1] * a, Z[1] * a, 0.75, 2); } }
        if (N > 9000 && q > 6) this.impacts.push({ x: p[0] + r[0], y: g.h, z: p[2] + r[2], j: N * 0.03, scrape: true, local: [lx, ly, lz] });
      }
    }
    // --- integrate
    const im = 1 / this.m, I = this.I, o = this.o;
    const ax = F[0] * im, ay = F[1] * im, az = F[2] * im; v[0] += ax * dt; v[1] += ay * dt; v[2] += az * dt;
    this.acc[0] = dot([ax, 0, az], X); this.acc[2] = dot([ax, 0, az], Z); this.acc[1] = ay;
    const tx = dot(T, X), ty = dot(T, Y), tz = dot(T, Z);
    o[0] += dt * (tx - (I[2] - I[1]) * o[1] * o[2]) / I[0]; o[1] += dt * (ty - (I[0] - I[2]) * o[2] * o[0]) / I[1]; o[2] += dt * (tz - (I[1] - I[0]) * o[0] * o[1]) / I[2];
    if (this.assist.stability && grounded > 2) o[1] -= o[1] * dt * this.assist.stability * smooth(0.75, 1.25, Math.abs(this.beta)) * (Math.sign(o[1]) === -Math.sign(this.beta) ? 5 : 0);
    p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt;
    const Q = this.q, w3 = this.toWorld(o, _w), h = dt / 2, [qx, qy, qz, qw] = Q;
    Q[0] += h * (w3[0] * qw + w3[1] * qz - w3[2] * qy); Q[1] += h * (w3[1] * qw + w3[2] * qx - w3[0] * qz); Q[2] += h * (w3[2] * qw + w3[0] * qy - w3[1] * qx); Q[3] += h * (-w3[0] * qx - w3[1] * qy - w3[2] * qz);
    const n = 1 / Math.hypot(...Q); Q[0] *= n; Q[1] *= n; Q[2] *= n; Q[3] *= n;
    this.odometer += this.speed * dt;
    this.world.collide?.(this);
  }
}
const _w = [0, 0, 0], _t = [0, 0, 0], _pv = [0, 0, 0], _r = [0, 0, 0], _g = { h: 0, nx: 0, ny: 1, nz: 0, grip: 1, rough: 0, wet: 0, surf: 0, puddle: 0 };
