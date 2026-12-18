import React, { useState, useMemo } from 'react';
import { useApp } from '../state.jsx';
import { Icon, Modal, Empty, ProductLines, QtyInput, ProductTags, Money } from '../ui/kit.jsx';
import { fmt, fmtDate, num, today, lines, productDisplayName, round, money } from '../lib/util.js';

const STATUS = {
  draft: { label: 'Draft', cls: 'tag' }, ordered: { label: 'On order', cls: 'tag blue' }, partial: { label: 'Partly received', cls: 'tag orange' },
  received: { label: 'Received', cls: 'tag green' }, cancelled: { label: 'Cancelled', cls: 'tag' }
};
export const POStatus = ({ s }) => <span className={STATUS[s]?.cls || 'tag'}>{STATUS[s]?.label || s}</span>;

// ── PURCHASE ORDERS — stock ordered from BW ──
// Ordered quantities show as "On order" on Inventory but do NOT count as available until
// they're received. Receiving (all at once or as trucks arrive) adds them to stock.
export function PurchaseOrdersPanel() {
  const { data, ledger, productsById } = useApp();
  const [show, setShow] = useState('open');
  const [edit, setEdit] = useState(null);
  const [receive, setReceive] = useState(null);
  const list = useMemo(() => [...data.purchaseOrders].map(po => ({ ...po, _s: ledger.poStatus(po) }))
    .filter(po => show === 'all' || ['ordered', 'partial', 'draft'].includes(po._s))
    .sort((a, b) => (b.date || '').localeCompare(a.date || '')), [data.purchaseOrders, ledger, show]);
  const openCount = data.purchaseOrders.filter(po => ['ordered', 'partial'].includes(ledger.poStatus(po))).length;
  const all = Object.values(productsById);

  return <div className="card">
    <div className="card-header">
      <h3><Icon name="box" size={16} />Purchase orders</h3>
      <div className="row wrap">
        <div className="seg"><button className={show === 'open' ? 'on' : ''} onClick={() => setShow('open')}>Open {openCount}</button><button className={show === 'all' ? 'on' : ''} onClick={() => setShow('all')}>All {data.purchaseOrders.length}</button></div>
        <button className="btn btn-sm btn-primary" onClick={() => setEdit({})}><Icon name="plus" size={14} />New purchase order</button>
      </div>
    </div>
    {list.length === 0 ? <Empty icon="box">{show === 'open' ? 'Nothing on order. Create a purchase order when you order from BW — it shows as "On order" until you mark it received.' : 'No purchase orders yet.'}</Empty> :
      <div className="table-wrap"><table className="freeze">
        <thead><tr><th>PO</th><th>Ordered</th><th className="hide-sm">Expected</th><th>Products</th><th>Status</th><th className="num hide-sm">Cost</th><th></th></tr></thead>
        <tbody>{list.map(po => { const rec = ledger.poReceived(po.id); const ord = lines(po.products).reduce((s, [, q]) => s + q, 0); const got = lines(po.products).reduce((s, [p, q]) => s + Math.min(q, num(rec[p])), 0);
          return <tr key={po.id} className="click" onClick={() => setEdit(po)}>
            <td className="first-cell"><b>{po.number}</b><div className="tiny muted">{po.supplier || 'BW Fusion'}</div></td>
            <td className="nowrap">{fmtDate(po.date)}</td><td className="nowrap hide-sm">{po.expected ? fmtDate(po.expected) : '—'}</td>
            <td><ProductTags products={po.products} allProducts={all} max={3} />{po._s === 'partial' && <div className="tiny muted" style={{ marginTop: 3 }}>{fmt(got)} of {fmt(ord)} units in</div>}</td>
            <td><POStatus s={po._s} /></td>
            <td className="num hide-sm">{poCost(po) ? <Money v={poCost(po)} /> : '—'}</td>
            <td className="right" onClick={e => e.stopPropagation()}>{['ordered', 'partial'].includes(po._s) && <button className="btn btn-sm btn-success" onClick={() => setReceive(po)}><Icon name="check" size={14} />Receive</button>}</td>
          </tr>; })}</tbody>
      </table></div>}
    {edit && <POModal po={edit.id ? edit : null} onClose={() => setEdit(null)} onReceive={po => { setEdit(null); setReceive(po); }} />}
    {receive && <ReceivePOModal po={data.purchaseOrders.find(x => x.id === receive.id) || receive} onClose={() => setReceive(null)} />}
  </div>;
}
const poCost = po => lines(po.products).reduce((s, [p, q]) => s + q * num(po.costs?.[p]), 0);

