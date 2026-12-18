import React, { createContext, useContext, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { migrate, EMPTY_DATA } from './lib/migrate.js';
import { buildLedger, equipmentSummary, orderValue } from './lib/ledger.js';
import { SyncEngine } from './lib/sync.js';
import { uid, num, today, getFiscalYear, getAvailableYears, productDisplayName, byName, lines, round } from './lib/util.js';

export const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);

const LOCAL_KEY = 'qat_data_v7';
const LEGACY_KEY = 'quantumag_data';

function loadLocal(mode) {
  try {
    const v7 = localStorage.getItem(LOCAL_KEY);
    if (v7) return migrate(JSON.parse(v7));
    // Local/preview mode only: adopt a v6 browser copy so nothing typed there is lost.
    // With a server configured, the server is the source of truth instead.
    if (mode === 'local') { const v6 = localStorage.getItem(LEGACY_KEY); if (v6) return migrate(JSON.parse(v6)); }
  } catch (e) { console.warn('Local data unreadable, starting clean', e); }
  return migrate(EMPTY_DATA());
}

// Recompute an order's status from what has actually been delivered, but only move it
// along the delivery axis — never overwrite statuses like "Waiting on Check".
function deliveryStatus(order, deliveredMap) {
  const ls = lines(order.products);
  if (!ls.length) return order.status;
  const any = ls.some(([pid]) => num(deliveredMap[pid]) > 0);
  const all = ls.every(([pid, q]) => num(deliveredMap[pid]) >= q);
  if (all) return order.status === 'waiting' ? 'waiting' : 'paid';
  if (any) return order.status === 'waiting' ? 'waiting' : 'partial-deliver';
  return ['paid', 'partial-deliver'].includes(order.status) ? 'pending' : order.status;
}
function restatusOrders(d, orderIds) {
  const ids = new Set(orderIds);
  const del = {};
  d.deliveries.forEach(x => { if (ids.has(x.orderId)) { del[x.orderId] = del[x.orderId] || {}; lines(x.products).forEach(([p, q]) => { del[x.orderId][p] = num(del[x.orderId][p]) + q; }); } });
  return { ...d, orders: d.orders.map(o => ids.has(o.id) ? { ...o, status: deliveryStatus(o, del[o.id] || {}) } : o) };
}

