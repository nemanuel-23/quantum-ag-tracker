import React, { useState, useMemo } from 'react';
import { useApp } from '../../state.jsx';
import { Modal, Icon, Combo, ProductLines, QtyInput } from '../../ui/kit.jsx';
import { RETURN_REASONS } from '../../lib/constants.js';
import { fmt, fmtDate, num, today, lines, productDisplayName, round } from '../../lib/util.js';

// Return ticket (item 14). Product physically coming back → credits On Hand.
// A weigh-back linked to an order also clears that order's over-delivery flag.
export function ReturnModal({ onClose, preset = {}, ret }) {
  const { data, ledger, productsAZ, productsById, customersAZ, addReturn, updateReturn, userName } = useApp();
  const users = data.settings.users || [];
  const src = ret || preset;
  const [customer, setCustomer] = useState(src.customer || '');
  const [date, setDate] = useState(src.date || today());
  const [reason, setReason] = useState(src.reason || 'weigh-back');
  const [orderId, setOrderId] = useState(src.orderId || '');
  const [receivedBy, setReceivedBy] = useState(src.receivedBy || (users.includes(userName) ? userName : users[0] || ''));
  const [notes, setNotes] = useState(src.notes || '');
  const [products, setProducts] = useState(() => ({ ...(src.products || {}) }));
  const [err, setErr] = useState(null);

  const custOrders = useMemo(() => data.orders.filter(o => o.customer === customer).sort((a, b) => (b.date || '').localeCompare(a.date || '')), [data.orders, customer]);
  // What this customer has had delivered (net of earlier returns) — the likely returns.
  const outByProduct = useMemo(() => {
    const m = {};
    data.deliveries.filter(d => d.customer === customer).forEach(d => lines(d.products).forEach(([p, q]) => { m[p] = num(m[p]) + q; }));
    data.returns.filter(r => r.customer === customer && r.id !== ret?.id).forEach(r => lines(r.products).forEach(([p, q]) => { m[p] = num(m[p]) - q; }));
    return m;
  }, [data, customer]);
  const overs = ledger.exceptions.filter(e => e.customer === customer && !e.resolved);
  const clean = Object.fromEntries(Object.entries(products).filter(([, q]) => num(q) > 0).map(([p, q]) => [p, num(q)]));
  const total = Object.values(clean).reduce((s, q) => s + q, 0);

  const save = () => {
    if (!customer) return setErr('Pick a customer');
    if (!total) return setErr('Enter at least one quantity coming back');
    const rec = { customer, date, reason, orderId: orderId || undefined, receivedBy, notes: notes.trim(), products: clean };
    if (ret) updateReturn(ret.id, rec); else addReturn(rec);
    onClose();
  };

  return <Modal size="wide" title={ret ? 'Edit return' : 'New return'} onClose={onClose}
    footer={<><span className="small muted grow">{total ? `${fmt(total)} units back into stock` : ''}</span><button className="btn btn-secondary" onClick={onClose}>Cancel</button>
      <button className="btn btn-primary" onClick={save}><Icon name="undo" size={15} />{ret ? 'Save return' : 'Record return'}</button></>}>
    <div className="grid2">
      <div className="form-group"><label>Customer</label>
        {customer ? <div className="row"><input value={customer} readOnly style={{ background: '#f8fafc', fontWeight: 600 }} /><button className="btn btn-sm btn-secondary" onClick={() => { setCustomer(''); setOrderId(''); setProducts({}); }}>Change</button></div>
          : <Combo items={customersAZ} placeholder="Type a customer name…" autoFocus onPick={c => { setCustomer(c); setErr(null); }} />}</div>
      <div className="form-group"><label>Return date</label><input type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
      <div className="form-group"><label>Reason</label><select value={reason} onChange={e => setReason(e.target.value)}>{RETURN_REASONS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}</select></div>
      <div className="form-group"><label>Received by</label><select value={receivedBy} onChange={e => setReceivedBy(e.target.value)}>{!users.includes(receivedBy) && <option value={receivedBy}>{receivedBy || '— select —'}</option>}{users.map(u => <option key={u}>{u}</option>)}</select></div>
    </div>

    {customer && <>
      {reason === 'weigh-back' && overs.length > 0 && !ret && <div className="note warn" style={{ marginBottom: 12 }}>
        <b>Over-deliveries for {customer}:</b>
        <div className="tags" style={{ marginTop: 6 }}>{overs.map(x => <button key={x.orderId + x.productId} className="tag orange" style={{ border: 0, cursor: 'pointer' }}
          onClick={() => { setOrderId(x.orderId); setProducts(p => ({ ...p, [x.productId]: round(num(p[x.productId]) + x.over) })); }}>
          + {productDisplayName(productsById[x.productId])} {fmt(x.over)} ({fmtDate(x.date)} order)</button>)}</div>
        <div className="tiny" style={{ marginTop: 4 }}>Tap to fill in the excess.</div></div>}
      <div className="form-group"><label>Against order (optional — links a weigh-back to the over-delivery)</label>
        <select value={orderId} onChange={e => setOrderId(e.target.value)}><option value="">— not linked —</option>{custOrders.map(o => <option key={o.id} value={o.id}>{fmtDate(o.date)} · {lines(o.products).length} products</option>)}</select></div>
      <div className="label">Products coming back</div>
      <ProductLines products={[...productsAZ].sort((a, b) => (num(outByProduct[b.id]) > 0) - (num(outByProduct[a.id]) > 0))} value={products} onChange={v => { setProducts(v); setErr(null); }}
        meta={p => num(outByProduct[p.id]) > 0 ? `${fmt(outByProduct[p.id])} delivered to them` : ''} lineMeta={p => num(outByProduct[p.id]) > 0 ? `${fmt(outByProduct[p.id])} delivered to ${customer}` : 'not previously delivered to this customer'} />
      <div className="form-group" style={{ marginTop: 12 }}><label>Notes</label><textarea rows="2" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Weigh ticket #, condition, who brought it back…" /></div>
    </>}
    {err && <div className="note danger">{err}</div>}
  </Modal>;
}
