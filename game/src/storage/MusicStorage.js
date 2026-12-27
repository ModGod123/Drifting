// Songs are split in two: light metadata that loads at start-up, and audio blobs read only when played. Nothing leaves the device.
export class MusicStorage {
  constructor(db) { this.db = db; }
  songs() { return this.db.all('songs'); } saveSong(s) { return this.db.put('songs', s); }
  async add(meta, blob) { await this.db.put('songFiles', { id: meta.id, blob }); await this.db.put('songs', meta); }
  async blob(id) { return (await this.db.get('songFiles', id))?.blob; }
  async remove(id) { await this.db.del('songs', id); await this.db.del('songFiles', id); }
  playlists() { return this.db.all('playlists'); } savePlaylist(p) { return this.db.put('playlists', p); } removePlaylist(id) { return this.db.del('playlists', id); }
}