export function AppProvider({ backend, user, profile, children }) {
  const mode = backend?.kind === 'neon' ? 'neon' : 'local';
  const [data, setDataRaw] = useState(() => loadLocal(mode));
  const dataRef = useRef(data);
  const [toast, setToast] = useState(null);
  const [sync, setSync] = useState({ status: mode === 'neon' ? 'syncing' : 'local', pending: 0 });
  const engineRef = useRef(null);
  const toastTimer = useRef(null);

  const showToast = useCallback((msg, opts = {}) => {
    clearTimeout(toastTimer.current);
    setToast({ msg, ...opts, key: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), opts.undo ? 7000 : 3200);
  }, []);

  // dataRef is the single source of truth and is updated EAGERLY; React state mirrors it.
  // (v7.0 updated it inside React's lazy updater, so the sync engine — which pushes right
  // after applying a pull — read the pre-pull data and briefly re-uploaded stale values.)
  const setData = useCallback(updater => {
    const n = typeof updater === 'function' ? updater(dataRef.current) : updater;
    if (n === dataRef.current) return;
    dataRef.current = n;
    setDataRaw(n);
  }, []);

  // Persist locally on every change; tell the sync engine something changed.
  useEffect(() => {
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(data)); } catch (e) { console.warn('localStorage full', e); }
    engineRef.current?.notifyLocalChange();
  }, [data]);

  useEffect(() => {
    if (mode !== 'neon') return;
    const eng = new SyncEngine({
      backend, getData: () => dataRef.current,
      setData: f => setData(d => migrate(typeof f === 'function' ? f(d) : f)),
      onStatus: s => setSync(s), onNotice: n => showToast(n)
    });
    engineRef.current = eng;
    eng.start();
    return () => { eng.stop(); engineRef.current = null; };
  }, [backend, mode]);

  // ── year ──
  const fyStart = data.settings.fiscalYearStart, fyLabel = data.settings.fiscalYearLabel;
  const currentYear = getFiscalYear(today(), fyStart, fyLabel);
  const availableYears = useMemo(() => getAvailableYears(data.orders, fyStart, fyLabel), [data.orders, fyStart, fyLabel]);
  const archivedYears = data.settings.archivedYears || [];
  const visibleYears = availableYears.filter(y => !archivedYears.includes(y));
  const [activeYear, setActiveYear] = useState(() => {
    // Right after a fiscal-year rollover the new year is empty. Open on the most recent
    // year that has orders so the app doesn't look wiped; the selector switches freely.
    const archived = data.settings.archivedYears || [];
    const ys = getAvailableYears(data.orders, fyStart, fyLabel).filter(y => !archived.includes(y));
    const cur = getFiscalYear(today(), fyStart, fyLabel);
    return data.orders.some(o => getFiscalYear(o.date, fyStart, fyLabel) === cur) ? cur : (ys.find(y => data.orders.some(o => getFiscalYear(o.date, fyStart, fyLabel) === y)) || cur);
  });
  const activeYearRef = useRef(activeYear); activeYearRef.current = activeYear;
  const yearOf = useCallback(d => getFiscalYear(d, fyStart, fyLabel), [fyStart, fyLabel]);
  const inYear = useCallback(o => activeYear === 'all' || [activeYear, 'Undated'].includes(yearOf(o.date)), [activeYear, yearOf]);
  const yearOrders = useMemo(() => data.orders.filter(inYear), [data.orders, inYear]);

  // ── derived ──
  const productsById = useMemo(() => Object.fromEntries(data.products.map(p => [p.id, p])), [data.products]);
  const productsAZ = useMemo(() => [...data.products].sort((a, b) => byName(productDisplayName(a), productDisplayName(b))), [data.products]);
  const customersAZ = useMemo(() => [...data.customers].sort(byName), [data.customers]);
  const ledger = useMemo(() => buildLedger(data, { activeYear: activeYear === 'all' ? '__all__' : activeYear, fyStart, fyLabel }), [data, activeYear, fyStart, fyLabel]);
  const equipment = useMemo(() => equipmentSummary(data.deliveries, today()), [data.deliveries]);
  const valueOf = useCallback(o => orderValue(o, productsById), [productsById]);
  const userName = profile?.display_name || data.settings.userEmails?.[user?.email?.toLowerCase()] || (user?.email ? '' : data.settings.users[0]) || '';

  // ── actions ──
  const A = useMemo(() => {
    const patchArr = (coll, id, patch) => setData(d => ({ ...d, [coll]: d[coll].map(x => x.id === id ? { ...x, ...(typeof patch === 'function' ? patch(x) : patch) } : x) }));
    const ensureCustomer = (d, name) => !name || d.customers.includes(name) ? d : { ...d, customers: [...d.customers, name] };
    // Remove a record and offer Undo that puts back exactly what was removed.
    const removeWithUndo = (coll, id, label, after) => {
      const item = dataRef.current[coll].find(x => x.id === id);
      if (!item) return;
      setData(d => { let n = { ...d, [coll]: d[coll].filter(x => x.id !== id) }; return after ? after(n, item) : n; });
      showToast(label + ' deleted', { undo: () => setData(d => { let n = { ...d, [coll]: [...d[coll], item] }; return after ? after(n, item) : n; }) });
    };
    return {
      setData,
      addOrder: o => {
        const id = uid(); setData(d => ensureCustomer({ ...d, orders: [...d.orders, { ...o, id, createdAt: new Date().toISOString(), createdBy: userName || undefined }] }, o.customer));
        // A new order dated in a different fiscal year than the one on screen would seem to vanish — follow it.
        const y = getFiscalYear(o.date, dataRef.current.settings.fiscalYearStart, dataRef.current.settings.fiscalYearLabel);
        const cur = activeYearRef.current; const moved = cur !== 'all' && y !== 'Undated' && cur !== y; if (moved) setActiveYear(y);
        showToast(moved ? `Order created — switched to FY ${y}` : 'Order created'); return id;
      },
      updateOrder: (id, patch) => patchArr('orders', id, patch),
      deleteOrder: id => removeWithUndo('orders', id, 'Order'),
      bulkUpdateOrders: (ids, patch, label) => {
        const set = new Set(ids);
        setData(d => ({ ...d, orders: d.orders.map(o => set.has(o.id) ? { ...o, ...patch } : o) }));
        showToast(`${ids.length} order${ids.length !== 1 ? 's' : ''} ${label || 'updated'}`);
      },

      // Records one or more delivery rows (one per order) + the printed ticket, and
      // moves each touched order's status, all in ONE state update → one sync push.
      recordDelivery: ({ rows, orderPatches = {}, ticket }) => {
        const ticketId = uid();
        const created = rows.map(r => ({ ...r, id: uid(), ticketId, createdAt: new Date().toISOString() }));
        setData(d => {
          let n = { ...d, deliveries: [...d.deliveries, ...created], deliveryTickets: [...d.deliveryTickets, { ...ticket, id: ticketId, deliveryIds: created.map(x => x.id), savedAt: today() }] };
          n.orders = n.orders.map(o => orderPatches[o.id] ? { ...o, ...orderPatches[o.id] } : o);
          return restatusOrders(n, created.map(x => x.orderId));
        });
        return { ticketId, deliveryIds: created.map(x => x.id) };
      },
      updateDelivery: (id, patch) => setData(d => {
        const n = { ...d, deliveries: d.deliveries.map(x => x.id === id ? { ...x, ...patch, editedAt: new Date().toISOString() } : x) };
        const dl = n.deliveries.find(x => x.id === id);
        // Keep the linked ticket's printed totals in step with its delivery rows.
        if (dl?.ticketId) {
          const sibs = n.deliveries.filter(x => x.ticketId === dl.ticketId);
          const prods = {}; sibs.forEach(s => lines(s.products).forEach(([p, q]) => { prods[p] = round(num(prods[p]) + q); }));
          n.deliveryTickets = n.deliveryTickets.map(t => t.id === dl.ticketId ? { ...t, products: prods, productCount: Object.keys(prods).length, notes: dl.notes ?? t.notes, date: dl.date || t.date } : t);
        }
        return restatusOrders(n, [dl?.orderId]);
      }),
      deleteDelivery: id => removeWithUndo('deliveries', id, 'Delivery', (n, item) => restatusOrders(n, [item.orderId])),
      returnEquipment: (id, kind, qty) => patchArr('deliveries', id, dl => {
        if (kind === 'pumps') { const q = Math.min(num(dl.pumpsOut), num(dl.pumpsReturnedQty) + num(qty)); return { pumpsReturnedQty: q, pumpsReturned: q >= num(dl.pumpsOut), pumpsReturnedDate: today() }; }
        const q = Math.min(num(dl.totes), num(dl.totesReturnedQty) + num(qty)); return { totesReturnedQty: q, totesReturned: q >= num(dl.totes), totesReturnedDate: today() };
      }),

      addReturn: r => { const id = uid(); setData(d => ensureCustomer({ ...d, returns: [...d.returns, { ...r, id, createdAt: today() }] }, r.customer)); showToast('Return recorded — stock credited'); return id; },
      updateReturn: (id, patch) => patchArr('returns', id, patch),
      deleteReturn: id => removeWithUndo('returns', id, 'Return'),

      // Stock receipts / adjustments. entries: [{pid, qty, date, note, type}]
      addStock: entries => {
        setData(d => {
          const inv = { ...d.inventory };
          entries.forEach(e => {
            const cur = inv[e.pid] || { starting: 0, additions: [] };
            inv[e.pid] = { ...cur, additions: [...(cur.additions || []), { id: uid(), date: e.date, qty: num(e.qty), note: e.note || '', type: e.type || 'receipt', by: userName || undefined }] };
          });
          return { ...d, inventory: inv };
        });
        showToast(`Stock updated for ${entries.length} product${entries.length !== 1 ? 's' : ''}`);
      },
      setInventory: (pid, inv) => setData(d => ({ ...d, inventory: { ...d.inventory, [pid]: inv } })),

      // ── purchase orders (stock you order from BW) ──
      savePO: po => {
        const d0 = dataRef.current;
        if (po.id && d0.purchaseOrders.some(x => x.id === po.id)) { setData(d => ({ ...d, purchaseOrders: d.purchaseOrders.map(x => x.id === po.id ? { ...x, ...po } : x) })); showToast('Purchase order saved'); return po.id; }
        const fy = getFiscalYear(po.date || today(), d0.settings.fiscalYearStart, d0.settings.fiscalYearLabel);
        const seq = d0.purchaseOrders.filter(x => (x.number || '').startsWith('PO-' + fy)).length + 1;
        const rec = { ...po, id: uid(), number: po.number || `PO-${fy}-${String(seq).padStart(3, '0')}`, createdAt: new Date().toISOString(), createdBy: userName || undefined };
        setData(d => ({ ...d, purchaseOrders: [...d.purchaseOrders, rec] }));
        showToast(rec.number + ' created — on order until received'); return rec.id;
      },
      deletePO: id => removeWithUndo('purchaseOrders', id, 'Purchase order'),
      // Receiving writes ordinary stock receipts tagged with the PO, so On Hand / Available
      // move exactly as if received by hand, and the PO's status follows automatically.
      receivePO: (po, qtys, date, note) => {
        const entries = Object.entries(qtys).filter(([, q]) => num(q) > 0);
        if (!entries.length) return;
        setData(d => {
          const inv = { ...d.inventory };
          entries.forEach(([pid, q]) => {
            const cur = inv[pid] || { starting: 0, additions: [] };
            inv[pid] = { ...cur, additions: [...(cur.additions || []), { id: uid(), date, qty: round(num(q)), type: 'receipt', poId: po.id, note: [po.number, note].filter(Boolean).join(' — '), by: userName || undefined }] };
          });
          return { ...d, inventory: inv };
        });
        showToast(`Received ${entries.length} product${entries.length !== 1 ? 's' : ''} on ${po.number} — now in stock`);
      },

      addCustomer: (name, meta) => { const n = name.trim(); if (!n) return; setData(d => ({ ...ensureCustomer(d, n), customerMeta: meta ? { ...d.customerMeta, [n]: { ...(d.customerMeta[n] || {}), ...meta } } : d.customerMeta })); showToast('Customer added'); },
      setCustomerMeta: (name, meta) => setData(d => ({ ...d, customerMeta: { ...d.customerMeta, [name]: { ...(d.customerMeta[name] || {}), ...meta } } })),
      renameCustomer: (oldName, newName) => setData(d => {
        const r = x => x.customer === oldName ? { ...x, customer: newName } : x;
        const meta = { ...d.customerMeta }; if (meta[oldName]) { meta[newName] = meta[oldName]; delete meta[oldName]; }
        return { ...d, customers: d.customers.map(c => c === oldName ? newName : c), orders: d.orders.map(r), deliveries: d.deliveries.map(r), deliveryTickets: d.deliveryTickets.map(r), returns: d.returns.map(r),
          customerGroups: d.customerGroups.map(g => ({ ...g, members: g.members.map(m => m === oldName ? newName : m) })), customerMeta: meta };
      }),
      deleteCustomer: name => setData(d => { const meta = { ...d.customerMeta }; delete meta[name]; return { ...d, customers: d.customers.filter(c => c !== name), customerMeta: meta, customerGroups: d.customerGroups.map(g => ({ ...g, members: g.members.filter(m => m !== name) })) }; }),

      saveGroup: g => setData(d => g.id && d.customerGroups.some(x => x.id === g.id) ? { ...d, customerGroups: d.customerGroups.map(x => x.id === g.id ? g : x) } : { ...d, customerGroups: [...d.customerGroups, { ...g, id: g.id || 'g-' + uid() }] }),
      deleteGroup: id => removeWithUndo('customerGroups', id, 'Group'),

      saveProduct: p => setData(d => d.products.some(x => x.id === p.id) ? { ...d, products: d.products.map(x => x.id === p.id ? { ...x, ...p } : x) } : { ...d, products: [...d.products, p] }),
      deleteProduct: id => removeWithUndo('products', id, 'Product'),

      updateSettings: s => setData(d => ({ ...d, settings: { ...d.settings, ...s } })),

      // Photos: image data stays on the device that took it AND goes to the
      // attachments table, so other devices can load it on demand.
      uploadAttachment: async (att, deliveryId) => {
        if (mode !== 'neon' || att.type !== 'photo' || !att.data) return false;
        try { await backend.putAttachment({ id: att.id, deliveryId, type: att.type, mime: 'image/jpeg', data: att.data }); return true; } catch (e) { console.warn('photo upload failed', e); return false; }
      },
      loadAttachment: async id => { if (mode !== 'neon') return null; try { return (await backend.getAttachment(id))?.data || null; } catch { return null; } },
      history: async () => mode === 'neon' ? backend.history(150) : [],

      exportData: () => {
        const blob = new Blob([JSON.stringify(dataRef.current, null, 2)], { type: 'application/json' });
        const u = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = u; a.download = 'quantum-ag-backup-' + today() + '.json'; a.click(); URL.revokeObjectURL(u);
        showToast('Backup downloaded');
      },
      importData: json => {
        try {
          const parsed = JSON.parse(json);
          // Accept a v6/v7 app export, or the raw Supabase export wrapper from Nov 2026.
          const raw = parsed?.app_data_row?.data || parsed;
          setData(migrate(raw)); showToast('Data imported');
        } catch (e) { showToast('That file isn\'t a valid backup'); }
      },
      syncNow: () => engineRef.current?.sync(),
      resetSyncCache: () => { engineRef.current?.reset(); location.reload(); }
    };
  }, [setData, showToast, userName, backend, mode]);

  const value = {
    data, ...A, mode, backend, user, profile, userName, sync, toast, setToast, showToast,
    productsById, productsAZ, customersAZ, ledger, equipment, valueOf,
    activeYear, setActiveYear, currentYear, availableYears, visibleYears, archivedYears, yearOrders, yearOf, inYear, fyStart, fyLabel
  };
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
