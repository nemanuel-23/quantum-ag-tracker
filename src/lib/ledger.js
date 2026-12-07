// ── INVENTORY LEDGER ──
// Pure functions: everything the UI shows about stock is derived here, so the math can be
// tested in Node against real exported data.
//
// v6 computed Available = starting + added + returned − SOLD, scoped to one fiscal year.
// Two problems showed up in production:
//   1. On Oct 1 the app rolled to a new fiscal year with no orders. Stock received last
//      year still counted, but nothing sold did → numbers looked wrong / empty.
//   2. "Sold" and "physically on the shelf" were mixed into one number, so an
//      over-delivery or a delivery against the wrong order was invisible in Available.
//
// v7 keeps a physical ledger across ALL time, which is how a warehouse actually works:
//   On Hand   = starting + receipts + adjustments + returns − deliveries
//   Owed      = what open orders (any year) still need:  Σ max(0, ordered − delivered)
//   Available = On Hand − Owed      (what you can still sell)
// Fiscal-year numbers (Sold this year, Delivered this year) are reporting views on top.

import { num, round, getFiscalYear, lines } from './util.js';

const add = (m, k, v) => { m[k] = (m[k] || 0) + v; };

export function buildLedger(data, { activeYear, fyStart, fyLabel } = {}) {
  const products = data.products || [];
  const orders = data.orders || [];
  const deliveries = data.deliveries || [];
  const returns = data.returns || [];
  const inventory = data.inventory || {};
  const yearOf = d => getFiscalYear(d, fyStart, fyLabel);
  const inY = y => activeYear === '__all__' || y === activeYear;
  const orderById = Object.fromEntries(orders.map(o => [o.id, o]));

  // ── per-order delivered totals ──
  const deliveredByOrder = {};             // orderId → {pid: qty}
  const deliveriesByOrder = {};            // orderId → [delivery]
  deliveries.forEach(d => {
    if (!deliveredByOrder[d.orderId]) { deliveredByOrder[d.orderId] = {}; deliveriesByOrder[d.orderId] = []; }
    deliveriesByOrder[d.orderId].push(d);
    lines(d.products).forEach(([pid, q]) => add(deliveredByOrder[d.orderId], pid, q));
  });

  // ── over-deliveries, before weigh-backs ──
  const rawOver = {};                      // orderId → {pid: over}
  orders.forEach(o => {
    const del = deliveredByOrder[o.id] || {};
    Object.entries(del).forEach(([pid, dq]) => {
      const over = round(dq - num(o.products?.[pid]));
      if (over > 0) { rawOver[o.id] = rawOver[o.id] || {}; rawOver[o.id][pid] = over; }
    });
  });

  // ── weigh-back returns offset over-deliveries ──
  // A return linked to an order applies to that order. Legacy weigh-backs (created
  // before returns could be linked) are matched to the same customer's over-delivered
  // lines for that product, oldest order first. Computed, never written back.
  const weighBackApplied = {};             // orderId → {pid: qty}
  const remainingOver = JSON.parse(JSON.stringify(rawOver));
  const applyWB = (orderId, pid, qty) => {
    const avail = num(remainingOver[orderId]?.[pid]);
    const use = Math.min(avail, qty);
    if (use > 0) {
      remainingOver[orderId][pid] = round(avail - use);
      weighBackApplied[orderId] = weighBackApplied[orderId] || {};
      add(weighBackApplied[orderId], pid, use);
    }
    return qty - use;
  };
  const wbReturns = returns.filter(r => r.reason === 'weigh-back');
  wbReturns.filter(r => r.orderId).forEach(r => lines(r.products).forEach(([pid, q]) => applyWB(r.orderId, pid, q)));
  wbReturns.filter(r => !r.orderId).forEach(r => {
    lines(r.products).forEach(([pid, q]) => {
      let left = q;
      orders.filter(o => o.customer === r.customer && num(remainingOver[o.id]?.[pid]) > 0)
        .sort((a, b) => (a.date || '').localeCompare(b.date || ''))
        .forEach(o => { if (left > 0) left = applyWB(o.id, pid, left); });
    });
  });

  // ── per-product totals ──
  const P = {};
  const ensure = pid => (P[pid] = P[pid] || {
    id: pid, starting: 0, received: 0, adjusted: 0, returned: 0, delivered: 0, owed: 0,
    onHand: 0, available: 0, soldYear: 0, deliveredYear: 0, receivedYear: 0, returnedYear: 0,
    openOrders: 0, overDelivered: 0, onOrder: 0
  });
  products.forEach(p => ensure(p.id));

  // Purchase orders: what's been received against each PO comes from the stock receipts
  // tagged with its id (one source of truth — a PO never stores its own received totals).
  const receivedByPo = {};                 // poId → {pid: qty}
  Object.entries(inventory).forEach(([pid, inv]) => (inv.additions || []).forEach(a => {
    if (a.poId) { receivedByPo[a.poId] = receivedByPo[a.poId] || {}; add(receivedByPo[a.poId], pid, num(a.qty)); }
  }));
  const poOutstanding = {};                // poId → {pid: still coming}
  (data.purchaseOrders || []).forEach(po => {
    if (po.cancelled) return;
    lines(po.products).forEach(([pid, q]) => {
      const left = round(q - num(receivedByPo[po.id]?.[pid]));
      if (left > 0) { poOutstanding[po.id] = poOutstanding[po.id] || {}; poOutstanding[po.id][pid] = left; }
    });
  });

  Object.entries(inventory).forEach(([pid, inv]) => {
    const r = ensure(pid);
    r.starting += num(inv.starting);
    (inv.additions || []).forEach(a => {
      const q = num(a.qty);
      if (a.type === 'adjustment') r.adjusted += q;
      else { r.received += q; if (inY(yearOf(a.date))) r.receivedYear += q; }
    });
  });
  deliveries.forEach(d => {
    const y = d.date ? yearOf(d.date) : yearOf(orderById[d.orderId]?.date);
    lines(d.products).forEach(([pid, q]) => { const r = ensure(pid); r.delivered += q; if (inY(y)) r.deliveredYear += q; });
  });
  returns.forEach(rt => lines(rt.products).forEach(([pid, q]) => {
    const r = ensure(pid); r.returned += q; if (!rt.date || inY(yearOf(rt.date))) r.returnedYear += q;
  }));

  const orderOwed = {};                    // orderId → {pid: owed}
  orders.forEach(o => {
    const y = yearOf(o.date);
    const del = deliveredByOrder[o.id] || {};
    let open = false;
    lines(o.products).forEach(([pid, q]) => {
      const r = ensure(pid);
      if (inY(y) || y === 'Undated') r.soldYear += q;
      // A closed order (season end, cancelled remainder) owes nothing more.
      const owed = o.closed ? 0 : round(Math.max(0, q - num(del[pid])));
      if (owed > 0) { r.owed += owed; open = true; orderOwed[o.id] = orderOwed[o.id] || {}; orderOwed[o.id][pid] = owed; }
    });
    if (open) Object.keys(orderOwed[o.id]).forEach(pid => { P[pid].openOrders += 1; });
  });

  Object.values(poOutstanding).forEach(m => Object.entries(m).forEach(([pid, q]) => { ensure(pid).onOrder += q; }));

  Object.values(P).forEach(r => {
    for (const k of Object.keys(r)) if (typeof r[k] === 'number') r[k] = round(r[k]);
    r.onHand = round(r.starting + r.received + r.adjusted + r.returned - r.delivered);
    r.available = round(r.onHand - r.owed);
  });

  // ── exceptions: delivered more than ordered, net of weigh-backs ──
  const exceptions = [];
  orders.forEach(o => {
    Object.entries(remainingOver[o.id] || {}).forEach(([pid, over]) => {
      if (over <= 0) return;
      const resolved = !!(o.overageResolved && o.overageResolved[pid]) || !!o.closed;
      exceptions.push({
        orderId: o.id, customer: o.customer, date: o.date, productId: pid,
        ordered: num(o.products?.[pid]), delivered: num(deliveredByOrder[o.id]?.[pid]),
        weighedBack: num(weighBackApplied[o.id]?.[pid]), over, notOnOrder: !(num(o.products?.[pid]) > 0), resolved
      });
    });
  });
  // Inventory flag: only over-deliveries still unresolved AND made after the product's
  // last count adjustment. A physical count already absorbs the stock side of anything
  // older; the billing side stays on the Dashboard until it's settled.
  const lastCount = {};
  Object.entries(inventory).forEach(([pid, inv]) => (inv.additions || []).forEach(a => {
    if (a.type === 'adjustment' && (a.date || '') > (lastCount[pid] || '')) lastCount[pid] = a.date || '';
  }));
  exceptions.forEach(x => {
    const lastDel = (deliveriesByOrder[x.orderId] || []).filter(d => num(d.products?.[x.productId]) > 0).map(d => d.date || '').sort().pop() || '';
    x.lastDelivery = lastDel;
    if (!x.resolved && (!lastCount[x.productId] || lastDel > lastCount[x.productId])) ensure(x.productId).overDelivered = round(P[x.productId].overDelivered + x.over);
  });

  // Deliveries pointing at an order that no longer exists.
  const orphanDeliveries = deliveries.filter(d => d.orderId && !orderById[d.orderId]);

  const isFullyDelivered = orderId => {
    const o = orderById[orderId];
    if (!o || lines(o.products).length === 0) return false;
    return !orderOwed[orderId];
  };

  return {
    byProduct: P,
    deliveredByOrder, deliveriesByOrder, orderOwed, weighBackApplied, exceptions, orphanDeliveries, receivedByPo, poOutstanding,
    poReceived: id => receivedByPo[id] || {},
    poStatus: po => po.cancelled ? 'cancelled' : !poOutstanding[po.id] ? (lines(po.products).length ? 'received' : 'draft') : receivedByPo[po.id] ? 'partial' : 'ordered',
    orderDelivered: id => deliveredByOrder[id] || {},
    orderOwedFor: id => orderOwed[id] || {},
    isFullyDelivered,
    // "Open" = still work to do: has products, not closed, something left to deliver.
    isOpen: orderId => { const o = orderById[orderId]; return !!o && !o.closed && lines(o.products).length > 0 && !!orderOwed[orderId]; },
    deliveryCount: id => (deliveriesByOrder[id] || []).length
  };
}

