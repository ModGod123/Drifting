import { normalizeTrack } from '../tracks/TrackSerializer.js';
import { sanitizeGen } from '../tracks/ProceduralGenerator.js';
export class TrackStorage {
  constructor(db) { this.db = db; }
  async list() { const o = []; for (const t of await this.db.all('tracks')) try { o.push(Object.assign(normalizeTrack(t), { saved: t.saved || 0 })); } catch { /* skip damaged saves */ } return o.sort((a, b) => b.saved - a.saved); }
  save(t) { return this.db.put('tracks', { ...t, saved: Date.now() }); } remove(id) { return this.db.del('tracks', id); }
  async seeds() { return (await this.db.all('seeds')).filter(s => s?.params).map(s => ({ ...s, params: sanitizeGen(s.params) })).sort((a, b) => b.at - a.at); }
  saveSeed(s) { return this.db.put('seeds', s); } removeSeed(id) { return this.db.del('seeds', id); }
}
