import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../state.jsx';
import { Icon, StatusBadge, Search, Chips, Empty, useSort, Th, Money, ProductTags, usePhone } from '../ui/kit.jsx';
import { STATUS_OPTIONS } from '../lib/constants.js';
import { fmt, fmtDate, num, lines, productDisplayName, matches, today, money } from '../lib/util.js';
import { OrderModal } from './OrderModal.jsx';
import { NewDeliveryModal } from './delivery/NewDelivery.jsx';

export default function Orders({ onNavigate, navArg }) {
  const { data, yearOrders, activeYear, ledger, valueOf, productsById, bulkUpdateOrders, yearOf } = useApp();
  const phone = usePhone();
  const [view, setView] = useState('list');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState(navArg?.status || 'all');
  const [inv, setInv] = useState(navArg?.invoice || 'all');
  const [selected, setSelected] = useState({});
  const [modal, setModal] = useState(null);       // {order} | {new:true}
  const [deliver, setDeliver] = useState(null);   // {orderIds}
  const s = useSort(null);

  useEffect(() => { if (navArg?.focusOrderId) { const o = data.orders.find(x => x.id === navArg.focusOrderId); if (o) setModal({ order: o }); } }, [navArg]);

  // Open orders from earlier years stay visible: an undelivered order from last season
  // is still work to do, even after the fiscal year rolls over.
  const base = useMemo(() => {
    const ids = new Set(yearOrders.map(o => o.id));
    // …and so do earlier orders that were delivered but never invoiced (money still owed) —
    // the Dashboard's "Not invoiced" count includes them, so this list must too.
    const unbilled = o => !o.invoiced && Object.keys(ledger.orderDelivered(o.id)).length > 0;
    const carried = activeYear === 'all' ? [] : data.orders.filter(o => !ids.has(o.id) && lines(o.products).length && (ledger.isOpen(o.id) || unbilled(o)));
    return [...yearOrders, ...carried.map(o => ({ ...o, _carried: true }))];
  }, [yearOrders, data.orders, ledger, activeYear]);

  const rows = useMemo(() => {
    let r = base;
    if (status === 'open') r = r.filter(o => !ledger.isFullyDelivered(o.id));
    else if (status !== 'all') r = r.filter(o => o.status === status);
    if (inv === 'no') r = r.filter(o => !o.invoiced); else if (inv === 'yes') r = r.filter(o => o.invoiced);
    if (q) r = r.filter(o => matches(o.customer, q) || Object.keys(o.products || {}).some(pid => matches(productDisplayName(productsById[pid]), q)));
    if (!s.sortKey) return [...r].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    return s.sort(r, (o, k) => k === 'customer' ? o.customer : k === 'date' ? o.date || '' : k === 'status' ? o.status : k === 'invoiced' ? (o.invoiced ? 1 : 0) : k === 'value' ? valueOf(o) : k === 'progress' ? progress(o) : o.customer);
  }, [base, status, inv, q, s.sortKey, s.sortDir, ledger, valueOf]);

  function progress(o) {
    const del = ledger.orderDelivered(o.id); let ord = 0, got = 0;
    lines(o.products).forEach(([p, qty]) => { ord += qty; got += Math.min(qty, num(del[p])); });
    return ord ? got / ord : 0;
  }

  const visible = new Set(rows.map(o => o.id));
  const selIds = Object.keys(selected).filter(id => selected[id] && visible.has(id));
  const allSel = rows.length > 0 && selIds.length === rows.length;
  const toggle = id => setSelected(x => ({ ...x, [id]: !x[id] }));
  useEffect(() => setSelected({}), [activeYear, view]);
  const selOrders = data.orders.filter(o => selIds.includes(o.id));
  const selCustomers = [...new Set(selOrders.map(o => o.customer))];
  const selGroup = selCustomers.length > 1 ? data.customerGroups.find(g => selCustomers.every(c => g.members.includes(c))) : null;
  const canDeliverSel = selOrders.length > 0 && selOrders.some(o => !ledger.isFullyDelivered(o.id)) && (selCustomers.length === 1 || selGroup);
  const selValue = selOrders.reduce((s, o) => s + valueOf(o), 0);

  const statusOpts = [{ value: 'all', label: 'All' }, { value: 'open', label: 'Open' }, ...STATUS_OPTIONS.map(x => ({ value: x.value, label: x.label }))];
  const counts = useMemo(() => { const c = { all: base.length, open: base.filter(o => !ledger.isFullyDelivered(o.id)).length }; STATUS_OPTIONS.forEach(x => { c[x.value] = base.filter(o => o.status === x.value).length; }); return c; }, [base, ledger]);

  return <div className="fade-in">
    <div className="page-header">
      <div><h2>Orders</h2><p>{yearOrders.length} in {activeYear === 'all' ? 'all years' : 'FY ' + activeYear}{base.length > yearOrders.length ? ` + ${base.length - yearOrders.length} from earlier years still open or not invoiced` : ''}</p></div>
      <div className="page-actions">
        <div className="seg hide-sm"><button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}><Icon name="list" size={15} />List</button><button className={view === 'matrix' ? 'on' : ''} onClick={() => setView('matrix')}><Icon name="grid" size={15} />Matrix</button></div>
        <button className="btn btn-primary" onClick={() => setModal({ new: true })}><Icon name="plus" size={16} />New order</button>
      </div>
    </div>

    <div className="card">
      <div className="toolbar">
        <Search value={q} onChange={setQ} placeholder="Search customer or product…" />
        {phone ? <select value={status} onChange={e => setStatus(e.target.value)} style={{ width: 'auto' }}>{statusOpts.map(o => <option key={o.value} value={o.value}>{o.label} ({counts[o.value]})</option>)}</select> : null}
        <Chips value={inv} onChange={setInv} options={[{ value: 'all', label: 'Any invoice' }, { value: 'no', label: 'Not invoiced' }, { value: 'yes', label: 'Invoiced' }]} />
      </div>
      {!phone && <div className="toolbar" style={{ paddingTop: 0 }}><Chips value={status} onChange={setStatus} options={statusOpts.map(o => ({ ...o, count: counts[o.value] }))} /></div>}
    </div>

    {/* ── bulk actions (item 4) ── */}
    {view === 'list' && selIds.length > 0 && <div className="card fade-in" style={{ background: 'var(--primary-bg)', borderColor: 'var(--primary-light)', position: phone ? 'sticky' : 'static', top: phone ? 54 : 0, zIndex: 30 }}>
      <div className="toolbar">
        <b style={{ color: 'var(--primary)' }}>{selIds.length} selected · {money(selValue)}</b>
        <button className="btn btn-sm btn-success" onClick={() => { bulkUpdateOrders(selIds, { invoiced: true, invoicedAt: today() }, 'marked invoiced'); setSelected({}); }}><Icon name="check" size={14} />Mark invoiced</button>
        <button className="btn btn-sm btn-secondary" onClick={() => { bulkUpdateOrders(selIds, { invoiced: false, invoicedAt: null }, 'marked not invoiced'); setSelected({}); }}>Not invoiced</button>
        <select defaultValue="" style={{ width: 'auto', minHeight: 30, padding: '3px 8px', fontSize: 13 }} onChange={e => { if (e.target.value) { bulkUpdateOrders(selIds, { status: e.target.value }, 'updated'); setSelected({}); e.target.value = ''; } }} aria-label="Set status">
          <option value="">Set status…</option>{STATUS_OPTIONS.map(x => <option key={x.value} value={x.value}>{x.label}</option>)}</select>
        <button className="btn btn-sm btn-primary" disabled={!canDeliverSel} title={canDeliverSel ? 'Deliver these orders on one ticket' : 'Select open orders for one customer or one group'} onClick={() => setDeliver({ orderIds: selIds })}><Icon name="truck" size={14} />Deliver together</button>
        <button className="btn btn-sm btn-ghost" style={{ marginLeft: 'auto' }} onClick={() => setSelected({})}>Clear</button>
      </div>
    </div>}

    {view === 'list' ? <div className="card has-cards">
      <div className="table-wrap tall"><table className="freeze">
        <thead><tr>
          <th style={{ minWidth: 200 }}><div className="cell-check"><input type="checkbox" checked={allSel} onChange={() => setSelected(allSel ? {} : Object.fromEntries(rows.map(o => [o.id, true])))} aria-label="Select all visible" />
            <span style={{ cursor: 'pointer' }} onClick={() => s.toggle('customer')}>Customer {s.sortKey === 'customer' ? (s.sortDir === 'asc' ? '▲' : '▼') : ''}</span></div></th>
          <Th label="Date" k="date" s={s} /><th>Products</th><Th label="Delivered" k="progress" s={s} /><Th label="Status" k="status" s={s} /><Th label="Invoiced" k="invoiced" s={s} /><Th label="Value" k="value" s={s} className="num" /><th></th>
        </tr></thead>
        <tbody>{rows.length === 0 ? <tr><td colSpan="8"><Empty icon="orders">No orders match.</Empty></td></tr> : rows.map(o => {
          const done = ledger.isFullyDelivered(o.id); const pr = progress(o); const sel = !!selected[o.id];
          return <tr key={o.id} className={'click' + (sel ? ' sel' : '')} onClick={() => setModal({ order: o })}>
            <td className="first-cell" onClick={e => e.stopPropagation()}><div className="cell-check"><input type="checkbox" checked={sel} onChange={() => toggle(o.id)} aria-label={'Select ' + o.customer} />
              <span className="bold ellipsis" style={{ cursor: 'pointer' }} onClick={() => setModal({ order: o })}>{o.customer}</span></div>
              {o._carried && <div className="tiny" style={{ color: 'var(--warning)', marginLeft: 28 }}>FY {yearOf(o.date)} · {ledger.isOpen(o.id) ? 'still open' : 'not invoiced'}</div>}</td>
            <td className="nowrap">{fmtDate(o.date)}</td>
            <td><ProductTags products={o.products} allProducts={Object.values(productsById)} max={3} /></td>
            <td style={{ minWidth: 90 }}><div className="progress"><span style={{ width: pr * 100 + '%' }} /></div><div className="tiny muted">{o.closed ? 'closed' : done ? 'complete' : Math.round(pr * 100) + '%'}</div></td>
            <td><StatusBadge value={o.status} /></td>
            <td>{o.invoiced ? <span className="tag green">Yes</span> : <span className="tag">No</span>}</td>
            <td className="num"><Money v={valueOf(o)} /></td>
            <td className="right nowrap" onClick={e => e.stopPropagation()}>
              {/* item 2: deliver straight from the order row */}
              {o.closed ? <span className="tag" title={o.closedReason || ''}>Closed</span>
                : <button className="btn btn-sm btn-success" disabled={done} onClick={() => setDeliver({ orderIds: [o.id] })}><Icon name="truck" size={14} />{done ? 'Delivered' : 'Deliver'}</button>}
            </td>
          </tr>;
        })}</tbody>
        {rows.length > 0 && <tfoot><tr><td>{rows.length} orders</td><td></td><td></td><td></td><td></td><td>{rows.filter(o => !o.invoiced).length} not inv.</td><td className="num"><Money v={rows.reduce((s, o) => s + valueOf(o), 0)} /></td><td></td></tr></tfoot>}
      </table></div>

      {/* phones: cards instead of a wide table */}
      <div className="cards">{rows.length === 0 ? <Empty icon="orders">No orders match.</Empty> : rows.map(o => {
        const done = ledger.isFullyDelivered(o.id); const pr = progress(o); const sel = !!selected[o.id];
        return <div key={o.id} className="lcard" style={{ background: sel ? 'var(--primary-bg)' : undefined }}>
          <input type="checkbox" checked={sel} onChange={() => toggle(o.id)} aria-label={'Select ' + o.customer} style={{ marginTop: 3 }} />
          <div className="main-col" onClick={() => setModal({ order: o })}>
            <div className="title">{o.customer}</div>
            <div className="meta">{fmtDate(o.date)} · {money(valueOf(o))}{o.invoiced ? <span className="tag green">Invoiced</span> : <span className="tag">Not invoiced</span>}{o._carried && <span className="tag orange">earlier FY</span>}{o.closed && <span className="tag">Closed</span>}</div>
            <div className="meta"><StatusBadge value={o.status} /><div className="progress" style={{ width: 70 }}><span style={{ width: pr * 100 + '%' }} /></div><span className="tiny">{Math.round(pr * 100)}%</span></div>
            <div style={{ marginTop: 6 }}><ProductTags products={o.products} allProducts={Object.values(productsById)} max={3} /></div>
          </div>
          <div className="actions">{!done && <button className="btn btn-sm btn-success" onClick={() => setDeliver({ orderIds: [o.id] })}><Icon name="truck" size={14} />Deliver</button>}</div>
        </div>;
      })}</div>
    </div> : <Matrix rows={rows} onOpen={o => setModal({ order: o })} />}

    {modal && <OrderModal order={modal.order} onClose={() => setModal(null)} onDeliver={o => { setModal(null); setDeliver({ orderIds: [o.id] }); }} />}
    {deliver && <NewDeliveryModal presetOrderIds={deliver.orderIds} onClose={() => { setDeliver(null); setSelected({}); }} />}
  </div>;
}

