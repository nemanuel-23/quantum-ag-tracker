// ── SYNC ENGINE ──
// Keeps the in-memory data and the server's `records` table in step.
//
//  serverMap  = what we last saw on the server, per record ("kind:id" → canonical JSON)
//  localMap   = the current in-memory data, flattened the same way
//  pending    = keys where the two differ → those get pushed (debounced)
//
// Pulls are incremental (updated_at > cursor) and run on a timer while the app is
// visible, on focus, and when the network comes back. A remote change is applied
// unless this device has its own un-pushed edit to that same record, in which case the
// local edit wins and is pushed next. Both maps persist in localStorage, so edits made
// offline survive a reload and go up when the connection returns.

import { toRecordMap, applyRecords, fromRecords, splitKey } from './records.js';

// jsonb reorders object keys, so plain JSON.stringify would make every record look
// changed after a round trip. Canonical form: keys sorted, recursively.
export function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  }
  return JSON.stringify(v === undefined ? null : v);
}
const canonMap = data => { const m = new Map(); toRecordMap(data).forEach((json, k) => m.set(k, canonical(JSON.parse(json)))); return m; };

const STORE = 'qat_sync_v7';

export class SyncEngine {
  constructor({ backend, getData, setData, onStatus = () => {}, onNotice = () => {}, storage = globalThis.localStorage, pollMs = 30000, debounceMs = 700 }) {
    Object.assign(this, { backend, getData, setData, onStatus, onNotice, storage, pollMs, debounceMs });
    this.serverMap = new Map();
    this.cursor = null;
    this.queue = Promise.resolve();
    this.timer = null; this.pushTimer = null; this.stopped = false;
    this.state = { status: 'idle', lastSync: null, pending: 0, error: null };
    try {
      const saved = JSON.parse(storage?.getItem(STORE) || 'null');
      if (saved && saved.scope === backend.scope) { this.serverMap = new Map(Object.entries(saved.serverMap || {})); this.cursor = saved.cursor || null; }
    } catch { /* corrupt cache → full resync */ }
  }

  persist() {
    try { this.storage?.setItem(STORE, JSON.stringify({ scope: this.backend.scope, cursor: this.cursor, serverMap: Object.fromEntries(this.serverMap) })); } catch { /* quota */ }
  }
  setStatus(patch) { this.state = { ...this.state, ...patch }; this.onStatus(this.state); }
  // Serialise every network operation; push and pull must never interleave.
  run(fn) { const p = this.queue.then(fn, fn); this.queue = p.catch(() => {}); return p; }

  pendingKeys(localMap = canonMap(this.getData())) {
    const out = [];
    localMap.forEach((v, k) => { if (this.serverMap.get(k) !== v) out.push(k); });
    this.serverMap.forEach((_, k) => { if (!localMap.has(k)) out.push(k); });
    return out;
  }

  async start() {
    this.stopped = false;
    await this.run(() => this._initial());
    const tick = () => { if (!this.stopped && (typeof document === 'undefined' || document.visibilityState === 'visible')) this.sync(); };
    this.timer = setInterval(tick, this.pollMs);
    if (typeof window !== 'undefined') {
      this._onVis = () => { if (document.visibilityState === 'visible') this.sync(); };
      this._onOnline = () => this.sync();
      document.addEventListener('visibilitychange', this._onVis);
      window.addEventListener('online', this._onOnline);
      window.addEventListener('focus', this._onVis);
    }
  }
  stop() {
    this.stopped = true; clearInterval(this.timer); clearTimeout(this.pushTimer);
    if (typeof window !== 'undefined' && this._onVis) {
      document.removeEventListener('visibilitychange', this._onVis);
      window.removeEventListener('online', this._onOnline);
      window.removeEventListener('focus', this._onVis);
    }
  }

