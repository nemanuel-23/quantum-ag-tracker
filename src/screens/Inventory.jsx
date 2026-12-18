import React, { useState, useMemo } from 'react';
import { useApp } from '../state.jsx';
import { Icon, Search, Chips, Empty, useSort, Th, Modal, ProductLines, QtyInput, StatusBadge } from '../ui/kit.jsx';
import { ADJUSTMENT_REASONS } from '../lib/constants.js';
import { productMovements } from '../lib/ledger.js';
import { fmt, fmtDate, num, today, matches, productDisplayName, round, lines } from '../lib/util.js';
import { OrderModal } from './OrderModal.jsx';
import { PurchaseOrdersPanel } from './PurchaseOrders.jsx';
import { OrderPlannerPanel, ToteSplit, ToteOrders, plannerSettings } from './OrderPlanner.jsx';
import { owedByProduct } from '../lib/planner.js';

// "Active" = in stock, owed, or moved this fiscal year — so after a season-start count the
// list shows what you actually have, not every product ever touched.
const isActive = x => x.onHand || x.owed || x.onOrder || x.soldYear || x.deliveredYear || x.receivedYear || x.returnedYear;

export default function Inventory({ onNavigate }) {
  const { data, ledger, productsAZ, activeYear } = useApp();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('active');
  const [detail, setDetail] = useState(null);
  const [receive, setReceive] = useState(null);
  const [tab, setTab] = useState('stock');
  const s = useSort('name');
  const owedBy = useMemo(() => owedByProduct(data, ledger), [data, ledger]);
  const { tote, minPartial } = plannerSettings();
  const piecesOf = pid => Object.entries(owedBy[pid] || {}).map(([who, qty]) => ({ who, qty }));

  const rows = useMemo(() => {
    let r = productsAZ.map(p => ({ ...p, ...ledger.byProduct[p.id], label: productDisplayName(p) })).filter(x => !x.archived || x.onHand || x.owed || x.onOrder);
    if (filter === 'active') r = r.filter(isActive);
    if (filter === 'short') r = r.filter(x => x.available < 0);
    if (filter === 'check') r = r.filter(x => x.onHand < 0 || x.overDelivered > 0);
    if (q) r = r.filter(x => matches(x.label, q));
    return s.sort(r, (x, k) => k === 'name' ? x.label : num(x[k]));
  }, [productsAZ, ledger, filter, q, s.sortKey, s.sortDir]);
  const counts = useMemo(() => {
    const all = productsAZ.filter(p => !p.archived).map(p => ledger.byProduct[p.id] || {});
    return { active: all.filter(isActive).length, short: all.filter(x => x.available < 0).length, check: all.filter(x => x.onHand < 0 || x.overDelivered > 0).length, all: all.length };
  }, [productsAZ, ledger]);
  const yl = activeYear === 'all' ? 'all yrs' : 'FY' + activeYear.slice(-2);
  const openPOs = data.purchaseOrders.filter(po => ['ordered', 'partial'].includes(ledger.poStatus(po))).length;

  return <div className="fade-in">
    <div className="page-header">
      <div><h2>Inventory</h2><p>Tap a product to see every order and every movement behind its numbers</p></div>
      <div className="page-actions">
        <button className="btn btn-secondary" onClick={() => setReceive({ type: 'adjustment' })}><Icon name="edit" size={15} />Adjust / count</button>
        <button className="btn btn-primary" onClick={() => setReceive({ type: 'receipt' })}><Icon name="plus" size={16} />Receive stock</button>
      </div>
    </div>
    <div className="seg" style={{ marginBottom: 12 }}>
      <button className={tab === 'stock' ? 'on' : ''} onClick={() => setTab('stock')}><Icon name="inventory" size={15} />Stock</button>
      <button className={tab === 'po' ? 'on' : ''} onClick={() => setTab('po')}><Icon name="box" size={15} />Purchase orders{openPOs ? ` (${openPOs} open)` : ''}</button>
      <button className={tab === 'plan' ? 'on' : ''} onClick={() => setTab('plan')}><Icon name="list" size={15} />Order planner</button>
    </div>
    {tab === 'plan' ? <OrderPlannerPanel /> : tab === 'po' ? <PurchaseOrdersPanel /> : <>
    <div className="note" style={{ marginBottom: 14 }}>
      <b>On hand</b> = in the shed now (received + returned − delivered) · <b>Cust. orders</b> = what customers have ordered and you still owe them (open orders, any year) · <b>Available</b> = on hand − customer orders, what you can still sell · <b>On PO</b> = ordered from BW on a purchase order, not received yet. Totes show their full totes + partial totes underneath.
    </div>
    <div className="card">
      <div className="toolbar">
        <Search value={q} onChange={setQ} placeholder="Search products…" />
        <Chips value={filter} onChange={setFilter} options={[{ value: 'active', label: 'Active', count: counts.active }, { value: 'short', label: 'Short', count: counts.short }, { value: 'check', label: 'Needs a look', count: counts.check }, { value: 'all', label: 'All', count: counts.all }]} />
      </div>
    </div>

    <div className="card has-cards">
      <div className="table-wrap tall"><table className="freeze">
        <thead><tr>
          <Th label="Product" k="name" s={s} />
          <Th label="On hand" k="onHand" s={s} className="num" /><Th label="Cust. orders" k="owed" s={s} className="num" /><Th label="Available" k="available" s={s} className="num" /><Th label="On PO" k="onOrder" s={s} className="num" />
          <Th label={'Sold ' + yl} k="soldYear" s={s} className="num" /><Th label={'Deliv. ' + yl} k="deliveredYear" s={s} className="num" />
          <Th label={'Recv. ' + yl} k="receivedYear" s={s} className="num" /><Th label={'Ret. ' + yl} k="returnedYear" s={s} className="num" /><th></th>
        </tr></thead>
        <tbody>{rows.length === 0 ? <tr><td colSpan="10"><Empty icon="inventory">No products match.</Empty></td></tr> : rows.map(r => <tr key={r.id} className="click" onClick={() => setDetail(r.id)}>
          <td className="first-cell"><span className="bold" style={{ color: 'var(--primary)' }}>{r.label}</span>
            {r.onHand < 0 && <div className="tiny" style={{ color: 'var(--danger)' }}>more out than ever came in</div>}
            {r.overDelivered > 0 && <div className="tiny" style={{ color: 'var(--orange)' }}>{fmt(r.overDelivered)} over-delivered</div>}</td>
          <td className={'num bold' + (r.onHand < 0 ? ' neg' : '')}>{fmt(r.onHand)}{r.packaging === 'Tote' && <ToteSplit qty={r.onHand} tote={tote} />}</td>
          <td className={'num' + (r.owed > 0 ? ' warn' : ' faint')}>{r.owed ? fmt(r.owed) : '—'}{r.packaging === 'Tote' && r.owed > 0 && <ToteOrders pieces={piecesOf(r.id)} tote={tote} minPartial={minPartial} />}</td>
          <td className={'num bold ' + (r.available < 0 ? 'neg' : 'pos')}>{fmt(r.available)}{r.packaging === 'Tote' && <ToteSplit qty={r.available} tote={tote} />}</td>
          <td className="num" style={{ color: r.onOrder ? 'var(--primary)' : undefined }}>{r.onOrder ? '+' + fmt(r.onOrder) : '—'}{r.packaging === 'Tote' && <ToteSplit qty={r.onOrder} tote={tote} />}</td>
          <td className="num">{r.soldYear ? fmt(r.soldYear) : '—'}</td><td className="num">{r.deliveredYear ? fmt(r.deliveredYear) : '—'}</td>
          <td className="num">{r.receivedYear ? '+' + fmt(r.receivedYear) : '—'}</td><td className="num">{r.returnedYear ? '+' + fmt(r.returnedYear) : '—'}</td>
          <td className="right" onClick={e => e.stopPropagation()}><button className="btn btn-sm btn-secondary" onClick={() => setReceive({ type: 'receipt', pid: r.id })}><Icon name="plus" size={13} />Receive</button></td>
        </tr>)}</tbody>
      </table></div>
      <div className="cards">{rows.map(r => <div key={r.id} className="lcard" onClick={() => setDetail(r.id)}>
        <div className="main-col"><div className="title" style={{ fontSize: 14.5 }}>{r.label}</div>
          <div className="meta"><span>On hand <b style={{ color: r.onHand < 0 ? 'var(--danger)' : 'var(--text)' }}>{fmt(r.onHand)}</b></span>·<span>Cust. orders <b>{fmt(r.owed)}</b></span>{r.onOrder ? <span style={{ color: 'var(--primary)' }}>· +{fmt(r.onOrder)} on PO</span> : null}</div></div>
        <div className="actions"><div className={'bold ' + (r.available < 0 ? 'neg' : 'pos')} style={{ fontSize: 18 }}>{fmt(r.available)}</div><div className="tiny muted">available</div></div>
      </div>)}</div>
    </div>

    </>}
    {detail && <ProductDetailModal productId={detail} onClose={() => setDetail(null)} onNavigate={onNavigate} />}
    {receive && <ReceiveStockModal preset={receive} onClose={() => setReceive(null)} />}
  </div>;
}