// BWF order-forecast style: one row per customer, one column per product.
function Matrix({ rows, onOpen }) {
  const { productsAZ } = useApp();
  const [pick, setPick] = useState(null);
  const s = useSort('customer');
  const prods = useMemo(() => { const used = new Set(); rows.forEach(o => lines(o.products).forEach(([p]) => used.add(p))); return productsAZ.filter(p => used.has(p.id)); }, [rows, productsAZ]);
  const byCust = useMemo(() => { const m = {}; rows.forEach(o => { m[o.customer] = m[o.customer] || { customer: o.customer, orders: [], products: {} }; m[o.customer].orders.push(o); lines(o.products).forEach(([p, q]) => { m[o.customer].products[p] = num(m[o.customer].products[p]) + q; }); }); return s.sort(Object.values(m), (r, k) => k === 'customer' ? r.customer : num(r.products[k])); }, [rows, s.sortKey, s.sortDir]);
  const totals = useMemo(() => { const t = {}; byCust.forEach(r => prods.forEach(p => { t[p.id] = num(t[p.id]) + num(r.products[p.id]); })); return t; }, [byCust, prods]);
  return <div className="card">
    <div className="card-header"><h3>Order forecast</h3><span className="small muted">{byCust.length} customers · {prods.length} products</span></div>
    <div className="table-wrap tall"><table className="freeze" style={{ fontSize: 12 }}>
      <thead><tr><Th label="Customer" k="customer" s={s} />{prods.map(p => <Th key={p.id} label={productDisplayName(p)} k={p.id} s={s} className="num" />)}</tr></thead>
      <tbody>{byCust.map(r => <tr key={r.customer} className="click" onClick={() => r.orders.length === 1 ? onOpen(r.orders[0]) : setPick(r)}>
        <td className="bold first-cell">{r.customer}{r.orders.length > 1 && <span className="tiny muted"> ({r.orders.length})</span>}</td>
        {prods.map(p => <td key={p.id} className="num" style={{ color: r.products[p.id] ? undefined : '#cbd5e1' }}>{r.products[p.id] ? fmt(r.products[p.id]) : '—'}</td>)}
      </tr>)}</tbody>
      <tfoot><tr><td>Totals</td>{prods.map(p => <td key={p.id} className="num">{fmt(totals[p.id])}</td>)}</tr></tfoot>
    </table></div>
    {pick && <div className="modal-overlay" onMouseDown={e => e.target === e.currentTarget && setPick(null)}><div className="modal"><div className="modal-header"><h3>{pick.customer} — {pick.orders.length} orders</h3><button className="btn-icon plain" onClick={() => setPick(null)}><Icon name="x" /></button></div>
      <div className="modal-body"><div className="pick-list">{pick.orders.map(o => <div key={o.id} className="pick" onClick={() => { setPick(null); onOpen(o); }}><span className="grow bold">{fmtDate(o.date)}</span><span className="tag">{lines(o.products).length} products</span><StatusBadge value={o.status} /></div>)}</div></div></div></div>}
  </div>;
}