// Every movement for one product with a running balance — the "show your work" view
// behind each number on the Inventory page.
export function productMovements(data, pid) {
  const rows = [];
  const inv = (data.inventory || {})[pid] || { starting: 0, additions: [] };
  (inv.additions || []).forEach(a => rows.push({
    key: 'a-' + a.id, date: a.date || '', kind: a.type === 'adjustment' ? 'Adjustment' : 'Received',
    qty: num(a.qty), note: a.note || '', ref: { type: 'addition', id: a.id }
  }));
  (data.deliveries || []).forEach(d => {
    const q = num(d.products?.[pid]);
    if (q > 0) rows.push({ key: 'd-' + d.id, date: d.date || '', kind: 'Delivered', qty: -q, customer: d.customer, note: d.notes || '', ref: { type: 'delivery', id: d.id, orderId: d.orderId } });
  });
  (data.returns || []).forEach(r => {
    const q = num(r.products?.[pid]);
    if (q > 0) rows.push({ key: 'r-' + r.id, date: r.date || '', kind: 'Returned', qty: q, customer: r.customer, note: r.notes || '', ref: { type: 'return', id: r.id } });
  });
  rows.sort((a, b) => (a.date || '').localeCompare(b.date || '') || (b.qty - a.qty));
  let bal = num(inv.starting);
  const out = [{ key: 'start', date: '', kind: 'Starting count', qty: bal, balance: bal, note: '' }];
  rows.forEach(r => { bal = round(bal + r.qty); out.push({ ...r, balance: bal }); });
  return out;
}

