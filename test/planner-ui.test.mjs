// Order planner end-to-end on ledger data: the Dec 18 2026 scenario → plan numbers → rendered screen.
// Run: node test/planner-ui.test.mjs
import assert from 'assert/strict'; import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url'; import { build } from 'esbuild';
import { migrate } from '../src/lib/migrate.js';
import { buildLedger } from '../src/lib/ledger.js';
import { buildPlan, poLinesFromPlan } from '../src/lib/planner.js';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

const P = (id, name, packaging) => ({ id, name, packaging, price: 1 });
const products = [P('hf12-tote', 'HF12', 'Tote'), P('amino-tote', 'Amino', 'Tote'), P('zinc9-tote', 'Zinc 9%', 'Tote'), P('boron7-tote', 'Boron 7%', 'Tote'), P('relaxrx-tote', 'Relax Rx', 'Tote'),
  P('biocast-max-tote', 'BioCast Max', 'Tote'), P('moly10-tote', 'Moly 10%', 'Tote'), P('401-25', '401', '2.5 Gal'), P('biocast-max-25', 'BioCast Max', '2.5 Gal'), P('amino-25', 'Amino', '2.5 Gal'),
  P('defend-corn', 'Defend FC', ''), P('defend-sb', 'Defend FS', ''), P('boron7-25', 'Boron 7%', '2.5 Gal')];
const O = (id, customer, p, extra = {}) => ({ id, customer, date: '2026-12-10', status: 'pending', products: p, ...extra });
const orders = [
  O('a', 'Dan Mensik', { 'hf12-tote': 175, 'amino-tote': 175, 'zinc9-tote': 175, 'boron7-tote': 175, 'relaxrx-tote': 145, 'biocast-max-tote': 290 }),
  O('b', 'Tyler Mensik', { 'hf12-tote': 115, 'amino-tote': 115, 'zinc9-tote': 115, 'boron7-tote': 115, 'relaxrx-tote': 90, 'biocast-max-tote': 175 }),
  O('c', 'DJ Mottl', { 'biocast-max-tote': 62.5 }),
  O('d', 'Nick Emanuel', { 'hf12-tote': 700, 'amino-tote': 346, 'boron7-tote': 515, 'relaxrx-tote': 256, 'biocast-max-tote': 390 }),
  O('e', 'Tom Sobota', { 'amino-25': 40, 'boron7-25': 20, 'defend-corn': 2, 'biocast-max-25': 40 }),
  O('f', 'Matthew Soukup', { 'defend-sb': 2, 'hf12-tote': 90, 'boron7-tote': 265, 'defend-corn': 1, 'biocast-max-tote': 142.5 }),
  O('g', 'Jordan Emanuel', { 'amino-25': 30, 'moly10-tote': 30, 'relaxrx-tote': 35, 'biocast-max-tote': 150 }),
  O('h', 'Tate Emanuel', { 'amino-25': 40, 'moly10-tote': 40, 'relaxrx-tote': 40, 'biocast-max-tote': 155 }),
  O('i', 'Tom Emanuel', { 'amino-25': 45, 'moly10-tote': 108, 'relaxrx-tote': 120, 'biocast-max-tote': 385 }),
  O('j', 'Lanny Schmid', { 'boron7-25': 30, 'biocast-max-25': 60 }),
  O('k', 'Mitch Novacek', { 'amino-25': 50, 'relaxrx-tote': 150, 'biocast-max-tote': 265 }),
  O('l', 'Josh Faltys', { '401-25': 80, 'defend-sb': 7, 'amino-tote': 265, 'defend-corn': 5, 'biocast-max-tote': 795 }),
  O('m', 'Chris Kloke', { '401-25': 32.5, 'biocast-max-tote': 190 }),
  O('z', 'Old Closed', { 'biocast-max-tote': 999 }, { closed: true })
];
const stock = { 'amino-tote': 155, 'boron7-tote': 405, 'amino-25': 180, 'biocast-max-25': 35, 'boron7-25': 100 };
const inventory = Object.fromEntries(Object.entries(stock).map(([k, v]) => [k, { starting: v, additions: [] }]));
const raw = { products, orders, inventory,
  customerGroups: [{ id: 'g1', name: 'Webster Ag', members: ['Tom Emanuel', 'Tate Emanuel', 'Jordan Emanuel'] }, { id: 'g2', name: 'Mensik', members: ['Dan Mensik', 'Tyler Mensik'] }],
  purchaseOrders: [{ id: 'po1', number: 'PO-2027-001', date: '2026-10-26', products: { 'hf12-tote': 1060, 'amino-tote': 1590, 'biocast-max-tote': 2120 } }] };
