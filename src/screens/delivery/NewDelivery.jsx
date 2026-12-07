import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useApp } from '../../state.jsx';
import { Modal, Icon, Combo, QtyInput, ProductLines, SignaturePad, StatusBadge, Empty } from '../../ui/kit.jsx';
import { fmt, fmtDate, num, today, uid, lines, productDisplayName, round, byName } from '../../lib/util.js';
import { TicketModal } from './Ticket.jsx';
import { PhotoCapture } from './Photos.jsx';

// ══════════════════════════════════════════════════════════════════════════
// NEW DELIVERY
// One flow for every case: pick a customer (or group) → every open order is listed and
// pre-checked → adjust "Deliver now" → sign → ticket. Covers request #2 (from an order),
// #3 (several orders for one customer, over-delivery flagged), #7 notes, #8 extra
// products, #9 drawn signatures + delivered-by user.
// ══════════════════════════════════════════════════════════════════════════
export function NewDeliveryModal({ onClose, presetOrderId, presetOrderIds, presetCustomer }) {
  const app = useApp();
  const { data, ledger, productsAZ, productsById, customersAZ, recordDelivery, uploadAttachment, updateDelivery, showToast, userName } = app;
  const preset = useMemo(() => (presetOrderIds || (presetOrderId ? [presetOrderId] : [])).map(id => data.orders.find(o => o.id === id)).filter(Boolean), []);
  const presetCustomers = [...new Set(preset.map(o => o.customer))];
  const presetGroup = presetCustomers.length > 1 ? data.customerGroups.find(g => presetCustomers.every(c => g.members.includes(c))) : null;

  const [mode, setMode] = useState(presetGroup ? 'group' : 'customer');
  const [customer, setCustomer] = useState(presetCustomers.length === 1 ? presetCustomers[0] : (presetCustomer || ''));
  const [groupId, setGroupId] = useState(presetGroup?.id || '');
  const [sel, setSel] = useState(() => preset.map(o => o.id));
  const [qty, setQty] = useState({});
  const [inc, setInc] = useState({});
  const [overAction, setOverAction] = useState({});      // pid → 'flag' | 'add'
  const [extras, setExtras] = useState({});
  const [showExtras, setShowExtras] = useState(false);
  const [date, setDate] = useState(today());
  const [notes, setNotes] = useState('');
  const users = data.settings.users || [];
  const [deliveredBy, setDeliveredBy] = useState(users.includes(userName) ? userName : (users[0] || ''));
  const [driverSig, setDriverSig] = useState('');
  const [customerSig, setCustomerSig] = useState('');
  const [customerSigName, setCustomerSigName] = useState('');
  const [pumpsOut, setPumpsOut] = useState(0);
  const [pumpsReturnDate, setPumpsReturnDate] = useState('');
  const [totes, setTotes] = useState(0);
  const [attachments, setAttachments] = useState([]);
  const [ticketId, setTicketId] = useState(null);
  const [err, setErr] = useState(null);

  const openOrders = useMemo(() => data.orders.filter(o => lines(o.products).length && !ledger.isFullyDelivered(o.id)), [data.orders, ledger]);
  const customersWithOpen = useMemo(() => { const c = {}; openOrders.forEach(o => { c[o.customer] = (c[o.customer] || 0) + 1; }); return c; }, [openOrders]);
  const custList = useMemo(() => [...customersAZ].sort((a, b) => (customersWithOpen[b] ? 1 : 0) - (customersWithOpen[a] ? 1 : 0) || byName(a, b)), [customersAZ, customersWithOpen]);
  const group = data.customerGroups.find(g => g.id === groupId);
  const candidates = useMemo(() => {
    const keep = new Set(preset.map(o => o.id));
    const pool = data.orders.filter(o => lines(o.products).length && (!ledger.isFullyDelivered(o.id) || keep.has(o.id)));
    if (mode === 'group') return group ? pool.filter(o => group.members.includes(o.customer)) : [];
    return customer ? pool.filter(o => o.customer === customer) : [];
  }, [mode, customer, group, data.orders, ledger]);

  // Picking a customer/group pre-checks all of their open orders (unless we came from specific orders).
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current && preset.length) { firstRun.current = false; return; }
    firstRun.current = false;
    setSel(candidates.map(o => o.id));
  }, [customer, groupId, mode]);

  const active = useMemo(() => candidates.filter(o => sel.includes(o.id)).sort((a, b) => (a.date || '').localeCompare(b.date || '')), [candidates, sel]);

  const rowsByPid = useMemo(() => {
    const acc = {};
    active.forEach(o => {
      const del = ledger.orderDelivered(o.id);
      lines(o.products).forEach(([pid, q]) => { acc[pid] = acc[pid] || { pid, ordered: 0, delivered: 0 }; acc[pid].ordered += q; acc[pid].delivered += num(del[pid]); });
    });
    return Object.values(acc).map(l => ({ ...l, remaining: round(l.ordered - l.delivered) }))
      .sort((a, b) => productDisplayName(productsById[a.pid]).localeCompare(productDisplayName(productsById[b.pid])));
  }, [active, ledger, productsById]);

  const seedKey = active.map(o => o.id).join('|');
  useEffect(() => {
    const q = {}, i = {};
    rowsByPid.forEach(l => { q[l.pid] = Math.max(0, l.remaining); i[l.pid] = l.remaining > 0; });
    setQty(q); setInc(i);
  }, [seedKey]);

  const over = rowsByPid.filter(l => inc[l.pid] && num(qty[l.pid]) > Math.max(0, l.remaining)).map(l => ({ ...l, over: round(num(qty[l.pid]) - Math.max(0, l.remaining)) }));
  const extraLines = Object.entries(extras).filter(([, q]) => num(q) > 0);
  const totalUnits = rowsByPid.reduce((s, l) => s + (inc[l.pid] ? num(qty[l.pid]) : 0), 0) + extraLines.reduce((s, [, q]) => s + num(q), 0);

  // Spread each entered quantity across the covered orders, oldest first, up to each
  // order's remaining. Surplus goes on the newest order: either flagged as an
  // over-delivery, or (if chosen) added to that order's quantity so it gets invoiced.
  const allocate = () => {
    const per = {}; active.forEach(o => { per[o.id] = {}; });
    const overage = {}; const addToOrder = {};
    rowsByPid.forEach(l => {
      if (!inc[l.pid]) return;
      let give = num(qty[l.pid]); if (give <= 0) return;
      active.forEach(o => {
        if (give <= 0) return;
        const rem = Math.max(0, num(o.products?.[l.pid]) - num(ledger.orderDelivered(o.id)[l.pid]));
        const g = Math.min(rem, give); if (g > 0) { per[o.id][l.pid] = round(num(per[o.id][l.pid]) + g); give = round(give - g); }
      });
      if (give > 0) {
        const last = [...active].reverse().find(o => num(o.products?.[l.pid]) > 0) || active[active.length - 1];
        per[last.id][l.pid] = round(num(per[last.id][l.pid]) + give);
        if (overAction[l.pid] === 'add') { addToOrder[last.id] = addToOrder[last.id] || {}; addToOrder[last.id][l.pid] = give; }
        else overage[l.pid] = give;
      }
    });
    // Extras (not on any order) ride on the oldest order and are written onto it.
    const target = active[0];
    extraLines.forEach(([pid, q]) => { per[target.id][pid] = round(num(per[target.id][pid]) + num(q)); addToOrder[target.id] = addToOrder[target.id] || {}; addToOrder[target.id][pid] = round(num(addToOrder[target.id][pid]) + num(q)); });
    return { per, overage, addToOrder };
  };

  const save = async () => {
    setErr(null);
    if (!active.length) return setErr('Pick at least one order to deliver against.');
    if (totalUnits <= 0 && !num(pumpsOut) && !num(totes)) return setErr('Nothing to deliver — enter a quantity, pumps or totes.');
    const { per, overage, addToOrder } = allocate();
    const sig = { deliveredBy, driverSig: driverSig || undefined, customerSig: customerSig || undefined, customerSigName: customerSigName.trim() || undefined, signedAt: (driverSig || customerSig) ? new Date().toISOString() : undefined };
    const atts = attachments.map(a => ({ ...a, id: a.id || uid() }));
    const first = active[0];
    const rows = []; const orderPatches = {}; const ticketProducts = {};
    active.forEach(o => {
      const prods = per[o.id];
      const isFirst = o.id === first.id;
      if (!Object.keys(prods).length && !isFirst) return;
      Object.entries(prods).forEach(([p, q]) => { ticketProducts[p] = round(num(ticketProducts[p]) + q); });
      rows.push({
        customer: o.customer, orderId: o.id, groupName: mode === 'group' ? group?.name : undefined, date, products: prods, notes: notes.trim() || undefined,
        deliveryNum: ledger.deliveryCount(o.id) + 1, ...sig,
        overage: isFirst && Object.keys(overage).length ? overage : undefined,
        // Equipment + photos are recorded once, on the first order, so totals aren't multiplied.
        pumpsOut: isFirst ? num(pumpsOut) : 0, pumpsReturnDate: isFirst ? pumpsReturnDate : '', pumpsReturnedQty: 0, pumpsReturned: false,
        totes: isFirst ? num(totes) : 0, totesReturnedQty: 0, totesReturned: false,
        attachments: isFirst ? atts : []
      });
      if (addToOrder[o.id]) {
        const merged = { ...o.products }; Object.entries(addToOrder[o.id]).forEach(([p, q]) => { merged[p] = round(num(merged[p]) + q); });
        orderPatches[o.id] = { products: merged, invoiced: false };  // more product went on it → needs (re)invoicing
      }
      if (isFirst && Object.keys(overage).length) orderPatches[o.id] = { ...(orderPatches[o.id] || {}), hasOverage: true };
    });
    const label = mode === 'group' ? `${group?.name} (Group)` : first.customer;
    const res = recordDelivery({ rows, orderPatches, ticket: {
      customer: label, date, products: ticketProducts, productCount: Object.keys(ticketProducts).length, pumpsOut: num(pumpsOut), pumpsReturnDate, totes: num(totes),
      notes: notes.trim() || undefined, ...sig, orderIds: active.map(o => o.id), overage: Object.keys(overage).length ? overage : undefined, attachments: atts
    } });
    showToast(Object.keys(overage).length ? 'Delivery recorded — over-delivery flagged on the Dashboard' : `Delivery recorded${active.length > 1 ? ' across ' + active.length + ' orders' : ''}`);
    setTicketId(res.ticketId);
    // Photos go to the server in the background; the record is marked once each lands.
    const firstDeliveryId = res.deliveryIds[0];
    const okIds = [];
    for (const a of atts) if (await uploadAttachment(a, firstDeliveryId)) okIds.push(a.id);
    if (okIds.length) updateDelivery(firstDeliveryId, { attachments: atts.map(a => okIds.includes(a.id) ? { ...a, synced: true } : a) });
  };

  if (ticketId) return <TicketModal ticketId={ticketId} onClose={onClose} justSaved />;

  const custOpen = c => customersWithOpen[c] ? `${customersWithOpen[c]} open` : '';
  return <Modal size="wide" title="New delivery" onClose={onClose}
    footer={<>
      <span className="small muted grow">{active.length ? `${active.length} order${active.length > 1 ? 's' : ''} · ${fmt(totalUnits)} units` : ''}</span>
      <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
      <button className={'btn ' + (over.some(l => overAction[l.pid] !== 'add') ? 'btn-danger' : 'btn-success')} disabled={!active.length} onClick={save}>
        <Icon name="truck" size={15} />{over.some(l => overAction[l.pid] !== 'add') ? 'Record (with overage)' : 'Record delivery'}</button>
    </>}>

    {/* 1 — WHO */}
    <div className="row wrap" style={{ marginBottom: 12, gap: 12 }}>
      <div className="seg"><button className={mode === 'customer' ? 'on' : ''} onClick={() => { setMode('customer'); setGroupId(''); }}>Customer</button><button className={mode === 'group' ? 'on' : ''} onClick={() => { setMode('group'); setCustomer(''); }}>Group</button></div>
      <div className="form-group" style={{ margin: 0, width: 170 }}><input type="date" value={date} onChange={e => setDate(e.target.value)} aria-label="Delivery date" /></div>
    </div>
    {mode === 'customer'
      ? (customer ? <div className="row" style={{ marginBottom: 10 }}><b style={{ fontSize: 16 }}>{customer}</b><button className="btn-link small" onClick={() => setCustomer('')}>change</button></div>
        : <div className="form-group"><Combo items={custList} placeholder="Customer — type to search" autoFocus renderMeta={custOpen} onPick={setCustomer} /></div>)
      : <div className="form-group"><select value={groupId} onChange={e => setGroupId(e.target.value)}><option value="">Select a group…</option>{data.customerGroups.map(g => <option key={g.id} value={g.id}>{g.name} — {g.members.join(', ')}</option>)}</select></div>}

    {(customer || group) && <>
      <div className="label">Orders on this delivery</div>
      {candidates.length === 0 ? <div className="note warn" style={{ marginBottom: 12 }}>No open orders for {customer || group?.name}. Create the order first, then deliver against it.</div> :
        <div className="pick-list" style={{ marginBottom: 14 }}>{[...candidates].sort((a, b) => (a.date || '').localeCompare(b.date || '')).map(o => {
          const owed = ledger.orderOwedFor(o.id); const on = sel.includes(o.id);
          return <label key={o.id} className={'pick' + (on ? ' on' : '')}>
            <input type="checkbox" checked={on} onChange={() => setSel(s => on ? s.filter(x => x !== o.id) : [...s, o.id])} />
            <div className="grow"><b>{mode === 'group' ? o.customer + ' · ' : ''}{fmtDate(o.date)}</b><div className="tiny muted">{Object.keys(owed).length} product{Object.keys(owed).length !== 1 ? 's' : ''} still owed{ledger.deliveryCount(o.id) ? ` · ${ledger.deliveryCount(o.id)} earlier deliver${ledger.deliveryCount(o.id) > 1 ? 'ies' : 'y'}` : ''}</div></div>
            <StatusBadge value={o.status} />
          </label>;
        })}</div>}
    </>}

    {/* 2 — WHAT */}
    {active.length > 0 && <>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        <span className="label" style={{ margin: 0 }}>Products</span>
        <div className="row"><button className="btn-link small" onClick={() => { const q = {}, i = {}; rowsByPid.forEach(l => { q[l.pid] = Math.max(0, l.remaining); i[l.pid] = l.remaining > 0; }); setQty(q); setInc(i); }}>Fill remaining</button>
          <span className="faint">·</span><button className="btn-link small" onClick={() => setInc({})}>Clear</button></div>
      </div>
      <div className="line-list">
        {rowsByPid.map(l => { const on = !!inc[l.pid]; const ov = on ? round(num(qty[l.pid]) - Math.max(0, l.remaining)) : 0;
          return <div key={l.pid} className="line" style={{ opacity: on ? 1 : .55, flexWrap: 'wrap' }}>
            <input type="checkbox" checked={on} onChange={() => setInc(x => ({ ...x, [l.pid]: !on }))} aria-label={'Include ' + productDisplayName(productsById[l.pid])} />
            <div className="name"><div className="ellipsis">{productDisplayName(productsById[l.pid] || { name: l.pid })}</div>
              <div className="sub">ordered {fmt(l.ordered)}{l.delivered > 0 && <> · <span style={{ color: 'var(--primary)' }}>{fmt(l.delivered)} delivered</span></>} · <b style={{ color: l.remaining > 0 ? 'var(--warning)' : 'var(--success)' }}>{fmt(Math.max(0, l.remaining))} left</b></div></div>
            <QtyInput value={on ? qty[l.pid] : ''} disabled={!on} className={'qty' + (ov > 0 ? ' over' : '')} onChange={v => setQty(x => ({ ...x, [l.pid]: v }))} />
            {ov > 0 && <div style={{ flexBasis: '100%', paddingLeft: 32 }} className="small">
              <span style={{ color: 'var(--danger)', fontWeight: 600 }}>+{fmt(ov)} over ordered.</span>{' '}
              <label className="check" style={{ marginLeft: 6 }}><input type="radio" checked={overAction[l.pid] !== 'add'} onChange={() => setOverAction(x => ({ ...x, [l.pid]: 'flag' }))} />Flag — weigh back or invoice later</label>{' '}
              <label className="check" style={{ marginLeft: 10 }}><input type="radio" checked={overAction[l.pid] === 'add'} onChange={() => setOverAction(x => ({ ...x, [l.pid]: 'add' }))} />Add to order & invoice</label>
            </div>}
          </div>; })}
      </div>

      {/* item 8 — products not on the order */}
      <div style={{ marginTop: 10 }}>
        {!showExtras && !extraLines.length ? <button className="btn btn-sm btn-secondary" onClick={() => setShowExtras(true)}><Icon name="plus" size={14} />Add a product that's not on the order</button>
          : <div className="card pad" style={{ background: '#f8fafc', boxShadow: 'none' }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}><span className="label" style={{ margin: 0 }}>Extra products</span><span className="tiny muted">Added to the order so it gets invoiced</span></div>
            <ProductLines products={productsAZ.filter(p => !rowsByPid.some(l => l.pid === p.id))} value={extras} onChange={setExtras} autoFocusPicker={showExtras && !extraLines.length}
              meta={p => `${fmt(ledger.byProduct[p.id]?.onHand ?? 0)} on hand`} />
          </div>}
      </div>

      {/* 3 — EQUIPMENT & NOTES */}
      <div className="grid3" style={{ marginTop: 16 }}>
        <div className="form-group"><label>Pumps out</label><QtyInput className="" value={pumpsOut} onChange={setPumpsOut} /></div>
        <div className="form-group"><label>Pumps due back</label><input type="date" value={pumpsReturnDate} onChange={e => setPumpsReturnDate(e.target.value)} /></div>
        <div className="form-group"><label>Totes out</label><QtyInput className="" value={totes} onChange={setTotes} /></div>
      </div>
      <div className="form-group"><label>Notes — printed on the ticket</label>
        <textarea rows="2" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Left in west shed, gate code 4412, call before next delivery…" /></div>

      {/* 4 — SIGN */}
      <div className="card pad" style={{ background: '#f8fafc', boxShadow: 'none' }}>
        <div className="row wrap" style={{ marginBottom: 10 }}>
          <span className="label" style={{ margin: 0 }}><Icon name="pen" size={13} /> Signatures</span>
          <div className="row grow" style={{ justifyContent: 'flex-end' }}><span className="small muted">Delivered by</span>
            <select value={deliveredBy} onChange={e => setDeliveredBy(e.target.value)} style={{ width: 'auto' }}>{!users.includes(deliveredBy) && <option value={deliveredBy}>{deliveredBy || '— select —'}</option>}{users.map(u => <option key={u} value={u}>{u}</option>)}</select></div>
        </div>
        <div className="grid2">
          <SignaturePad label={'Driver' + (deliveredBy ? ' — ' + deliveredBy : '')} value={driverSig} onChange={setDriverSig} />
          <div><SignaturePad label="Customer" value={customerSig} onChange={setCustomerSig} />
            <input style={{ marginTop: 6 }} value={customerSigName} onChange={e => setCustomerSigName(e.target.value)} placeholder="Customer's printed name (optional)" /></div>
        </div>
      </div>

      <PhotoCapture attachments={attachments} setAttachments={setAttachments} />
    </>}
    {err && <div className="note danger" style={{ marginTop: 12 }}>{err}</div>}
  </Modal>;
}
