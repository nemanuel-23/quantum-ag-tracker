// Order planner math. Run: node test/planner.test.mjs
import assert from 'assert/strict';
import { planTote, groupOf } from '../src/lib/planner.js';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const pcs = o => Object.entries(o).map(([who, qty]) => ({ who, qty }));
const qtys = r => r.partials.map(p => p.qty).sort((a, b) => b - a);

// Dec 18 2026 numbers (Mensik and Webster Ag combined; Kloke included).
let r = planTote({ pieces: pcs({ Mensik: 290, 'Nick Emanuel': 515, 'Matthew Soukup': 265 }), onHand: 405 });          // Boron
ok(r.fullToOrder === 2 && r.fullNeeded === 3, 'boron: 3 full needed, stock covers 1');
eq(qtys(r), [250], 'boron partial 250 (Nick)'); ok(r.inhouse === null && r.orderTotal === 780 && r.spare === 115, 'boron 780 gal, 115 spare');

r = planTote({ pieces: pcs({ Mensik: 465, DJ: 62.5, 'Nick Emanuel': 390, Soukup: 142.5, 'Webster Ag': 690, Mitch: 265, 'Josh Faltys': 795, Kloke: 190 }), onHand: 0, onOrder: 2120 });  // BioCast Max
ok(r.fullNeeded === 8 && r.fullToOrder === 0, 'bcmax: PO totes cover the 8 full');
eq(qtys(r), [200, 190, 160, 142.5, 125], 'bcmax partials');
ok(r.inhouse && r.inhouse.need === 62.5 && r.inhouse.order === 100 && r.orderTotal === 917.5, 'bcmax in-house pool bumped to 100; total 917.5');

r = planTote({ pieces: pcs({ 'Nick Emanuel': 256, Mensik: 235, 'Webster Ag': 195, Mitch: 150 }) });                       // Relax Rx
eq(qtys(r), [256, 235, 195, 150], 'relax partials'); ok(r.orderTotal === 836 && !r.inhouse, 'relax 836');

r = planTote({ pieces: pcs({ Mensik: 290 }) });                                                                         // Zinc 9
ok(r.fullToOrder === 1 && r.inhouse.need === 25 && r.inhouse.order === 100 && r.orderTotal === 365, 'zinc: 1 full + 100 min partial');

r = planTote({ pieces: pcs({ 'Webster Ag': 178 }) });                                                                  // Moly
eq(qtys(r), [178], 'moly 178'); ok(r.orderTotal === 178, 'moly total');

r = planTote({ pieces: pcs({ Mensik: 290, 'Nick Emanuel': 700, Soukup: 90 }), onOrder: 1060 });                          // HF12
ok(r.fullToOrder === 0 && r.orderTotal === 100 && r.partials.length === 1 && r.partials[0].bumped && r.partials[0].fromStock === 150, 'hf12: 20 gal short → 100 min partial, leftovers top it off');

r = planTote({ pieces: pcs({ Mensik: 290, 'Nick Emanuel': 346, 'Josh Faltys': 265 }), onHand: 155, onOrder: 1590 });       // Amino
ok(r.orderTotal === 0 && r.spare === 844, 'amino: nothing to order, 844 spare');

// Top-off option uses leftovers on the big partial instead of ordering it whole.
r = planTote({ pieces: pcs({ Mensik: 290, 'Nick Emanuel': 515, Soukup: 265 }), onHand: 405, topOff: true });
ok(r.orderTotal === 665 && r.spare === 0, 'boron with top-off = exactly the 665 net');

// Edges
ok(planTote({ pieces: [] }).orderTotal === 0, 'empty');
ok(planTote({ pieces: pcs({ A: 265 }), onHand: 265 }).orderTotal === 0, 'exact full tote in stock');
ok(planTote({ pieces: pcs({ A: 530.0000001 }) }).fullToOrder === 2, 'float noise');
eq(planTote({ pieces: pcs({ A: 99 }) }).inhouse.order, 100, 'single sub-100 piece → min partial');
ok(groupOf([{ name: 'Webster Ag', members: ['Tom Emanuel'] }], 'Tom Emanuel') === 'Webster Ag' && groupOf([], 'X') === 'X', 'groupOf');
console.log(`planner tests: ${n} passed`);