const data = migrate(raw);
const L = buildLedger(data, { activeYear: '2027', fyStart: data.settings.fiscalYearStart, fyLabel: data.settings.fiscalYearLabel });
const productsById = Object.fromEntries(data.products.map(p => [p.id, p]));
const plan = buildPlan({ data, ledger: L, productsById });
const T = Object.fromEntries(plan.totes.map(t => [t.pid, t])), X = Object.fromEntries(plan.other.map(o => [o.pid, o]));

ok(T['boron7-tote'].orderTotal === 780 && T['boron7-tote'].fullToOrder === 2, 'boron: 2 full + 250 = 780');
ok(T['biocast-max-tote'].orderTotal === 917.5 && T['biocast-max-tote'].demand === 3000, 'bcmax 917.5 (closed order ignored, Kloke counted)');
ok(T['relaxrx-tote'].orderTotal === 836 && T['zinc9-tote'].orderTotal === 365 && T['moly10-tote'].orderTotal === 178, 'relax / zinc / moly');
ok(T['hf12-tote'].orderTotal === 100 && T['amino-tote'].orderTotal === 0 && T['amino-tote'].spare === 844, 'hf12 100; amino covered with 844 spare');
ok(T['moly10-tote'].pieces.length === 1 && T['moly10-tote'].pieces[0].who === 'Webster Ag', 'Webster Ag combined');
ok(T['relaxrx-tote'].pieces.some(p => p.who === 'Mensik' && p.qty === 235), 'Mensik combined');
ok(X['401-25'].net === 112.5 && X['401-25'].jugs === 45 && X['biocast-max-25'].net === 65 && X['biocast-max-25'].jugs === 26 && X['amino-25'].net === 25 && X['amino-25'].jugs === 10, 'jug shortages');
ok(X['defend-corn'].net === 8 && X['defend-sb'].net === 9 && X['boron7-25'].net === 0 && X['boron7-25'].spare === 50, 'defend short; boron jugs spare');
const lines = poLinesFromPlan(plan);
ok(lines['boron7-tote'] === 780 && !('amino-tote' in lines) && lines['401-25'] === 112.5 && !('boron7-25' in lines), 'PO lines = only what needs buying');

// Render the real screen.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'planui-'));
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const entry = path.join(tmp, 'entry.jsx');
fs.writeFileSync(entry, `import React from 'react'; import { renderToString } from 'react-dom/server';
import { AppContext } from ${JSON.stringify(path.join(root, 'src/state.jsx'))}; import { OrderPlannerPanel } from ${JSON.stringify(path.join(root, 'src/screens/OrderPlanner.jsx'))}; import Inventory from ${JSON.stringify(path.join(root, 'src/screens/Inventory.jsx'))};
export const render = v => renderToString(<AppContext.Provider value={v}><OrderPlannerPanel /></AppContext.Provider>);
export const renderInv = v => renderToString(<AppContext.Provider value={v}><Inventory onNavigate={() => {}} /></AppContext.Provider>);`);
await build({ entryPoints: [entry], bundle: true, format: 'cjs', platform: 'node', outfile: path.join(tmp, 'out.cjs'), jsx: 'automatic', logLevel: 'error', nodePaths: [path.join(root, 'node_modules')], absWorkingDir: root });
const { createRequire } = await import('module');
const { render, renderInv } = createRequire(import.meta.url)(path.join(tmp, 'out.cjs'));
const html = render({ data, ledger: L, productsById, showToast() {} });
for (const s of ['Boron 7% - Tote', 'BioCast Max - Tote', 'in-house pool', 'Webster', 'Create PO from plan', 'Jugs &amp; other units', '401 - 2.5 Gal', 'Copy list']) ok(html.includes(s), 'screen shows: ' + s);
ok(!html.includes('Old Closed'), 'closed orders never shown');
ok(html.includes('Cust. orders') && !html.includes('>Owed<'), 'planner uses "Cust. orders"');
ok(html.includes('3 full + 250') && html.includes('25 in-house'), 'planner: Boron customer orders explained as 3 full + 250 + 25 in-house');
ok(html.includes('1 full + 140'), 'planner: Boron on hand 405 = 1 full + 140');
ok(html.includes('6 full'), 'planner: Amino PO 1,590 = 6 full');
const inv = renderInv({ data, ledger: L, productsAZ: [...data.products].sort((a, b) => a.name.localeCompare(b.name)), productsById, activeYear: '2027', showToast() {} });
ok(inv.includes('Cust. orders') && inv.includes('On PO') && !inv.includes('>Owed<') && !inv.includes('>On order<'), 'stock tab: renamed columns');
ok(inv.includes('1 full + 140') && inv.includes('6 full') && inv.includes('3 full + 250') && inv.includes('25 in-house'), 'stock tab: tote breakdown under the numbers');
ok(inv.includes('short ') , 'stock tab: negative available shown as short totes');
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`planner UI tests: ${n} passed`);
