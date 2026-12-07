import React, { useState, useMemo } from 'react';
import { useApp } from '../state.jsx';
import { Modal, Icon, Combo, ProductLines, StatusBadge } from '../ui/kit.jsx';
import { STATUS_OPTIONS } from '../lib/constants.js';
import { fmt, num, today, money, productDisplayName, round, fmtDate } from '../lib/util.js';
import { linePrice } from '../lib/ledger.js';

// New / edit order. Products are added by typing — "bio tote" ⏎ jumps straight to the
// quantity box — instead of scrolling a 48-item grid in spreadsheet order.
export function OrderModal({ order, onClose, onDeliver, presetCustomer }) {
  const { customersAZ, productsAZ, productsById, ledger, addOrder, updateOrder, deleteOrder, addCustomer, data } = useApp();
  const isNew = !order;
  const [customer, setCustomer] = useState(order?.customer || presetCustomer || '');
  const [editCustomer, setEditCustomer] = useState(!order?.customer && !presetCustomer);
  const [date, setDate] = useState(order?.date || today());
  const [status, setStatus] = useState(order?.status || 'pending');
  const [invoiced, setInvoiced] = useState(!!order?.invoiced);
  const [notes, setNotes] = useState(order?.notes || '');
  const [closed, setClosed] = useState(!!order?.closed);
  const [products, setProducts] = useState(() => ({ ...(order?.products || {}) }));
  const [err, setErr] = useState(null);
  const delivered = order ? ledger.orderDelivered(order.id) : {};

  const clean = useMemo(() => Object.fromEntries(Object.entries(products).filter(([, q]) => num(q) > 0).map(([p, q]) => [p, num(q)])), [products]);
  // Lines already on the order keep the price they were sold at; new lines take today's list price.
  const priceOf = pid => order && num(order.products?.[pid]) > 0 ? linePrice(order, pid, productsById) : num(productsById[pid]?.price);
  const total = Object.entries(clean).reduce((s, [p, q]) => s + q * priceOf(p), 0);
  const underDelivered = Object.entries(delivered).filter(([p, d]) => num(clean[p]) < d && num(order?.products?.[p]) >= d);

  const save = () => {
    if (!customer) { setErr('Pick a customer'); return false; }
    if (!Object.keys(clean).length) { setErr('Add at least one product with a quantity'); return false; }
    const patch = { customer, date, status, invoiced, notes: notes.trim() || undefined, products: clean, closed: closed || undefined,
      prices: Object.fromEntries(Object.keys(clean).map(p => [p, priceOf(p)])) };
    if (closed && !order?.closed) { patch.closedAt = today(); patch.closedReason = 'Closed manually'; }
    if (!closed) { patch.closedAt = undefined; patch.closedReason = undefined; }
    if (invoiced && !order?.invoiced) patch.invoicedAt = today();
    if (!invoiced) patch.invoicedAt = null;
    if (isNew) addOrder(patch); else updateOrder(order.id, patch);
    onClose();
    return true;
  };

  const avail = p => { const r = ledger.byProduct[p.id]; return r ? `${fmt(r.available)} avail` : ''; };

  return <Modal size="wide" title={isNew ? 'New order' : `Order — ${order.customer}`} subtitle={!isNew && `Created ${fmtDate(order.date)}${order.createdBy ? ' by ' + order.createdBy : ''}`} onClose={onClose}
    footer={<>
      {!isNew && <button className="btn btn-ghost" style={{ color: 'var(--danger)' }} onClick={() => { if (confirm(`Delete ${order.customer}'s order?${ledger.deliveryCount(order.id) ? '\n\nIt has deliveries recorded — those stay, but will no longer be tied to an order.' : ''}`)) { deleteOrder(order.id); onClose(); } }}><Icon name="trash" size={15} />Delete</button>}
      <span className="spacer" />
      <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
      {!isNew && onDeliver && !closed && !ledger.isFullyDelivered(order.id) && <button className="btn btn-success" onClick={() => { if (save()) onDeliver(order); }}><Icon name="truck" size={15} />Save & deliver</button>}
      <button className="btn btn-primary" onClick={save}>{isNew ? 'Create order' : 'Save'}</button>
    </>}>
    <div className="grid2">
      <div className="form-group"><label>Customer</label>
        {editCustomer ? <Combo items={customersAZ} placeholder="Type a customer name…" autoFocus={isNew} allowCreate clearOnPick={false} initial={customer}
          onPick={c => { setCustomer(c); setEditCustomer(false); setErr(null); }} onCreate={n => { addCustomer(n); setCustomer(n); setEditCustomer(false); }} />
          : <div className="row"><input value={customer} readOnly style={{ background: '#f8fafc', fontWeight: 600 }} /><button className="btn btn-secondary btn-sm" onClick={() => setEditCustomer(true)}>Change</button></div>}
      </div>
      <div className="form-group"><label>Order date</label><input type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
      <div className="form-group"><label>Status</label>
        <select value={status} onChange={e => setStatus(e.target.value)}>{STATUS_OPTIONS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}</select></div>
      <div className="form-group"><label>&nbsp;</label><label className="check" style={{ minHeight: 38 }}><input type="checkbox" checked={invoiced} onChange={e => setInvoiced(e.target.checked)} />Invoiced{order?.invoicedAt && invoiced ? <span className="small muted">({fmtDate(order.invoicedAt)})</span> : null}</label></div>
    </div>

    <div className="row" style={{ justifyContent: 'space-between', margin: '6px 0 8px' }}>
      <span className="label" style={{ margin: 0 }}>Products ({Object.keys(clean).length})</span>
      <span className="small muted">List value <b style={{ color: 'var(--text)' }}>{money(total)}</b></span>
    </div>
    <ProductLines products={productsAZ} value={products} onChange={v => { setProducts(v); setErr(null); }} meta={avail} autoFocusPicker={!isNew}
      lineMeta={p => { const d = num(delivered[p.id]); const price = priceOf(p.id); return <>{price ? money(price) + ' · ' + money(price * num(products[p.id])) : 'no price'}{d > 0 && <> · <span style={{ color: 'var(--success)' }}>{fmt(d)} delivered</span></>}</>; }} />
    {underDelivered.length > 0 && <div className="note warn" style={{ marginTop: 10 }}>
      {underDelivered.map(([p, d]) => <div key={p}>{productDisplayName(productsById[p])}: {fmt(d)} already delivered — lowering below that will show as an over-delivery.</div>)}
    </div>}

    <div className="form-group" style={{ marginTop: 14 }}><label>Order notes</label>
      <textarea rows="2" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Field, application timing, pricing notes…" /></div>
    {!isNew && <label className="check" style={{ marginBottom: 10 }}><input type="checkbox" checked={closed} onChange={e => setClosed(e.target.checked)} />
      Closed — nothing more will be delivered on this order{order?.closedReason && closed ? <span className="small muted">({order.closedReason}{order.closedAt ? ', ' + fmtDate(order.closedAt) : ''})</span> : null}</label>}
    {err && <div className="note danger">{err}</div>}
  </Modal>;
}