// ── PRODUCT DETAIL (item 10 + 11) ──
// Every order with this product AND every stock movement, with the arithmetic spelled
// out — so a number like "Defend FS: 9 delivered, −1" can be traced line by line.
export function ProductDetailModal({ productId, onClose, onNavigate }) {
  const { data, ledger, productsById, setInventory, showToast, yearOf, activeYear } = useApp();
  const [tab, setTab] = useState('orders');
  const [allYears, setAllYears] = useState(true);
  const [openOrder, setOpenOrder] = useState(null);
  const [fix, setFix] = useState(false);
  const p = productsById[productId] || { id: productId, name: productId };
  const r = ledger.byProduct[productId] || {};
  const inv = data.inventory[productId] || { starting: 0, additions: [] };
  const moves = useMemo(() => productMovements(data, productId), [data, productId]);
  const orders = useMemo(() => data.orders.filter(o => num(o.products?.[productId]) > 0 || num(ledger.orderDelivered(o.id)[productId]) > 0)
    .filter(o => allYears || yearOf(o.date) === activeYear)
    .map(o => { const ord = num(o.products?.[productId]), del = num(ledger.orderDelivered(o.id)[productId]); return { o, ord, del, rem: round(ord - del) }; })
    .sort((a, b) => (b.rem > 0) - (a.rem > 0) || (b.o.date || '').localeCompare(a.o.date || '')), [data.orders, ledger, productId, allYears, activeYear]);
  const tot = orders.reduce((t, x) => ({ ord: t.ord + x.ord, del: t.del + x.del, owed: t.owed + Math.max(0, x.rem) }), { ord: 0, del: 0, owed: 0 });
  // Same-day receipts of the same size on several products is the bulk-add mistake pattern.
  const suspect = a => a.type !== 'adjustment' && /bulk/i.test(a.note || '') && Object.values(data.inventory).filter(iv => (iv.additions || []).some(x => x.date === a.date && num(x.qty) === num(a.qty) && /bulk/i.test(x.note || ''))).length >= 3;

  const removeAddition = id => {
    const prev = inv;
    setInventory(productId, { ...inv, additions: inv.additions.filter(a => a.id !== id) });
    showToast('Stock entry removed', { undo: () => setInventory(productId, prev) });
  };

  return <Modal size="xwide" title={productDisplayName(p)} onClose={onClose}
    footer={<><span className="spacer" /><button className="btn btn-secondary" onClick={() => setFix(true)}><Icon name="edit" size={15} />Adjust / count</button><button className="btn btn-primary" onClick={onClose}>Done</button></>}>
    {/* the arithmetic, spelled out */}
    <div className="card pad" style={{ boxShadow: 'none', background: '#f8fafc' }}>
      <div className="row wrap" style={{ gap: 6, fontSize: 14, fontVariantNumeric: 'tabular-nums' }}>
        <Pill l="Starting" v={r.starting} />+<Pill l="Received" v={r.received} />{r.adjusted ? <>+<Pill l="Adjusted" v={r.adjusted} /></> : null}+<Pill l="Returned" v={r.returned} />−<Pill l="Delivered" v={r.delivered} />=
        <Pill l="On hand" v={r.onHand} strong neg={r.onHand < 0} />−<Pill l="Cust. orders" v={r.owed} />=<Pill l="Available" v={r.available} strong neg={r.available < 0} />{r.onOrder ? <><span className="muted small">· plus</span><Pill l="On PO" v={r.onOrder} /></> : null}
      </div>
      {r.onHand < 0 && <div className="note danger" style={{ marginTop: 10 }}>More has been delivered than was ever received. A receipt is probably missing — check the History tab, then <b>Receive stock</b> (or record a count) for what actually came in.</div>}
      {r.overDelivered > 0 && <div className="note warn" style={{ marginTop: 10 }}>{fmt(r.overDelivered)} delivered beyond what was ordered — see the Dashboard to add it to the order or record a weigh-back.</div>}
    </div>

    <div className="seg" style={{ margin: '12px 0' }}><button className={tab === 'orders' ? 'on' : ''} onClick={() => setTab('orders')}>Orders ({orders.length})</button><button className={tab === 'history' ? 'on' : ''} onClick={() => setTab('history')}>Stock history ({moves.length - 1})</button></div>

    {tab === 'orders' && <>
      <label className="check small" style={{ marginBottom: 8 }}><input type="checkbox" checked={allYears} onChange={e => setAllYears(e.target.checked)} />All years</label>
      {orders.length === 0 ? <Empty>No orders contain this product.</Empty> : <div className="table-wrap short"><table className="freeze">
        <thead><tr><th>Customer</th><th>Order date</th><th>Status</th><th className="num">Ordered</th><th className="num">Delivered</th><th className="num">Still owed</th></tr></thead>
        <tbody>{orders.map(({ o, ord, del, rem }) => <tr key={o.id} className="click" onClick={() => setOpenOrder(o)}>
          <td className="first-cell bold">{o.customer}</td><td className="nowrap">{fmtDate(o.date)}</td><td><StatusBadge value={o.status} /></td>
          <td className="num">{fmt(ord)}{ord === 0 && <div className="tiny" style={{ color: 'var(--danger)' }}>not on order</div>}</td><td className="num pos">{fmt(del)}</td>
          <td className={'num bold' + (rem > 0 ? ' warn' : rem < 0 ? ' neg' : '')}>{rem > 0 ? fmt(rem) : rem < 0 ? `+${fmt(-rem)} over` : '✓'}</td></tr>)}</tbody>
        <tfoot><tr><td>Total</td><td></td><td></td><td className="num">{fmt(tot.ord)}</td><td className="num">{fmt(tot.del)}</td><td className="num">{fmt(tot.owed)}</td></tr></tfoot>
      </table></div>}
    </>}

    {tab === 'history' && <div className="table-wrap short"><table className="freeze">
      <thead><tr><th>Date</th><th>Movement</th><th>Who / note</th><th className="num">Qty</th><th className="num">Balance</th><th></th></tr></thead>
      <tbody>{moves.map(m => { const add = m.ref?.type === 'addition' ? inv.additions.find(a => a.id === m.ref.id) : null; const sus = add && suspect(add);
        return <tr key={m.key} style={sus ? { background: '#fffbeb' } : undefined}>
          <td className="first-cell nowrap">{m.date ? fmtDate(m.date) : '—'}</td>
          <td><span className={'tag ' + (m.kind === 'Delivered' ? 'orange' : m.kind === 'Returned' ? 'cyan' : m.kind === 'Adjustment' ? 'purple' : 'green')}>{m.kind}</span></td>
          <td className="small">{m.customer || ''}{m.note ? (m.customer ? ' · ' : '') + m.note : ''}{sus && <div className="tiny" style={{ color: 'var(--warning)' }}>Same qty bulk-added to several products this day — double-check it's real</div>}</td>
          <td className={'num bold ' + (m.qty < 0 ? 'neg' : 'pos')}>{m.qty > 0 ? '+' : ''}{fmt(m.qty)}</td>
          <td className={'num bold' + (m.balance < 0 ? ' neg' : '')}>{fmt(m.balance)}</td>
          <td className="right">{add && <button className="btn-icon plain" title="Remove this entry (undo available)" onClick={() => { if (confirm(`Remove the ${fmt(add.qty)} ${m.kind.toLowerCase()} on ${fmtDate(add.date)}?`)) removeAddition(add.id); }}><Icon name="trash" size={15} /></button>}</td>
        </tr>; })}</tbody>
    </table>
      <div className="row" style={{ marginTop: 10 }}><span className="small muted">Starting count:</span><StartingEdit value={inv.starting} onSave={v => { const prev = inv; setInventory(productId, { ...inv, starting: v }); showToast('Starting count updated', { undo: () => setInventory(productId, prev) }); }} /></div>
    </div>}

    {openOrder && <OrderModal order={openOrder} onClose={() => setOpenOrder(null)} />}
    {fix && <ReceiveStockModal preset={{ type: 'adjustment', pid: productId }} onClose={() => setFix(false)} />}
  </Modal>;
}
const Pill = ({ l, v, strong, neg }) => <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', padding: '4px 10px', borderRadius: 8, background: strong ? (neg ? 'var(--danger-bg)' : 'var(--primary-bg)') : '#fff', border: '1px solid var(--border)' }}>
  <span className="tiny muted">{l}</span><b style={{ color: neg ? 'var(--danger)' : undefined }}>{fmt(num(v))}</b></span>;
function StartingEdit({ value, onSave }) {
  const [v, setV] = useState(value); const [edit, setEdit] = useState(false);
  return edit ? <><QtyInput value={v} onChange={setV} autoFocus /><button className="btn btn-sm btn-primary" onClick={() => { onSave(num(v)); setEdit(false); }}>Save</button></> : <><b>{fmt(num(value))}</b><button className="btn-link small" onClick={() => setEdit(true)}>edit</button></>;
}

// ── RECEIVE / ADJUST (item 12) ──
// Type-ahead to add products one at a time (A–Z), instead of a 48-row checklist where
// "Select all" + one quantity could arm products you never meant to touch.
export function ReceiveStockModal({ preset = {}, onClose }) {
  const { productsAZ, ledger, addStock } = useApp();
  const [type, setType] = useState(preset.type || 'receipt');
  const [date, setDate] = useState(today());
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('count');
  const [mode, setMode] = useState('count');            // adjustment: 'count' (enter what's on the shelf) or 'delta'
  const [lines_, setLines] = useState(() => preset.pid ? { [preset.pid]: '' } : {});
  const isAdj = type === 'adjustment';
  const entries = Object.entries(lines_).map(([pid, q]) => {
    if (q === '' || q == null) return null;
    const qty = isAdj && mode === 'count' ? round(num(q) - num(ledger.byProduct[pid]?.onHand)) : num(q);
    return qty !== 0 && (isAdj || qty > 0) ? { pid, qty } : null;
  }).filter(Boolean);
  const save = () => {
    if (!entries.length) return;
    const label = isAdj ? (ADJUSTMENT_REASONS.find(r => r.value === reason)?.label || 'Adjustment') : '';
    addStock(entries.map(e => ({ ...e, date, type, note: [label, note.trim()].filter(Boolean).join(' — ') })));
    onClose();
  };
  return <Modal size="wide" title={isAdj ? 'Adjust stock' : 'Receive stock'} onClose={onClose}
    footer={<><span className="small muted grow">{entries.length} product{entries.length !== 1 ? 's' : ''}</span><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!entries.length} onClick={save}>{isAdj ? 'Save adjustment' : 'Add to stock'}</button></>}>
    <div className="seg" style={{ marginBottom: 12 }}><button className={!isAdj ? 'on' : ''} onClick={() => setType('receipt')}>Receipt from supplier</button><button className={isAdj ? 'on' : ''} onClick={() => setType('adjustment')}>Count / correction</button></div>
    <div className="grid2">
      <div className="form-group"><label>Date</label><input type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
      {isAdj ? <div className="form-group"><label>Reason</label><select value={reason} onChange={e => setReason(e.target.value)}>{ADJUSTMENT_REASONS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}</select></div>
        : <div className="form-group"><label>Note</label><input value={note} onChange={e => setNote(e.target.value)} placeholder="BWF invoice #, truck, etc." /></div>}
    </div>
    {isAdj && <div className="row wrap" style={{ marginBottom: 10 }}>
      <label className="check"><input type="radio" checked={mode === 'count'} onChange={() => setMode('count')} />I counted — enter what's on the shelf</label>
      <label className="check"><input type="radio" checked={mode === 'delta'} onChange={() => setMode('delta')} />Add / subtract an amount (use − to remove)</label>
    </div>}
    <ProductLines products={productsAZ} value={lines_} onChange={setLines} allowNegative={isAdj && mode === 'delta'} autoFocusPicker={!preset.pid}
      meta={p => `${fmt(ledger.byProduct[p.id]?.onHand ?? 0)} on hand`}
      lineMeta={p => { const oh = num(ledger.byProduct[p.id]?.onHand); const v = lines_[p.id]; if (isAdj && mode === 'count' && v !== '') { const d = round(num(v) - oh); return <>system says {fmt(oh)} → adjustment <b style={{ color: d < 0 ? 'var(--danger)' : 'var(--success)' }}>{d > 0 ? '+' : ''}{fmt(d)}</b></>; } return `${fmt(oh)} on hand now`; }} />
    {isAdj && <div className="form-group" style={{ marginTop: 12 }}><label>Note</label><input value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. 4/17 bulk entry was a duplicate" /></div>}
  </Modal>;
}
