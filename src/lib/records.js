// ── RECORD MAPPING ──
// v6 stored the whole app as ONE JSON blob in one database row. Every save rewrote
// everything, and two people saving at once meant the slower one silently erased the
// other's work. v7 stores each order, delivery, product, customer… as its own row, so
// edits only collide when two people change the very same record.
//
// The in-memory `data` shape is unchanged (screens didn't need rewriting); this module
// converts between that shape and a flat map of  "kind:id" → value.

export const KINDS = {
  order: 'orders', delivery: 'deliveries', ticket: 'deliveryTickets', return: 'returns',
  product: 'products', group: 'customerGroups', po: 'purchaseOrders'
};

export const key = (kind, id) => kind + ':' + id;
export const splitKey = k => { const i = k.indexOf(':'); return [k.slice(0, i), k.slice(i + 1)]; };

// Attachments carry base64 image data; they're synced through their own table and
// lazily loaded, so the record only keeps the reference.
export const stripAttachments = att => (att || []).map(a => ({ id: a.id, type: a.type, timestamp: a.timestamp, synced: !!a.synced || undefined }))
  .map(a => { Object.keys(a).forEach(k => a[k] === undefined && delete a[k]); return a; });

export function toRecordMap(data) {
  const m = new Map();
  for (const [kind, coll] of Object.entries(KINDS)) {
    (data[coll] || []).forEach(x => {
      if (!x || x.id == null) return;
      const v = (kind === 'delivery' || kind === 'ticket') ? { ...x, attachments: stripAttachments(x.attachments) } : x;
      m.set(key(kind, x.id), JSON.stringify(v));
    });
  }
  (data.customers || []).forEach(name => m.set(key('customer', name), JSON.stringify({ name })));
  Object.entries(data.inventory || {}).forEach(([pid, inv]) => m.set(key('inventory', pid), JSON.stringify(inv)));
  Object.entries(data.customerMeta || {}).forEach(([name, meta]) => m.set(key('customerMeta', name), JSON.stringify(meta)));
  if (data.settings) m.set(key('meta', 'settings'), JSON.stringify(data.settings));
  return m;
}

// Apply server records ({kind,id,data,deleted}) onto the in-memory data, returning a new
// object. Untouched collections keep their identity so React memoisation still works.
export function applyRecords(data, recs) {
  if (!recs.length) return data;
  const d = { ...data };
  const touched = new Set();
  const clone = coll => { if (!touched.has(coll)) { touched.add(coll); d[coll] = Array.isArray(d[coll]) ? [...d[coll]] : { ...(d[coll] || {}) }; } return d[coll]; };
  const localAtt = {};
  ['deliveries', 'deliveryTickets'].forEach(c => (data[c] || []).forEach(x => { if (x.attachments?.length) localAtt[c + ':' + x.id] = x.attachments; }));

  for (const r of recs) {
    const { kind, id, deleted } = r;
    const val = r.data;
    if (KINDS[kind]) {
      const coll = KINDS[kind];
      const arr = clone(coll);
      const i = arr.findIndex(x => x.id === id);
      if (deleted) { if (i >= 0) arr.splice(i, 1); continue; }
      let v = val;
      // Keep locally-held image data for attachments the server only has references for.
      if ((kind === 'delivery' || kind === 'ticket') && Array.isArray(v.attachments)) {
        const local = localAtt[coll + ':' + id] || [];
        v = { ...v, attachments: v.attachments.map(a => { const l = local.find(x => (a.id && x.id === a.id) || x.timestamp === a.timestamp); return l?.data ? { ...a, data: l.data } : a; }) };
      }
      if (i >= 0) arr[i] = v; else arr.push(v);
    } else if (kind === 'customer') {
      const arr = clone('customers');
      const i = arr.indexOf(id);
      if (deleted) { if (i >= 0) arr.splice(i, 1); } else if (i < 0) arr.push(id);
    } else if (kind === 'inventory' || kind === 'customerMeta') {
      const obj = clone(kind);
      if (deleted) delete obj[id]; else obj[id] = val;
    } else if (kind === 'meta' && id === 'settings') {
      if (!deleted) d.settings = val;
    }
  }
  return d;
}

// Rebuild a full data object from nothing but server records.
export function fromRecords(recs, base) {
  const empty = { ...base, orders: [], deliveries: [], deliveryTickets: [], returns: [], products: [], customerGroups: [], purchaseOrders: [], customers: [], inventory: {}, customerMeta: {} };
  return applyRecords(empty, recs.filter(r => !r.deleted));
}
