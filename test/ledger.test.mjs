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