  async _initial() {
    this.setStatus({ status: 'syncing' });
    try {
      if (!this.cursor) {
        // First contact with this server from this browser: the server is the truth.
        const all = await this.backend.pull(null);
        const live = all.filter(r => !r.deleted);
        if (live.length) {
          this.serverMap = new Map(live.map(r => [r.kind + ':' + r.id, canonical(r.data)]));
          this.cursor = maxTs(all, null);
          this.setData(d => fromRecords(live, d));
          this.persist();
        } else {
          this.cursor = maxTs(all, null);
          // Empty database → seed it from whatever this device has (first migration).
          this.onNotice('Server is empty — uploading this device\'s data.');
        }
      }
      await this._pull();
      await this._push();
      this.setStatus({ status: 'ok', lastSync: new Date().toISOString(), error: null });
    } catch (e) { this._fail(e); }
  }

  notifyLocalChange() {
    if (this.stopped) return;
    this.setStatus({ pending: this.pendingKeys().length });
    clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => this.run(() => this._push().then(() => this.setStatus({ status: 'ok', lastSync: new Date().toISOString(), error: null }), e => this._fail(e))), this.debounceMs);
  }

  sync() {
    return this.run(async () => {
      try { this.setStatus({ status: 'syncing' }); await this._push(); await this._pull(); this.setStatus({ status: 'ok', lastSync: new Date().toISOString(), error: null }); }
      catch (e) { this._fail(e); }
    });
  }

  _fail(e) {
    const offline = (typeof navigator !== 'undefined' && navigator.onLine === false) || /fetch|network|Failed to/i.test(String(e?.message));
    this.setStatus({ status: offline ? 'offline' : 'error', error: String(e?.message || e), pending: this.pendingKeys().length });
  }

  async _push() {
    const localMap = canonMap(this.getData());
    const keys = this.pendingKeys(localMap);
    if (!keys.length) { this.setStatus({ pending: 0 }); return; }
    const recs = keys.map(k => {
      const [kind, id] = splitKey(k);
      const v = localMap.get(k);
      return v !== undefined ? { kind, id, data: JSON.parse(v), deleted: false } : { kind, id, data: JSON.parse(this.serverMap.get(k)), deleted: true };
    });
    for (let i = 0; i < recs.length; i += 200) {
      const batch = recs.slice(i, i + 200);
      await this.backend.push(batch);
      batch.forEach(r => { const k = r.kind + ':' + r.id; if (r.deleted) this.serverMap.delete(k); else this.serverMap.set(k, localMap.get(k)); });
      this.persist();
    }
    this.setStatus({ pending: this.pendingKeys().length });
  }

  async _pull() {
    const recs = await this.backend.pull(this.cursor);
    if (!recs.length) return;
    const localMap = canonMap(this.getData());
    const apply = [];
    let conflicts = 0;
    for (const r of recs) {
      const k = r.kind + ':' + r.id;
      const remote = r.deleted ? undefined : canonical(r.data);
      const prev = this.serverMap.get(k);
      if (remote === prev) continue;                       // our own write echoing back
      const local = localMap.get(k);
      const localEdited = local !== prev;
      if (remote === undefined) this.serverMap.delete(k); else this.serverMap.set(k, remote);
      if (!localEdited) apply.push(r);
      else if (local !== remote) conflicts++;               // both changed: keep ours, it pushes next
    }
    this.cursor = maxTs(recs, this.cursor);
    if (apply.length) this.setData(d => applyRecords(d, apply));
    this.persist();
    if (conflicts) this.onNotice(`${conflicts} record${conflicts > 1 ? 's were' : ' was'} edited on another device at the same time — your version was kept.`);
  }

  reset() { this.serverMap = new Map(); this.cursor = null; try { this.storage?.removeItem(STORE); } catch {} }
}

function maxTs(recs, cur) {
  let m = cur;
  recs.forEach(r => { if (r.updated_at && (!m || r.updated_at > m)) m = r.updated_at; });
  return m;
}