// $ value of an order. Uses the price captured on the order when it was written, so a new
// season's price list doesn't silently re-price last year's orders; falls back to the
// current list price for lines added before prices were captured.
export const linePrice = (order, pid, productsById) => order?.prices?.[pid] != null ? num(order.prices[pid]) : num(productsById[pid]?.price);
export function orderValue(order, productsById) {
  return round(lines(order.products).reduce((s, [pid, q]) => s + q * linePrice(order, pid, productsById), 0));
}

// Pumps / totes out on farms. Equipment doesn't reset at year end, so this is all-time.
export function equipmentSummary(deliveries, today) {
  const map = {};
  deliveries.forEach(d => {
    const c = d.customer || '—';
    if (!map[c]) map[c] = { customer: c, pumpsOut: 0, pumpsReturned: 0, totesOut: 0, totesReturned: 0, lastOut: '', overdue: 0 };
    const m = map[c];
    m.pumpsOut += num(d.pumpsOut); m.pumpsReturned += num(d.pumpsReturnedQty);
    m.totesOut += num(d.totes); m.totesReturned += num(d.totesReturnedQty);
    if (num(d.pumpsOut) > 0 && (!m.lastOut || (d.date || '') > m.lastOut)) m.lastOut = d.date || '';
    if (num(d.pumpsOut) > num(d.pumpsReturnedQty) && d.pumpsReturnDate && d.pumpsReturnDate < today) m.overdue += 1;
  });
  const rows = Object.values(map).map(r => ({ ...r, pumpsHeld: r.pumpsOut - r.pumpsReturned, totesHeld: r.totesOut - r.totesReturned }))
    .filter(r => r.pumpsOut > 0 || r.totesOut > 0);
  const t = rows.reduce((a, r) => ({ out: a.out + r.pumpsOut, back: a.back + r.pumpsReturned, totesOut: a.totesOut + r.totesOut, totesBack: a.totesBack + r.totesReturned, overdue: a.overdue + r.overdue }), { out: 0, back: 0, totesOut: 0, totesBack: 0, overdue: 0 });
  return {
    rows,
    byCustomer: Object.fromEntries(rows.map(r => [r.customer, r])),
    summary: { ...t, held: t.out - t.back, totesHeld: t.totesOut - t.totesBack, customersHolding: rows.filter(r => r.pumpsHeld > 0).length }
  };
}
