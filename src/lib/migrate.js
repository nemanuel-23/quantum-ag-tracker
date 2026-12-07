import { DEFAULT_PRODUCTS } from './constants.js';
import { num, slug, uid } from './util.js';

export const EMPTY_DATA = () => ({
  products: DEFAULT_PRODUCTS.map(p => ({ ...p })),
  customers: [],
  inventory: {},
  orders: [],
  customerGroups: [],
  deliveries: [],
  deliveryTickets: [],
  returns: [],
  purchaseOrders: [],
  customerMeta: {},
  settings: {
    fiscalYearStart: { month: 10, day: 1 },
    fiscalYearEnd: { month: 9, day: 30 },
    fiscalYearLabel: 'end',
    archivedYears: [],
    users: ['Nick Emanuel'],
    userEmails: {}
  }
});

// Single source of truth for shape-fixing. Runs on local load, on import, and on every
// remote record applied. Spreads originals first so fields this version doesn't know
// about survive a round trip instead of being silently deleted and re-synced.
export function migrate(raw) {
  const base = EMPTY_DATA();
  const d = raw && typeof raw === 'object' ? { ...raw } : {};
  d.settings = { ...base.settings, ...(d.settings || {}) };
  delete d.settings.supabase; // retired: v7 talks to Neon
  if (!Array.isArray(d.settings.users) || !d.settings.users.length) d.settings.users = ['Nick Emanuel'];
  if (!d.settings.userEmails || typeof d.settings.userEmails !== 'object') d.settings.userEmails = {};
  if (!Array.isArray(d.settings.archivedYears)) d.settings.archivedYears = [];

  if (!Array.isArray(d.products) || !d.products.length) d.products = base.products;
  d.products = d.products.map(p => ({ ...p, packaging: p.packaging ?? (DEFAULT_PRODUCTS.find(x => x.id === p.id)?.packaging || ''), price: num(p.price) }));

  if (!Array.isArray(d.customers)) d.customers = [];
  d.customers = [...new Set(d.customers.filter(Boolean).map(String))];

  for (const k of ['orders', 'deliveries', 'deliveryTickets', 'returns', 'customerGroups', 'purchaseOrders']) if (!Array.isArray(d[k])) d[k] = [];
  if (!d.customerMeta || typeof d.customerMeta !== 'object') d.customerMeta = {};
  if (!d.inventory || typeof d.inventory !== 'object') d.inventory = {};

  // Groups were addressed by array index, which is unsafe once two people can edit at
  // once (deleting group 0 on one phone re-targets an edit to "group 1" on another).
  const seenG = new Set();
  d.customerGroups = d.customerGroups.map(g => {
    let id = g.id || 'g-' + slug(g.name || 'group');
    while (seenG.has(id)) id = id + '-' + uid().slice(-4);
    seenG.add(id);
    return { ...g, id, members: Array.isArray(g.members) ? g.members : [] };
  });

  d.orders = d.orders.map(o => ({ ...o, products: o.products && typeof o.products === 'object' ? o.products : {}, invoiced: !!o.invoiced }));

  // Every stock movement gets a stable id (so one can be corrected/reversed by id)
  // and a type: supplier 'receipt' or manual 'adjustment'.
  Object.keys(d.inventory).forEach(pid => {
    const inv = d.inventory[pid] || {};
    const additions = Array.isArray(inv.additions) ? inv.additions : [];
    d.inventory[pid] = {
      ...inv,
      starting: num(inv.starting),
      additions: additions.map((a, i) => ({
        ...a,
        id: a?.id || `${pid}-${a?.date || 'nodate'}-${i}`,
        type: a?.type || 'receipt',
        qty: num(a?.qty)
      }))
    };
  });

  // Pump/tote returns: legacy boolean → quantity.
  d.deliveries = d.deliveries.map(dl => {
    const out = num(dl.pumpsOut);
    const returned = dl.pumpsReturnedQty !== undefined ? num(dl.pumpsReturnedQty) : (dl.pumpsReturned ? out : 0);
    const totesOut = num(dl.totes);
    const totesBack = dl.totesReturnedQty !== undefined ? num(dl.totesReturnedQty) : (dl.totesReturned ? totesOut : 0);
    return {
      ...dl,
      products: dl.products && typeof dl.products === 'object' ? dl.products : {},
      pumpsOut: out, pumpsReturnedQty: Math.min(returned, out), totes: totesOut, totesReturnedQty: Math.min(totesBack, totesOut),
      pumpsReturned: returned >= out && out > 0, totesReturned: totesBack >= totesOut && totesOut > 0
    };
  });
  d.returns = d.returns.map(r => ({ ...r, products: r.products && typeof r.products === 'object' ? r.products : {} }));
  d.purchaseOrders = d.purchaseOrders.map(po => ({ ...po, products: po.products && typeof po.products === 'object' ? po.products : {} }));

  // Any customer referenced anywhere must exist in the customer list.
  const names = new Set(d.customers);
  [...d.orders, ...d.deliveries, ...d.returns].forEach(x => { if (x.customer && !names.has(x.customer) && !/\((Group|\d+ orders)\)$/.test(x.customer)) { names.add(x.customer); d.customers.push(x.customer); } });
  return d;
}
