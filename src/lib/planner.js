// ── ORDER PLANNER ──
// Turns "what customers still owe" + "what's in the shed" + "what's already on order" into a
// list of totes to buy from BW. Pure functions (no React) so the math can be tested in Node.
//
// Rules (Nick, Dec 18 2026):
//  • A full tote is 265 gal. Each customer (or customer GROUP — Webster Ag, Mensik) needs
//    floor(qty / 265) full totes plus a remainder.
//  • A remainder of at least MIN_PARTIAL (100 gal) can be ordered as a PARTIAL tote that
//    arrives weighed out.
//  • A remainder under 100 gal can't be ordered that way — it is weighed out IN HOUSE from
//    leftover stock / a full tote. If we have to buy gallons for those, the in-house pieces are
//    pooled into one partial order of at least 100 gal.
//  • On-hand stock and totes already on a PO are used first.

import { num, round } from './util.js';

const EPS = 1e-6;
export const DEFAULT_TOTE = 265;
export const DEFAULT_MIN_PARTIAL = 100;

// pieces: [{ who, qty }] — one per customer/group, already combined.
export function planTote({ pieces, onHand = 0, onOrder = 0, tote = DEFAULT_TOTE, minPartial = DEFAULT_MIN_PARTIAL, topOff = false }) {
  onHand = Math.max(0, num(onHand)); onOrder = Math.max(0, num(onOrder));
  let fullNeeded = 0;
  const fullBy = [], P = [], W = [];
  pieces.filter(p => num(p.qty) > 0).forEach(({ who, qty }) => {
    const f = Math.floor(qty / tote + EPS);
    const r = round(qty - f * tote);
    fullNeeded += f; if (f) fullBy.push({ who, full: f });
    if (r > EPS) (r >= minPartial ? P : W).push({ who, qty: r });
  });
  const demand = round(pieces.reduce((s, p) => s + num(p.qty), 0));

  // supply: whole totes first, then loose gallons (an open tote / part of a PO line)
  const sf = Math.floor(onHand / tote + EPS), pf = Math.floor(onOrder / tote + EPS);
  const supplyFull = sf + pf;
  let pool = round((onHand - sf * tote) + (onOrder - pf * tote));
  const covered = Math.min(supplyFull, fullNeeded);
  const fullToOrder = fullNeeded - covered;
  pool = round(pool + (supplyFull - covered) * tote);          // extra totes get opened for weigh-outs

  const inhouseCovered = [], inhouseLeft = [];
  [...W].sort((a, b) => b.qty - a.qty).forEach(w => { if (pool + EPS >= w.qty) { pool = round(pool - w.qty); inhouseCovered.push(w); } else inhouseLeft.push(w); });

  const partials = [], coveredPartials = [];
  [...P].sort((a, b) => b.qty - a.qty).forEach(p => {
    if (pool + EPS >= p.qty) { pool = round(pool - p.qty); coveredPartials.push(p); return; }
    // not fully coverable from leftovers
    if (pool > EPS && (topOff || round(p.qty - pool) < minPartial)) {
      const take = pool, need = round(p.qty - take);
      const ord = need >= minPartial ? need : minPartial;
      partials.push({ who: p.who, qty: ord, need: p.qty, fromStock: take, bumped: need < minPartial });
      pool = 0;
    } else partials.push({ who: p.who, qty: p.qty, need: p.qty, fromStock: 0, bumped: false });
  });

  const inhouseNeed = round(inhouseLeft.reduce((s, w) => s + w.qty, 0));
  const inhouse = inhouseLeft.length ? { who: inhouseLeft.map(w => w.who), pieces: inhouseLeft, need: inhouseNeed, order: Math.max(inhouseNeed, minPartial) } : null;

  const orderTotal = round(fullToOrder * tote + partials.reduce((s, p) => s + p.qty, 0) + (inhouse ? inhouse.order : 0));
  return {
    demand, onHand, onOrder, net: round(Math.max(0, demand - onHand - onOrder)),
    fullNeeded, fullBy, fullFromSupply: covered, fullToOrder,
    partialPieces: P, inhousePieces: W, inhouseCovered, coveredPartials,
    partials, inhouse, orderTotal, spare: round(onHand + onOrder + orderTotal - demand)
  };
}

// Customer → group name ("Webster Ag", "Mensik"); customers outside a group stand alone.
export const groupOf = (groups, name) => (groups || []).find(g => (g.members || []).includes(name))?.name || name;

// What every open order still owes, by product and customer/group. Uses the ledger's own
// "owed" so partial deliveries, closed orders and earlier years are all handled the same
// way the Inventory page handles them.
export function owedByProduct(data, ledger) {
  const out = {};                                   // pid → { who → qty }
  const byId = Object.fromEntries((data.orders || []).map(o => [o.id, o]));
  Object.entries(ledger.orderOwed || {}).forEach(([oid, m]) => {
    const o = byId[oid]; if (!o || o.closed) return;
    const who = groupOf(data.customerGroups, o.customer);
    Object.entries(m).forEach(([pid, q]) => { out[pid] = out[pid] || {}; out[pid][who] = round((out[pid][who] || 0) + q); });
  });
  return out;
}

const isTote = p => p?.packaging === 'Tote';
const isJug = p => p?.packaging === '2.5 Gal';

// Whole plan: totes get the tote logic, everything else is a plain shortage.
export function buildPlan({ data, ledger, productsById, tote = DEFAULT_TOTE, minPartial = DEFAULT_MIN_PARTIAL, topOff = false }) {
  const owed = owedByProduct(data, ledger);
  const totes = [], other = [];
  Object.entries(owed).forEach(([pid, byWho]) => {
    const p = productsById[pid] || { id: pid, name: pid };
    const r = ledger.byProduct[pid] || {};
    const onHand = num(r.onHand), onOrder = num(r.onOrder);
    const pieces = Object.entries(byWho).map(([who, qty]) => ({ who, qty })).sort((a, b) => b.qty - a.qty);
    if (isTote(p)) totes.push({ pid, product: p, pieces, ...planTote({ pieces, onHand, onOrder, tote, minPartial, topOff }) });
    else {
      const demand = round(pieces.reduce((s, x) => s + x.qty, 0)), net = round(Math.max(0, demand - onHand - onOrder));
      other.push({ pid, product: p, pieces, demand, onHand, onOrder, net, jugs: isJug(p) ? Math.ceil(net / 2.5 - EPS) : null, spare: round(onHand + onOrder - demand) });
    }
  });
  return { totes, other };
}

// What goes on a new PO: every product with something to buy.
export const poLinesFromPlan = plan => {
  const m = {};
  plan.totes.forEach(t => { if (t.orderTotal > 0) m[t.pid] = t.orderTotal; });
  plan.other.forEach(o => { if (o.net > 0) m[o.pid] = o.net; });
  return m;
};
