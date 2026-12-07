import fs from 'fs'; import assert from 'assert/strict';
import { migrate, EMPTY_DATA } from '../src/lib/migrate.js';
import { SyncEngine, canonical } from '../src/lib/sync.js';
import { toRecordMap } from '../src/lib/records.js';
import { makeServer, memStorage } from './fake-backend.mjs';

const real = migrate(JSON.parse(fs.readFileSync('fixtures/data.json', 'utf8')));
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; };
function device(server, initial, user) {
  let data = initial; const notices = [];
  const eng = new SyncEngine({ backend: server.backend(user), getData: () => data, setData: f => { data = typeof f === 'function' ? f(data) : f; }, storage: memStorage(), onNotice: n => notices.push(n), pollMs: 1e9, debounceMs: 1 });
  return { eng, get data() { return data; }, set(f) { data = f(data); }, notices };
}
const flush = e => e.run(() => e._push());

// 1. Seeding an empty server from a device that has the real data
const S = makeServer();
const A = device(S, real, 'nick');
await A.eng.run(() => A.eng._initial());
ok(S.rows.size === toRecordMap(real).size, 'server seeded with every record: ' + S.rows.size);
ok(A.eng.pendingKeys().length === 0, 'nothing pending after seed');

// 2. A second device starting empty gets the full dataset
const B = device(S, migrate(EMPTY_DATA()), 'eddie');
await B.eng.run(() => B.eng._initial());
ok(B.data.orders.length === real.orders.length && B.data.deliveries.length === real.deliveries.length, 'device B received all orders/deliveries');
ok(canonical(B.data.inventory) === canonical(real.inventory), 'inventory identical on B');
ok(B.eng.pendingKeys().length === 0, 'B has nothing pending after pull (canonical round-trip is stable)');

// 3. Concurrent edits to DIFFERENT records both survive (v6 lost one of them)
A.set(d => ({ ...d, orders: d.orders.map(o => o.id === 'o1' ? { ...o, invoiced: false, note: 'A' } : o) }));
B.set(d => ({ ...d, orders: d.orders.map(o => o.id === 'o2' ? { ...o, status: 'pending', note: 'B' } : o) }));
await flush(A.eng); await flush(B.eng);
await A.eng.sync(); await B.eng.sync();
ok(A.data.orders.find(o => o.id === 'o2').note === 'B' && B.data.orders.find(o => o.id === 'o1').note === 'A', 'both concurrent edits reached both devices');

// 4. New record on A appears on B; deletion on B disappears on A
A.set(d => ({ ...d, orders: [...d.orders, { id: 'new1', customer: 'Test Farm', date: '2026-12-07', status: 'pending', invoiced: false, products: { 'amino-25': 5 } }] }));
await flush(A.eng); await B.eng.sync();
ok(B.data.orders.some(o => o.id === 'new1'), 'new order replicated');
B.set(d => ({ ...d, orders: d.orders.filter(o => o.id !== 'new1') }));
await flush(B.eng); await A.eng.sync();
ok(!A.data.orders.some(o => o.id === 'new1'), 'deletion replicated (tombstone)');

// 5. Same record edited on both → local version kept, notice raised, then converges
A.set(d => ({ ...d, orders: d.orders.map(o => o.id === 'o3' ? { ...o, status: 'sorted' } : o) }));
await flush(A.eng);
B.set(d => ({ ...d, orders: d.orders.map(o => o.id === 'o3' ? { ...o, status: 'shuttle' } : o) }));
await B.eng.run(() => B.eng._pull());
ok(B.data.orders.find(o => o.id === 'o3').status === 'shuttle' && B.notices.some(n => /same time/.test(n)), 'conflict: local kept and user told');
await B.eng.sync(); await A.eng.sync();
ok(A.data.orders.find(o => o.id === 'o3').status === 'shuttle', 'conflict converges to last writer on both devices');

