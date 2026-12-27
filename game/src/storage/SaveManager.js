import { clone } from '../core/util.js';
// IndexedDB for game data, localStorage for small preferences. If the browser blocks either, the game keeps working from memory and says so.
const STORES = ['cars', 'tunes', 'tracks', 'seeds', 'weather', 'songs', 'songFiles', 'playlists', 'records', 'images'];
export class SaveManager {
  constructor() { this.db = null; this.mem = Object.fromEntries(STORES.map(s => [s, new Map()])); this.persistent = false; }
  async open() {
    try { this.db = await new Promise((ok, no) => { const t = setTimeout(() => no(new Error('timeout')), 4000), r = indexedDB.open('ultimate-drift', 1); r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' }); }; r.onsuccess = () => { clearTimeout(t); ok(r.result); }; r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked')); }); this.persistent = true; this.db.onversionchange = () => this.db.close(); navigator.storage?.persist?.().catch(() => { }); } catch (e) { console.info('Storage unavailable, using memory:', e?.message); }
    return this;
  }
  tx(store, mode, f) { return new Promise((ok, no) => { const t = this.db.transaction(store, mode), q = f(t.objectStore(store)); t.oncomplete = () => ok(q?.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error || new Error('Storage is full')); }); }
  async all(s) { if (!this.db) return [...this.mem[s].values()]; try { return (await this.tx(s, 'readonly', o => o.getAll())) || []; } catch { return []; } }
  async get(s, id) { if (!this.db) return this.mem[s].get(id); try { return await this.tx(s, 'readonly', o => o.get(id)); } catch { return undefined; } }
  async put(s, v) { if (!this.db) { this.mem[s].set(v.id, v); return v; } await this.tx(s, 'readwrite', o => o.put(v)); return v; }
  async del(s, id) { if (!this.db) { this.mem[s].delete(id); return; } await this.tx(s, 'readwrite', o => o.delete(id)); }
  async wipe() { for (const s of STORES) { if (this.db) await this.tx(s, 'readwrite', o => o.clear()); else this.mem[s].clear(); } try { localStorage.removeItem('ultimate-drift'); } catch { } }
}
// merge saved preferences over defaults, dropping anything with the wrong type
export function merge(d, s) { const o = Array.isArray(d) ? [...d] : { ...d }; if (!s || typeof s !== 'object') return o; for (const k in d) { const a = d[k], b = s[k]; if (b === undefined) continue; if (a && typeof a === 'object' && !Array.isArray(a)) o[k] = merge(a, b); else if (a === null || typeof a === typeof b && Array.isArray(a) === Array.isArray(b) && !(typeof b === 'number' && !Number.isFinite(b))) o[k] = b; } return o; }
export const prefs = { load(d) { try { const v = JSON.parse(localStorage.getItem('ultimate-drift')); const o = merge(clone(d), v); if (v?.keys) o.keys = merge(clone(d.keys), v.keys); if (v?.gfx?.custom) o.gfx.custom = v.gfx.custom; return o; } catch { return clone(d); } }, save(v) { try { localStorage.setItem('ultimate-drift', JSON.stringify(v)); return true; } catch { return false; } } };
