import { BASE, TOKYO, seaLevel } from '../city/Plan.js';
import { fbm, smooth, clamp, lerp } from '../core/util.js';
// Terrain shape, default surfaces and scenery recipe for each setting. `base` must stay pure: physics and meshes both sample it.
export const ENVS = {
  touge: { name: 'Mountain pass', surf: 'asphalt', ground: 'grass', shoulder: 'gravel', sh: 1.2, barrier: 1, mark: 2, relief: 1, lamps: 90, horizon: 'hills', road: 9,
    base: (x, z, e) => (fbm(x / 380, z / 380, 4) - 0.5) * 120 * e + (fbm(x / 60 + 9, z / 60, 3) - 0.5) * 9 * e,
    scenery: [['pine', 1.0, 7, 200], ['maple', 0.45, 6, 90], ['bush', 0.6, 3, 45], ['rock', 0.18, 5, 80], ['tuft', 1.8, 1.8, 26]] },
  industrial: { name: 'Industrial yard', surf: 'concrete', ground: 'concrete', shoulder: 'concrete', sh: 1.5, barrier: 0, mark: 1, relief: 0, lamps: 45, horizon: 'city', road: 14,
    base: () => 0, scenery: [['container', 0.35, 9, 140], ['containers', 0.28, 12, 200], ['warehouse', 0.10, 26, 260], ['tank', 0.06, 18, 200], ['crane', 0.02, 40, 260], ['tirestack', 0.18, 3, 25], ['pallets', 0.2, 4, 40]] },
  city: { name: 'City streets', surf: 'asphalt', ground: 'concrete', shoulder: 'concrete', sh: 2.6, barrier: 0, mark: 2, relief: 0, lamps: 32, horizon: 'city', road: 12,
    base: () => 0, scenery: [['tower', 0, 0, 0], ['streettree', 0.22, 3.2, 9], ['vending', 0.16, 3.4, 6], ['parkedcar', 0.05, 4, 9]] },
  circuit: { name: 'Drift circuit', surf: 'asphalt', ground: 'grass', shoulder: 'gravel', sh: 2.2, barrier: 0, mark: 3, relief: 0.25, lamps: 0, horizon: 'hills', road: 13,
    base: (x, z, e) => (fbm(x / 300, z / 300, 3) - 0.5) * 16 * e * smooth(60, 260, Math.hypot(x, z) % 1e6), scenery: [['maple', 0.25, 30, 220], ['pine', 0.22, 45, 260], ['tuft', 1.0, 3, 24], ['billboard', 0.03, 12, 40], ['tirestack', 0.06, 7, 22]] },
  test: { name: 'Open test track', surf: 'asphalt', ground: 'grass', shoulder: 'asphalt', sh: 2, barrier: 0, mark: 1, relief: 0, lamps: 0, horizon: 'hills', road: 16,
    base: () => 0, scenery: [['pine', 0.35, 60, 300], ['tuft', 0.9, 4, 26]] },
  garage: { name: 'Parking garage', surf: 'polished', ground: 'concrete', shoulder: 'concrete', sh: 0.4, barrier: 2, mark: 0, relief: 0, lamps: 0, horizon: 'city', road: 9,
    base: () => 0, scenery: [['tower', 0, 0, 0], ['streettree', 0.1, 14, 60]] },
  airfield: { name: 'Abandoned airfield', surf: 'oldasphalt', ground: 'grass', shoulder: 'dirt', sh: 1.5, barrier: 0, mark: 1, relief: 0, lamps: 0, horizon: 'hills', road: 22,
    base: () => 0, scenery: [['bush', 0.35, 6, 160], ['tuft', 1.6, 2, 40], ['maple', 0.12, 40, 300], ['hangar', 0.012, 45, 260], ['tirestack', 0.03, 5, 40], ['rock', 0.06, 8, 100]] },
  coast: { name: 'Coastal road', surf: 'asphalt', ground: 'grass', shoulder: 'dirt', sh: 1.4, barrier: 1, mark: 2, relief: 0.8, lamps: 80, horizon: 'sea', road: 10, sea: -7,
    base: (x, z, e) => { const c = (fbm(z / 260 + 5, 3.3, 2) - 0.5) * 90, d = x + 40 - c; // +x is inland
      return lerp(-14, 3 + smooth(0, 260, d) * 46 * e * (0.5 + fbm(x / 170, z / 170, 3)), smooth(-60, 6, d)); },
    scenery: [['palm', 0.22, 4, 60], ['maple', 0.25, 12, 160], ['bush', 0.7, 3, 60], ['rock', 0.25, 5, 90], ['tuft', 1.6, 2, 26], ['house', 0.04, 18, 160]] },
};
ENVS.metro = { name: BASE.name, hidden: true, surf: 'asphalt', ground: 'grass', shoulder: 'concrete', sh: 1, barrier: 1, mark: 2, relief: 1, lamps: 44, horizon: 'hills', road: 14, sea: seaLevel, base: BASE.base, scenery: [['pine', 0.75, 9, 260], ['maple', 0.4, 9, 160], ['bush', 0.45, 5, 50], ['rock', 0.08, 7, 90], ['tuft', 1.2, 2.2, 24]] };
ENVS.tokyo = { ...ENVS.metro, name: TOKYO.name, horizon: 'fuji', base: TOKYO.base, scenery: [['pine', 0.75, 9, 260], ['sakura', 0.35, 7, 120], ['maple', 0.3, 9, 160], ['bush', 0.45, 5, 50], ['tuft', 1.2, 2.2, 24]] };
export const envBase = (env, x, z, elev = 1) => ENVS[env].base(x, z, elev);
