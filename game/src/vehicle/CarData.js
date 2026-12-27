import { clone } from '../core/util.js';
import { COMPOUNDS } from './TireModel.js';
import { DIFFS } from './Differential.js';
import { ECU } from './Engine.js';
// Fictional cars. Dimensions in metres and kilograms. `body` drives the procedural bodywork in CarBuilder.
export const CARS = {
  kaze: { name: 'Kaze S-Two', cat: 'Japanese drift car', year: 1996, mass: 1240, wheelbase: 2.525, track: 1.49, width: 1.70, height: 1.275, length: 4.50, frontOverhang: 0.93, weightFront: 0.53, cgHeight: 0.47, drive: 'RWD', cd: 0.33, cyl: 4,
    tune: { hp: 330, torque: 400, displacement: 2.0, boost: 1.0, rpmLimit: 7600 }, color: '#c9d2da',
    body: { hoodY: 0.80, noseY: 0.62, beltY: 0.86, deckY: 0.93, tailY: 0.88, cowl: 0.42, roofF: -0.22, roofR: -0.98, deck: -1.62, lights: 'slim', tail: 'wide', rake: 0.10, curve: 0.16 } },
  tetsu: { name: 'Tetsu 86R', cat: 'Japanese drift car', year: 1986, mass: 970, wheelbase: 2.40, track: 1.37, width: 1.63, height: 1.33, length: 4.20, frontOverhang: 0.84, weightFront: 0.53, cgHeight: 0.48, drive: 'RWD', cd: 0.36, cyl: 4,
    tune: { hp: 190, torque: 200, displacement: 1.6, boost: 0, rpmLimit: 8400, tireWF: 195, tireWR: 205, rimDF: 15, rimDR: 15, aspectF: 50, aspectR: 50, steerAngle: 46, finalDrive: 4.8, springF: 38, springR: 32, brakeForce: 4200, clutchTorque: 380 }, color: '#f2f2ee',
    body: { hoodY: 0.82, noseY: 0.68, beltY: 0.87, deckY: 0.95, tailY: 0.90, cowl: 0.52, roofF: -0.02, roofR: -0.95, deck: -1.72, lights: 'box', tail: 'box', rake: 0.03, curve: 0.07, boxy: 1 } },
  hayate: { name: 'Hayate GT-4', cat: 'Japanese drift car', year: 1999, mass: 1500, wheelbase: 2.665, track: 1.52, width: 1.785, height: 1.36, length: 4.60, frontOverhang: 0.95, weightFront: 0.55, cgHeight: 0.50, drive: 'AWD', cd: 0.34, cyl: 6,
    tune: { hp: 480, torque: 560, displacement: 2.6, boost: 1.3, rpmLimit: 8000, awdSplit: 0.28, rimDF: 18, rimDR: 18, tireWF: 255, tireWR: 255, brakeForce: 6200 }, color: '#2b4a8c',
    body: { hoodY: 0.86, noseY: 0.70, beltY: 0.92, deckY: 1.0, tailY: 0.96, cowl: 0.45, roofF: -0.18, roofR: -1.02, deck: -1.66, lights: 'angular', tail: 'quad', rake: 0.05, curve: 0.11, boxy: 0.6 } },
  falke: { name: 'Falke C30', cat: 'European sports car', year: 2004, mass: 1450, wheelbase: 2.73, track: 1.51, width: 1.78, height: 1.37, length: 4.49, frontOverhang: 0.79, weightFront: 0.51, cgHeight: 0.49, drive: 'RWD', cd: 0.32, cyl: 6,
    tune: { hp: 370, torque: 400, displacement: 3.2, boost: 0, rpmLimit: 8000, tireWF: 235, tireWR: 265, steerAngle: 50 }, color: '#8a1f24',
    body: { hoodY: 0.88, noseY: 0.70, beltY: 0.94, deckY: 1.02, tailY: 0.97, cowl: 0.55, roofF: -0.10, roofR: -1.05, deck: -1.70, lights: 'twin', tail: 'ell', rake: 0.06, curve: 0.13, boxy: 0.4 } },
  bison: { name: 'Bison 427', cat: 'American muscle', year: 1970, mass: 1640, wheelbase: 2.79, track: 1.55, width: 1.91, height: 1.32, length: 4.86, frontOverhang: 0.96, weightFront: 0.56, cgHeight: 0.53, drive: 'RWD', cd: 0.42, cyl: 8,
    tune: { hp: 460, torque: 640, displacement: 7.0, boost: 0, rpmLimit: 6400, tireWF: 235, tireWR: 285, aspectF: 50, aspectR: 45, springF: 48, springR: 40, clutchTorque: 1100, finalDrive: 3.6, steerAngle: 48 }, color: '#d8691c',
    body: { hoodY: 0.92, noseY: 0.80, beltY: 0.95, deckY: 1.0, tailY: 0.92, cowl: 0.32, roofF: -0.30, roofR: -1.0, deck: -1.95, lights: 'round', tail: 'bar', rake: -0.05, curve: 0.08, boxy: 0.8 } },
  volt: { name: 'Vanta R', cat: 'Modern performance', year: 2023, mass: 1530, wheelbase: 2.55, track: 1.60, width: 1.90, height: 1.28, length: 4.38, frontOverhang: 0.88, weightFront: 0.52, cgHeight: 0.46, drive: 'RWD', cd: 0.33, cyl: 6,
    tune: { hp: 520, torque: 620, displacement: 3.0, boost: 1.2, rpmLimit: 7400, rimDF: 19, rimDR: 19, tireWF: 255, tireWR: 285, aspectF: 35, aspectR: 35, brakeForce: 6600, clutchTorque: 1000 }, color: '#3a3f44',
    body: { hoodY: 0.86, noseY: 0.66, beltY: 0.92, deckY: 1.0, tailY: 0.98, cowl: 0.45, roofF: -0.20, roofR: -0.90, deck: -1.62, lights: 'led', tail: 'led', rake: 0.12, curve: 0.20 } },
  corsa: { name: 'Lirica 2000', cat: 'Classic sports car', year: 1967, mass: 1020, wheelbase: 2.35, track: 1.33, width: 1.63, height: 1.28, length: 4.08, frontOverhang: 0.78, weightFront: 0.51, cgHeight: 0.45, drive: 'RWD', cd: 0.37, cyl: 4,
    tune: { hp: 175, torque: 205, displacement: 2.0, boost: 0, rpmLimit: 7200, tireWF: 195, tireWR: 205, rimDF: 15, rimDR: 15, aspectF: 60, aspectR: 60, springF: 32, springR: 27, steerAngle: 44, brakeForce: 4000, clutchTorque: 380, finalDrive: 4.5 }, color: '#a3161c',
    body: { hoodY: 0.80, noseY: 0.62, beltY: 0.83, deckY: 0.86, tailY: 0.74, cowl: 0.30, roofF: -0.20, roofR: -0.80, deck: -1.55, lights: 'round', tail: 'round', rake: 0.04, curve: 0.24, soft: 1 } },
  apex: { name: 'Apex TR', cat: 'Track-focused', year: 2021, mass: 1120, wheelbase: 2.50, track: 1.64, width: 1.93, height: 1.18, length: 4.40, frontOverhang: 0.92, weightFront: 0.46, cgHeight: 0.40, drive: 'RWD', cd: 0.40, downforce: 0.9, cyl: 8,
    tune: { hp: 620, torque: 580, displacement: 4.0, boost: 0.6, rpmLimit: 8600, rimDF: 18, rimDR: 19, tireWF: 265, tireWR: 305, aspectF: 35, aspectR: 30, springF: 85, springR: 78, brakeForce: 7200, clutchTorque: 1100, compoundF: 'semi', compoundR: 'semi', steerAngle: 52 }, color: '#e0e000',
    body: { hoodY: 0.76, noseY: 0.55, beltY: 0.84, deckY: 0.94, tailY: 0.92, cowl: 0.55, roofF: -0.08, roofR: -0.75, deck: -1.55, lights: 'led', tail: 'led', rake: 0.20, curve: 0.22 } },
  swift: { name: 'Pico RS', cat: 'Front-wheel-drive hatch', year: 2001, mass: 1080, wheelbase: 2.51, track: 1.47, width: 1.69, height: 1.40, length: 3.98, frontOverhang: 0.82, weightFront: 0.62, cgHeight: 0.50, drive: 'FWD', cd: 0.34, cyl: 4,
    tune: { hp: 215, torque: 235, displacement: 2.0, boost: 0.3, rpmLimit: 8200, tireWF: 215, tireWR: 195, rimDF: 16, rimDR: 16, aspectF: 45, aspectR: 45, steerAngle: 42, handbrake: 3400, brakeForce: 4600, brakeBias: 0.58, clutchTorque: 460 }, color: '#e8b417',
    body: { hoodY: 0.88, noseY: 0.70, beltY: 0.92, deckY: 1.02, tailY: 0.98, cowl: 0.68, roofF: 0.08, roofR: -1.05, deck: -1.55, lights: 'angular', tail: 'box', rake: 0.05, curve: 0.13, hatch: 1 } },
};
const opt = o => Object.entries(o).map(([k, v]) => [k, v.name || v]);
const n = (k, label, min, max, step, unit = '', tip = '') => ({ k, label, min, max, step, unit, tip });
const s = (k, label, options, tip = '') => ({ k, label, options, tip });
const b = (k, label, tip = '') => ({ k, label, bool: 1, tip });
const comp = opt(COMPOUNDS), stage = [[0, 'Stock'], [1, 'Stage 1'], [2, 'Stage 2'], [3, 'Stage 3']];
export const TUNE = {
  Engine: [n('hp', 'Peak power', 80, 1200, 5, 'hp', 'Full-boost crank power'), n('torque', 'Peak torque', 100, 1300, 5, 'Nm'), n('rpmLimit', 'Rev limit', 5000, 10500, 100, 'rpm'), n('boost', 'Turbo boost', 0, 2.5, 0.05, 'bar', '0 removes the turbo'), n('turboResponse', 'Turbo response', 0.3, 3, 0.05, '×', 'Higher spools sooner'),
    n('displacement', 'Displacement', 1, 8, 0.1, 'L', 'Low-end fill, inertia and engine braking'), n('throttleResponse', 'Throttle response', 0.3, 2, 0.05, '×'), n('engineBrake', 'Engine braking', 0.2, 2.5, 0.05, '×'), s('intake', 'Intake', stage), s('exhaust', 'Exhaust', stage), s('ecu', 'ECU map', opt(ECU))],
  Suspension: [n('rideF', 'Front ride height', -90, 80, 5, 'mm'), n('rideR', 'Rear ride height', -90, 80, 5, 'mm'), n('springF', 'Front springs', 15, 160, 1, 'N/mm'), n('springR', 'Rear springs', 15, 160, 1, 'N/mm'), n('bumpF', 'Front compression', 1, 12, 0.1, 'kNs/m'), n('bumpR', 'Rear compression', 1, 12, 0.1, 'kNs/m'), n('reboundF', 'Front rebound', 1, 16, 0.1, 'kNs/m'), n('reboundR', 'Rear rebound', 1, 16, 0.1, 'kNs/m'),
    n('camberF', 'Front camber', -10, 2, 0.1, '°'), n('camberR', 'Rear camber', -8, 2, 0.1, '°'), n('toeF', 'Front toe', -2, 2, 0.05, '°', 'Positive is toe-in'), n('toeR', 'Rear toe', -2, 2, 0.05, '°'), n('caster', 'Caster', 0, 12, 0.1, '°', 'More caster self-steers into a slide'), n('arbF', 'Front anti-roll bar', 0, 80, 1, 'N/mm'), n('arbR', 'Rear anti-roll bar', 0, 80, 1, 'N/mm')],
  Steering: [n('steerAngle', 'Maximum angle', 28, 72, 1, '°'), n('steerRatio', 'Steering ratio', 8, 22, 0.5, ':1', 'Lower is quicker'), n('steerSens', 'Sensitivity', 0.4, 1.8, 0.05, '×'), n('steerSpeed', 'Steering speed', 1, 12, 0.1, 'rad/s'), n('counterAssist', 'Countersteer assist', 0, 1, 0.05, '', '0 is fully manual'), n('ackermann', 'Ackermann', -0.5, 1, 0.05, '', '0 parallel, 1 true Ackermann')],
  Differential: [s('drive', 'Drivetrain', [['RWD', 'Rear-wheel drive'], ['FWD', 'Front-wheel drive'], ['AWD', 'All-wheel drive']]), s('diffType', 'Type', opt(DIFFS)), n('diffAccel', 'Acceleration lock', 0, 1, 0.05, ''), n('diffDecel', 'Deceleration lock', 0, 1, 0.05, ''), n('diffPreload', 'Preload', 0, 400, 10, 'Nm'), n('awdSplit', 'AWD front torque', 0.1, 0.7, 0.01, '', 'Share sent to the front axle')],
  Tyres: [s('compoundF', 'Front compound', comp), s('compoundR', 'Rear compound', comp), n('tireWF', 'Front width', 165, 335, 5, 'mm'), n('tireWR', 'Rear width', 165, 355, 5, 'mm'), n('pressF', 'Front pressure', 1, 4, 0.05, 'bar'), n('pressR', 'Rear pressure', 1, 4, 0.05, 'bar'), n('gripF', 'Front grip', 0.5, 1.5, 0.01, '×'), n('gripR', 'Rear grip', 0.5, 1.5, 0.01, '×')],
  Transmission: [s('gearbox', 'Type', [['auto', 'Automatic'], ['manual', 'Manual H-pattern'], ['sequential', 'Sequential']]), b('autoClutch', 'Automatic clutch', 'Prevents stalling and dips the clutch with the handbrake'), n('gearCount', 'Number of gears', 3, 7, 1), ...[1, 2, 3, 4, 5, 6, 7].map(i => ({ ...n('g' + i, 'Gear ' + i, 0.4, 4.5, 0.01, ''), gear: i - 1 })), n('finalDrive', 'Final drive', 2, 7, 0.05, ''), n('clutchBite', 'Clutch engagement', 0.2, 3, 0.05, '×'), n('clutchTorque', 'Clutch capacity', 200, 2000, 20, 'Nm'), n('shiftTime', 'Shift time', 0.03, 0.6, 0.01, 's')],
  Brakes: [n('brakeForce', 'Brake torque', 1500, 10000, 100, 'Nm'), n('brakeBias', 'Front bias', 0.3, 0.85, 0.01, ''), n('handbrake', 'Handbrake torque', 500, 6000, 100, 'Nm'), n('aero', 'Extra downforce', 0, 3, 0.05, ''), n('ballast', 'Ballast', 0, 400, 10, 'kg')],
};
export const BASE_TUNE = {
  hp: 300, torque: 350, rpmLimit: 7500, boost: 0, turboResponse: 1, displacement: 2, throttleResponse: 1, engineBrake: 1, intake: 0, exhaust: 0, ecu: 'street',
  rideF: -15, rideR: -15, springF: 55, springR: 46, bumpF: 3.2, bumpR: 2.8, reboundF: 5.2, reboundR: 4.6, camberF: -3, camberR: -1, toeF: -0.1, toeR: 0.1, caster: 6, arbF: 24, arbR: 12,
  steerAngle: 50, steerRatio: 13, steerSens: 1, steerSpeed: 5, counterAssist: 0.75, ackermann: 0.35,
  drive: '', diffType: 'lsd2', diffAccel: 0.75, diffDecel: 0.45, diffPreload: 90, awdSplit: 0.35,
  compoundF: 'street', compoundR: 'street', tireWF: 225, tireWR: 245, pressF: 2.1, pressR: 2.1, gripF: 1, gripR: 1, aspectF: 40, aspectR: 40, rimDF: 17, rimDR: 17, rimWF: 8.5, rimWR: 9.5, offsetF: 5, offsetR: 5,
  gearbox: 'auto', autoClutch: true, gearCount: 6, gears: [3.32, 1.98, 1.45, 1.15, 0.93, 0.77, 0.66], finalDrive: 3.9, clutchBite: 1, clutchTorque: 720, shiftTime: 0.2,
  brakeForce: 5200, brakeBias: 0.66, handbrake: 3000, aero: 0, ballast: 0,
};
// Setup presets change handling, and leave engine output alone.
export const PRESETS = {
  beginner: { name: 'Beginner', t: { steerAngle: 52, counterAssist: 0.95, steerSpeed: 6, compoundF: 'semi', compoundR: 'street', diffType: 'lsd2', diffAccel: 0.8, diffDecel: 0.5, camberF: -3, arbF: 22, arbR: 10, gearbox: 'auto', caster: 7, throttleResponse: 0.7, gripR: 0.95, gripF: 1.05 } },
  street: { name: 'Street', t: { steerAngle: 42, counterAssist: 0.7, steerSpeed: 4.5, compoundF: 'street', compoundR: 'street', diffType: 'lsd15', diffAccel: 0.45, diffDecel: 0.25, camberF: -1.2, camberR: -1, arbF: 20, arbR: 14, caster: 5, throttleResponse: 1, gripR: 1, gripF: 1, rideF: 0, rideR: 0 } },
  pro: { name: 'Professional', t: { steerAngle: 56, counterAssist: 0.6, steerSpeed: 6, compoundF: 'semi', compoundR: 'drift', diffType: 'lsd2', diffAccel: 0.9, diffDecel: 0.6, diffPreload: 150, camberF: -5, camberR: -0.8, arbF: 30, arbR: 12, caster: 7.5, rideF: -35, rideR: -25, springF: 70, springR: 52, bumpF: 4, reboundF: 6.5, throttleResponse: 1.2 } },
  comp: { name: 'Competition', t: { steerAngle: 62, counterAssist: 0.5, steerSpeed: 7.5, compoundF: 'semi', compoundR: 'semi', diffType: 'welded', diffPreload: 250, camberF: -6, camberR: -0.5, arbF: 38, arbR: 16, caster: 8, rideF: -45, rideR: -35, springF: 88, springR: 62, bumpF: 4.8, bumpR: 3.6, reboundF: 7.5, reboundR: 5.6, throttleResponse: 1.5, ackermann: 0.1 } },
  extreme: { name: 'Extreme Angle', t: { steerAngle: 70, counterAssist: 0.85, steerSpeed: 9, compoundF: 'semi', compoundR: 'drift', diffType: 'welded', diffPreload: 300, camberF: -7, camberR: -0.5, arbF: 40, arbR: 8, caster: 9, rideF: -45, rideR: -30, springF: 85, springR: 48, ackermann: -0.1, throttleResponse: 1.4, gripF: 1.1 } },
};
export const defaultTune = id => ({ ...clone(BASE_TUNE), ...clone(CARS[id].tune), drive: CARS[id].drive });
export function getTune(t, f) { return f.gear != null ? t.gears[f.gear] : t[f.k]; }
export function setTune(t, f, v) { if (f.gear != null) t.gears[f.gear] = v; else t[f.k] = v; }
// Repair anything missing or out of range in an imported or older setup.
export function sanitizeTune(id, t) {
  const o = { ...defaultTune(id), ...(t && typeof t === 'object' ? t : {}) };
  if (!Array.isArray(o.gears) || o.gears.length < 7) o.gears = [...(Array.isArray(o.gears) ? o.gears : []), ...BASE_TUNE.gears.slice(o.gears?.length || 0)];
  for (const f of Object.values(TUNE).flat()) {
    let v = getTune(o, f); const d = f.gear != null ? BASE_TUNE.gears[f.gear] : defaultTune(id)[f.k];
    if (f.options) { if (!f.options.some(([k]) => k === v)) v = d; }
    else if (!f.bool) { v = +v; v = Number.isFinite(v) ? Math.min(f.max, Math.max(f.min, v)) : d; }
    setTune(o, f, v);
  }
  return o;
}
