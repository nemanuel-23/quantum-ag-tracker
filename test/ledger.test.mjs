// Inventory math against the real Nov 3 export. Run: node test/ledger.test.mjs
import fs from 'fs'; import assert from 'assert/strict';
import { migrate } from '../src/lib/migrate.js';
import { buildLedger, productMovements } from '../src/lib/ledger.js';
const data = migrate(JSON.parse(fs.readFileSync(new URL('../fixtures/data.json', import.meta.url))));
const L = buildLedger(data, { activeYear: '2026', fyStart: data.settings.fiscalYearStart, fyLabel: data.settings.fiscalYearLabel });
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const fc = L.byProduct['defend-corn'], fs_ = L.byProduct['defend-sb'];
ok(fc.received === 14 && fc.delivered === 6 && fc.onHand === 8 && fc.owed === 2 && fc.available === 6, 'Defend FC: 8+6 received, 6 delivered, 2 owed (Nick Emanuel)');
ok(fs_.received === 14 && fs_.delivered === 7 && fs_.onHand === 7 && fs_.owed === 2 && fs_.available === 5 && fs_.overDelivered === 1, 'Defend FS: 1 delivered against Tate\'s order that no longer lists it');
ok(L.exceptions.some(e => e.customer === 'Tate Emanuel' && e.productId === 'defend-sb' && e.notOnOrder), 'Tate Defend FS flagged as not-on-order');
for (const r of Object.values(L.byProduct)) {
  ok(Math.abs(r.onHand - (r.starting + r.received + r.adjusted + r.returned - r.delivered)) < 1e-9, r.id + ' on-hand identity');
  ok(Math.abs(r.available - (r.onHand - r.owed)) < 1e-9, r.id + ' available identity');
  const mv = productMovements(data, r.id); ok(Math.abs(mv[mv.length - 1].balance - r.onHand) < 1e-6, r.id + ' history ends at on-hand');
}
// Fiscal-year rollover: viewing FY2027 must not change physical stock.
const L27 = buildLedger(data, { activeYear: '2027', fyStart: data.settings.fiscalYearStart, fyLabel: data.settings.fiscalYearLabel });
ok(Object.keys(L.byProduct).every(k => L.byProduct[k].onHand === L27.byProduct[k].onHand && L.byProduct[k].available === L27.byProduct[k].available), 'stock identical across fiscal years');
ok(L27.byProduct['defend-corn'].soldYear === 0, 'FY2027 sales start at zero');
console.log(`ledger tests: ${n} passed`);

// Over-delivery flag on Inventory: cleared by a later count or by "Settled"; new ones still flag.
{
  const { seasonClose } = await import('../db/season-close-fy2026.mjs');
  const { data: d } = seasonClose(data);
  const opts = { activeYear: '2027', fyStart: d.settings.fiscalYearStart, fyLabel: d.settings.fiscalYearLabel };
  let L2 = buildLedger(d, opts);
  ok(!L2.byProduct['biocast-max-25'].overDelivered, '2026 over-delivery not flagged on inventory after the season count');
  ok(L2.exceptions.some(e => e.customer === 'Dan Mensik' && !e.resolved), '…but still on the Dashboard to bill/settle');
  const d2 = { ...d, orders: [...d.orders, { id: 'n1', customer: 'X', date: '2026-12-10', status: 'pending', products: { 'amino-25': 10 } }],
    deliveries: [...d.deliveries, { id: 'nd1', orderId: 'n1', customer: 'X', date: '2026-12-11', products: { 'amino-25': 12 } }] };
  L2 = buildLedger(d2, opts);
  ok(L2.byProduct['amino-25'].overDelivered === 2, 'new over-delivery after the count is flagged');
  const d3 = { ...d2, orders: d2.orders.map(o => o.id === 'n1' ? { ...o, overageResolved: { 'amino-25': true } } : o) };
  ok(!buildLedger(d3, opts).byProduct['amino-25'].overDelivered, '"Settled" clears the inventory flag');
  console.log(`ledger tests (incl. season reset): ${n} passed`);
}