export function POModal({ po, prefill, onClose, onReceive }) {
  const { productsAZ, ledger, savePO, deletePO, data } = useApp();
  const [date, setDate] = useState(po?.date || today());
  const [expected, setExpected] = useState(po?.expected || '');
  const [supplier, setSupplier] = useState(po?.supplier || 'BW Fusion');
  const [ref, setRef] = useState(po?.ref || '');
  const [notes, setNotes] = useState(po?.notes || prefill?.notes || '');
  const [products, setProducts] = useState(() => ({ ...(po?.products || prefill?.products || {}) }));
  const [costs, setCosts] = useState(() => ({ ...(po?.costs || {}) }));
  const [err, setErr] = useState(null);
  const received = po ? ledger.poReceived(po.id) : {};
  const status = po ? ledger.poStatus(po) : 'draft';
  const anyReceived = Object.keys(received).length > 0;
  const clean = Object.fromEntries(Object.entries(products).filter(([, q]) => num(q) > 0).map(([p, q]) => [p, round(num(q))]));

  const save = (thenReceive) => {
    if (!Object.keys(clean).length) { setErr('Add at least one product with a quantity'); return; }
    const id = savePO({ ...(po || {}), date, expected: expected || undefined, supplier: supplier.trim() || 'BW Fusion', ref: ref.trim() || undefined, notes: notes.trim() || undefined, products: clean,
      costs: Object.fromEntries(Object.entries(costs).filter(([p, c]) => clean[p] && num(c) > 0).map(([p, c]) => [p, num(c)])) });
    if (thenReceive) onReceive({ ...(po || {}), id, products: clean, number: po?.number }); else onClose();
  };

  return <Modal size="wide" title={po ? `${po.number}` : 'New purchase order'} subtitle={po ? <POStatus s={status} /> : 'Stock you\'re ordering — counts as "On order" until received'} onClose={onClose}
    footer={<>
      {po && !anyReceived && <button className="btn btn-ghost" style={{ color: 'var(--danger)' }} onClick={() => { if (confirm(`Delete ${po.number}?`)) { deletePO(po.id); onClose(); } }}><Icon name="trash" size={15} />Delete</button>}
      {po && anyReceived && status === 'partial' && <button className="btn btn-ghost" onClick={() => { if (confirm('Cancel the rest of this order? What was already received stays in stock.')) { savePO({ ...po, cancelled: true, cancelledAt: today() }); onClose(); } }}>Cancel remainder</button>}
      <span className="spacer" />
      <button className="btn btn-secondary" onClick={onClose}>Close</button>
      {status !== 'received' && status !== 'cancelled' && <button className="btn btn-success" onClick={() => save(true)}><Icon name="check" size={15} />Save & receive</button>}
      <button className="btn btn-primary" onClick={() => save(false)}>{po ? 'Save' : 'Create PO'}</button>
    </>}>
    <div className="grid2">
      <div className="form-group"><label>Ordered</label><input type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
      <div className="form-group"><label>Expected</label><input type="date" value={expected} onChange={e => setExpected(e.target.value)} /></div>
      <div className="form-group"><label>Supplier</label><input value={supplier} onChange={e => setSupplier(e.target.value)} /></div>
      <div className="form-group"><label>Supplier order # (optional)</label><input value={ref} onChange={e => setRef(e.target.value)} placeholder="BW confirmation / invoice #" /></div>
    </div>
    <div className="label">Products ordered</div>
    <ProductLines products={productsAZ} value={products} onChange={v => { setProducts(v); setErr(null); }} autoFocusPicker={!po}
      meta={p => { const r = ledger.byProduct[p.id]; return r ? `${fmt(r.available)} avail · ${fmt(r.onHand)} on hand` : ''; }}
      lineMeta={p => { const got = num(received[p.id]); const r = ledger.byProduct[p.id];
        return <>{got > 0 && <span style={{ color: 'var(--success)' }}>{fmt(got)} received · </span>}{fmt(r?.available ?? 0)} available now
          <span style={{ marginLeft: 8 }}>cost/unit <input inputMode="decimal" value={costs[p.id] ?? ''} onChange={e => setCosts(c => ({ ...c, [p.id]: e.target.value }))} placeholder="optional" style={{ width: 80, minHeight: 26, padding: '2px 6px', fontSize: 12, display: 'inline-block' }} onClick={e => e.stopPropagation()} /></span></>; }} />
    <div className="form-group" style={{ marginTop: 12 }}><label>Notes</label><textarea rows="2" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Truck, pickup vs delivered, who ordered…" /></div>
    {Object.keys(clean).length > 0 && poCost({ products: clean, costs }) > 0 && <div className="small muted right">Cost total <b style={{ color: 'var(--text)' }}>{money(poCost({ products: clean, costs }))}</b></div>}
    {err && <div className="note danger">{err}</div>}
  </Modal>;
}