// 6. Offline edit survives a "reload" (engine re-created from persisted storage)
const storage = memStorage();
let dataC = migrate(EMPTY_DATA());
const C = new SyncEngine({ backend: S.backend('nick'), getData: () => dataC, setData: f => { dataC = typeof f === 'function' ? f(dataC) : f; }, storage, pollMs: 1e9, debounceMs: 1 });
await C.run(() => C._initial());
dataC = { ...dataC, customerMeta: { ...dataC.customerMeta, 'Ross Janak': { phone: '(402) 555-0100' } } };
const C2 = new SyncEngine({ backend: S.backend('nick'), getData: () => dataC, setData: f => { dataC = typeof f === 'function' ? f(dataC) : f; }, storage, pollMs: 1e9, debounceMs: 1 });
ok(C2.pendingKeys().includes('customerMeta:Ross Janak'), 'pending edit detected after reload');
await C2.sync();
ok(S.rows.get('customerMeta:Ross Janak')?.data.phone === '(402) 555-0100', 'offline edit pushed after reconnect');

// 7. Attachment image data never goes to the records table
A.set(d => ({ ...d, deliveries: d.deliveries.map((x, i) => i === 0 ? { ...x, attachments: [{ id: 'att1', type: 'photo', timestamp: 't', data: 'data:image/jpeg;base64,AAAA' }] } : x) }));
await flush(A.eng);
const srv = S.rows.get('delivery:' + A.data.deliveries[0].id).data;
ok(srv.attachments[0].id === 'att1' && !srv.attachments[0].data, 'base64 stripped from synced record');
await A.eng.sync();
ok(A.data.deliveries[0].attachments[0].data, 'local image data preserved after a pull');
ok(A.eng.pendingKeys().length === 0, 'attachment stripping does not cause a perpetual pending loop');

// 8. History captured for every overwrite
ok(S.history.length > 0, 'history rows recorded: ' + S.history.length);
// 9. Regression (Dec 7): a pull followed immediately by a push must never re-upload the
//    pre-pull value. Mirrors the app: an eager data ref + a deferred React render.
{
  const S2 = makeServer();
  const seedDev = device(S2, real, 'nick'); await seedDev.eng.run(() => seedDev.eng._initial());
  let ref = real; let rendered = real;
  const setter = f => { const n = typeof f === 'function' ? f(ref) : f; ref = n; setTimeout(() => { rendered = n; }, 0); };
  const P = new SyncEngine({ backend: S2.backend('phone'), getData: () => ref, setData: f => setter(d => migrate(typeof f === 'function' ? f(d) : f)), storage: memStorage(), pollMs: 1e9, debounceMs: 1 });
  await P.run(() => P._initial());
  // office changes an inventory row directly in the database (like the season reset SQL)
  const k = 'inventory:amino-tote';
  const row = S2.rows.get(k);
  S2.rows.set(k, { ...row, data: { ...row.data, additions: [...row.data.additions, { id: 'cnt', qty: -5, type: 'adjustment' }] }, updated_at: new Date(Date.UTC(2026, 11, 7, 13)).toISOString(), updated_by: 'sql' });
  const histBefore = S2.history.length;
  await P.sync(); await P.sync();
  const staleWrites = S2.history.slice(histBefore).filter(h => h.kind === 'inventory' && h.id === 'amino-tote' && !h.data.additions.some(a => a.id === 'cnt'));
  ok(staleWrites.length === 0 && !S2.history.slice(histBefore).some(h => h.updated_by === 'phone'), 'no stale re-upload after pulling a remote change');
  ok(ref.inventory['amino-tote'].additions.some(a => a.id === 'cnt'), 'remote change applied on the phone');
  ok(S2.rows.get(k).data.additions.some(a => a.id === 'cnt') && S2.rows.get(k).updated_by !== 'phone', 'server still holds the remote change');
}
console.log(`sync tests: ${pass} passed`);
