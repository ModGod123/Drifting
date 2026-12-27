import { clone, uid } from '../core/util.js';
import { CARS, defaultTune, sanitizeTune } from '../vehicle/CarData.js';
import { defaultLook, sanitizeLook } from '../vehicle/VehicleCustomization.js';
export const newBuild = (car, name) => ({ id: uid(), type: 'car', name: name || CARS[car].name, car, tune: defaultTune(car), look: defaultLook(car), created: Date.now() });
export function checkBuild(b) { if (b?.type !== 'car' || !CARS[b.car]) throw new Error('That is not a car file'); return { id: String(b.id || uid()), type: 'car', name: String(b.name || CARS[b.car].name).slice(0, 40), car: b.car, tune: sanitizeTune(b.car, b.tune), look: sanitizeLook(b.car, b.look), created: +b.created || Date.now(), ...(/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(b.thumb) && b.thumb.length < 60000 ? { thumb: b.thumb } : {}) }; }
export class VehicleStorage {
  constructor(db) { this.db = db; }
  async list() { const o = []; for (const b of await this.db.all('cars')) try { o.push(checkBuild(b)); } catch { /* skip damaged saves */ } return o.sort((a, b) => a.created - b.created); }
  save(b) { return this.db.put('cars', clone(b)); } remove(id) { return this.db.del('cars', id); }
  async tunes() { return (await this.db.all('tunes')).filter(t => t?.tune && CARS[t.car]).sort((a, b) => a.name.localeCompare(b.name)); }
  saveTune(t) { return this.db.put('tunes', clone(t)); } removeTune(id) { return this.db.del('tunes', id); }
}
