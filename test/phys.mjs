import { VehiclePhysics, STEP } from '../game/src/vehicle/VehiclePhysics.js';
import { CARS, defaultTune, PRESETS, sanitizeTune } from '../game/src/vehicle/CarData.js';
const flat = { ground(x, z, y, o) { o.h = 0; o.nx = 0; o.ny = 1; o.nz = 0; o.grip = 1; o.rough = 0; o.wet = flat.wet || 0; o.surf = 0; o.puddle = 0; return o; } };
export const mk = (id, extra = {}, asst = {}) => { const c = new VehiclePhysics(flat); c.configure(CARS[id], sanitizeTune(id, { ...defaultTune(id), ...extra })); Object.assign(c.assist, asst); c.setPose(0, 0, 0, 0); return c; };
const run = (c, t, f) => { for (let i = 0; i < t / STEP; i++) { f?.(c, i * STEP); c.step(STEP); } };
const D = 180 / Math.PI;
if (process.argv[2] !== 'lib') {
for (const id in CARS) {
  const c = mk(id); run(c, 2); const y = c.p[1], comp = c.wheels.map(w => (w.sus.travel * 1000).toFixed(0));
  let t60, t100, t; c.in.throttle = 1; for (t = 0; t < 20 && !t100; t += STEP) { c.step(STEP); if (!t60 && c.speed > 16.67) t60 = t; if (c.speed > 27.78) t100 = t; }
  run(c, 25 - t); const vmax = c.speed * 3.6, g = c.gearbox.gear; 
  const c2 = mk(id); c2.setPose(0, 0, 0, 0, 27.78); c2.gearbox.gear = c2.gearbox.next = 3; const z0 = c2.p[2]; c2.in.brake = 1; run(c2, 6); 
  const c3 = mk(id); c3.setPose(0,0,0,0,20); c3.gearbox.gear=c3.gearbox.next=3; c3.in.steer=1; let ay=0; run(c3,6,(c,t)=>{c.in.throttle=c.speed<20?.4:0; if(t>2) ay=Math.max(ay,Math.abs(c.acc[0]))});
  console.log(id.padEnd(7), 'cg', y.toFixed(3), comp.join(','), '0-60', t60?.toFixed(1), '0-100', t100?.toFixed(1), 'top', vmax.toFixed(0), 'g' + g, 'stop100', (c2.p[2] - z0).toFixed(0), 'latG', (ay/9.81).toFixed(2), 'beta', (c3.beta*D).toFixed(0), 'hp', c.engine.peakPower().toFixed(0));
}
// drift: enter at 60 km/h, steer + handbrake, then hold throttle with a simple human-like controller
for (const [id, pre] of [['kaze', null], ['kaze', 'beginner'], ['kaze', 'street'], ['kaze', 'pro'], ['kaze', 'comp'], ['kaze', 'extreme'], ['tetsu', null], ['bison', null], ['hayate', null], ['apex', null], ['volt','pro']]) {
  const c = mk(id, pre ? PRESETS[pre].t : {}); c.setPose(0, 0, 0, 0, 17); c.gearbox.gear = c.gearbox.next = 2;
  const log = []; let spun = 0;
  run(c, 14, (c, t) => {
    if (t < 0.6) { c.in.steer = 1; c.in.hand = t > .15 ? 1 : 0; c.in.throttle = 0; }
    else { c.in.hand = 0; const b = -c.beta * D; // nose-in angle for left drift
      const want = 35; // keyboard human: decides every 0.12 s, digital keys, ramped like the game's input layer
 if (t - (c.last||0) > .12) { c.last = t; const pred = b - c.betaRate * D * .15; c.ks = pred < want-8 ? 1 : pred > want+14 ? -1 : 0; c.kt = pred > want+25 ? 0 : 1; }
 const st = STEP*5; c.in.steer += Math.max(-st, Math.min(st, c.ks - c.in.steer)); const tt=STEP*4; c.in.throttle += Math.max(-tt*1.5, Math.min(tt, c.kt - c.in.throttle)); }
    if (Math.abs(c.beta) > 1.7) spun++;
    if (t % 1 < STEP) log.push(`${(-c.beta * D).toFixed(0)}/${(c.speed * 3.6).toFixed(0)}g${c.gearbox.gear}`);
  });
  console.log((id + ':' + pre).padEnd(15), spun * STEP > .1 ? 'SPUN ' + (spun * STEP).toFixed(1) : 'ok   ', log.join(' '), 'T', c.wheels[2].tire.temp.toFixed(0), 'wear', c.wheels[2].tire.wear.toFixed(3));
}
console.time('1s sim'); run(mk('kaze'), 10); console.timeEnd('1s sim');
}