// Receive all or part of a PO. Each line defaults to what's still outstanding.
function ReceivePOModal({ po, onClose }) {
  const { ledger, productsById, receivePO } = useApp();
  const rec = ledger.poReceived(po.id);
  const rows = lines(po.products).map(([pid, q]) => ({ pid, ordered: q, got: num(rec[pid]), left: round(Math.max(0, q - num(rec[pid]))) }));
  const [qty, setQty] = useState(() => Object.fromEntries(rows.map(r => [r.pid, r.left])));
  const [date, setDate] = useState(today());
  const [note, setNote] = useState('');
  const total = Object.values(qty).reduce((s, q) => s + num(q), 0);
  return <Modal size="wide" title={`Receive ${po.number}`} subtitle={po.supplier || 'BW Fusion'} onClose={onClose}
    footer={<><span className="small muted grow">{fmt(total)} units into stock</span><button className="btn btn-secondary" onClick={onClose}>Cancel</button>
      <button className="btn btn-success" disabled={!total} onClick={() => { receivePO(po, qty, date, note.trim()); onClose(); }}><Icon name="check" size={15} />Receive into stock</button></>}>
    <div className="grid2"><div className="form-group"><label>Received on</label><input type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
      <div className="form-group"><label>Note</label><input value={note} onChange={e => setNote(e.target.value)} placeholder="Bill of lading #, short shipment…" /></div></div>
    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}><span className="label" style={{ margin: 0 }}>Quantities arriving</span>
      <div className="row"><button className="btn-link small" onClick={() => setQty(Object.fromEntries(rows.map(r => [r.pid, r.left])))}>All remaining</button><span className="faint">·</span><button className="btn-link small" onClick={() => setQty({})}>Clear</button></div></div>
    <div className="line-list">{rows.map(r => { const over = num(qty[r.pid]) > r.left;
      return <div key={r.pid} className="line">
        <div className="name"><div className="ellipsis">{productDisplayName(productsById[r.pid] || { name: r.pid })}</div>
          <div className="sub">ordered {fmt(r.ordered)}{r.got > 0 && <> · {fmt(r.got)} already in</>} · <b>{fmt(r.left)} to come</b></div></div>
        <QtyInput value={qty[r.pid]} onChange={v => setQty(x => ({ ...x, [r.pid]: v }))} className={'qty' + (over ? ' over' : '')} />
      </div>; })}</div>
    {rows.some(r => num(qty[r.pid]) > r.left) && <div className="note warn" style={{ marginTop: 10 }}>More than ordered on a line — that's fine if BW sent extra; it all goes into stock.</div>}
  </Modal>;
}
