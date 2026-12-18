import React, { useState, useMemo } from 'react';
import { useApp } from '../state.jsx';
import { Icon, StatusBadge, Empty, Money } from '../ui/kit.jsx';
import { STATUS_OPTIONS } from '../lib/constants.js';
import { fmt, fmtDate, num, productDisplayName, lines, moneyShort, round } from '../lib/util.js';
import { OrderModal } from './OrderModal.jsx';
import { linePrice } from '../lib/ledger.js';
import { NewDeliveryModal } from './delivery/NewDelivery.jsx';
import { ReturnModal } from './delivery/Returns.jsx';
import { ProductDetailModal } from './Inventory.jsx';

export default function Dashboard({ onNavigate }) {
  const app = useApp();
  const { data, ledger, equipment, yearOrders, activeYear, valueOf, productsById, updateOrder, bulkUpdateOrders, showToast } = app;
  const [drill, setDrill] = useState(null);
  const [orderModal, setOrderModal] = useState(null);
  const [deliver, setDeliver] = useState(null);
  const [weighBack, setWeighBack] = useState(null);
  const [productModal, setProductModal] = useState(null);

  const openOrders = useMemo(() => data.orders.filter(o => lines(o.products).length && !ledger.isFullyDelivered(o.id)).sort((a, b) => (a.date || '').localeCompare(b.date || '')), [data.orders, ledger]);
  // A closed order that never had anything delivered has nothing to bill.
  const notInvoiced = useMemo(() => data.orders.filter(o => !o.invoiced && lines(o.products).length && !(o.closed && !Object.keys(ledger.orderDelivered(o.id)).length)).sort((a, b) => (b.date || '').localeCompare(a.date || '')), [data.orders, ledger]);
  const notInvoicedValue = notInvoiced.reduce((s, o) => s + valueOf(o), 0);
  const short = useMemo(() => Object.values(ledger.byProduct).filter(r => r.available < 0).sort((a, b) => a.available - b.available), [ledger]);
  const negOnHand = useMemo(() => Object.values(ledger.byProduct).filter(r => r.onHand < 0), [ledger]);
  const exceptions = ledger.exceptions.filter(e => !e.resolved);
  const yearValue = yearOrders.reduce((s, o) => s + valueOf(o), 0);
  const eq = equipment.summary;
  const name = pid => productDisplayName(productsById[pid] || { name: pid });

  const kpis = [
    { key: 'open', label: 'To Deliver', value: openOrders.length, sub: 'open orders · all years', color: 'var(--warning)' },
    { key: 'invoice', label: 'Not Invoiced', value: notInvoiced.length, sub: moneyShort(notInvoicedValue) + ' at list price', color: 'var(--purple)' },
    { key: 'short', label: 'Products Short', value: short.length, sub: short.length ? `${short.filter(r => -r.available > r.onOrder).length} not covered by orders` : 'owed more than on hand', color: short.length ? 'var(--danger)' : 'var(--success)' },
    { key: 'pumps', label: 'Pumps Out', value: eq.held, sub: `${eq.customersHolding} customer${eq.customersHolding !== 1 ? 's' : ''} · ${fmt(eq.totesHeld)} totes`, color: eq.held ? 'var(--orange)' : 'var(--success)' },
    { key: 'sales', label: activeYear === 'all' ? 'All Sales' : `FY ${activeYear} Sales`, value: moneyShort(yearValue), sub: `${yearOrders.length} orders at list price`, color: 'var(--primary)' }
  ];

  return <div className="fade-in">
    <div className="page-header">
      <div><h2>Dashboard</h2><p>{activeYear === 'all' ? 'All years' : 'Fiscal year ' + activeYear} · tap a card for detail</p></div>
      <div className="page-actions hide-sm">
        <button className="btn btn-secondary" onClick={() => setOrderModal({})}><Icon name="plus" size={16} />New Order</button>
        <button className="btn btn-primary" onClick={() => setDeliver({})}><Icon name="truck" size={16} />New Delivery</button>
      </div>
    </div>

    <div className="kpi-grid">
      {kpis.map(k => <button key={k.key} className={'kpi' + (drill === k.key ? ' active' : '')} onClick={() => setDrill(drill === k.key ? null : k.key)} aria-expanded={drill === k.key}>
        <div className="kpi-label">{k.label}</div>
        <div className="kpi-value" style={{ color: k.color }}>{k.value}</div>
        <div className="kpi-sub">{k.sub}</div>
      </button>)}
    </div>

    {drill === 'open' && <Panel title={`Orders to deliver (${openOrders.length})`} onClose={() => setDrill(null)}>
      {openOrders.length === 0 ? <Empty icon="check">Everything ordered has been delivered.</Empty> :
        <div className="table-wrap short"><table className="freeze"><thead><tr><th>Customer</th><th>Ordered</th><th>Still owed</th><th>Status</th><th></th></tr></thead>
          <tbody>{openOrders.map(o => { const owed = ledger.orderOwedFor(o.id); return <tr key={o.id} className="click" onClick={() => setOrderModal({ order: o })}>
            <td className="bold">{o.customer}</td><td className="nowrap">{fmtDate(o.date)}</td>
            <td><div className="tags">{Object.entries(owed).slice(0, 3).map(([p, q]) => <span key={p} className="tag orange">{name(p)}: <b>{fmt(q)}</b></span>)}{Object.keys(owed).length > 3 && <span className="tag">+{Object.keys(owed).length - 3}</span>}</div></td>
            <td><StatusBadge value={o.status} /></td>
            <td className="right" onClick={e => e.stopPropagation()}><button className="btn btn-sm btn-success" onClick={() => setDeliver({ orderId: o.id })}><Icon name="truck" size={14} />Deliver</button></td>
          </tr>; })}</tbody></table></div>}
    </Panel>}

    {drill === 'invoice' && <Panel title={`Not invoiced (${notInvoiced.length}) · ${moneyShort(notInvoicedValue)}`} onClose={() => setDrill(null)}
      action={notInvoiced.length > 0 && <button className="btn btn-sm btn-success" onClick={() => onNavigate('orders', null, { invoice: 'no' })}>Select & mark invoiced →</button>}>
      {notInvoiced.length === 0 ? <Empty icon="check">Everything is invoiced.</Empty> :
        <div className="table-wrap short"><table className="freeze"><thead><tr><th>Customer</th><th>Date</th><th className="num">Value</th><th>Delivered</th><th></th></tr></thead>
          <tbody>{notInvoiced.map(o => { const done = ledger.isFullyDelivered(o.id); return <tr key={o.id} className="click" onClick={() => setOrderModal({ order: o })}>
            <td className="bold">{o.customer}</td><td className="nowrap">{fmtDate(o.date)}</td><td className="num"><Money v={valueOf(o)} /></td>
            <td>{done ? <span className="tag green">Delivered</span> : <span className="tag orange">Partial / open</span>}</td>
            <td className="right" onClick={e => e.stopPropagation()}><button className="btn btn-sm btn-secondary" onClick={() => { updateOrder(o.id, { invoiced: true, invoicedAt: new Date().toISOString().slice(0, 10) }); showToast(o.customer + ' marked invoiced', { undo: () => updateOrder(o.id, { invoiced: false, invoicedAt: null }) }); }}><Icon name="check" size={14} />Invoiced</button></td>
          </tr>; })}</tbody></table></div>}
    </Panel>}

    {drill === 'short' && <Panel title="Products short — customer orders exceed what's on hand" onClose={() => setDrill(null)}>
      {short.length === 0 ? <Empty icon="check">Everything owed is on hand.</Empty> :
        <div className="table-wrap short"><table className="freeze"><thead><tr><th>Product</th><th className="num">On hand</th><th className="num">Cust. orders</th><th className="num">Short</th><th className="num">On PO</th><th className="num">Still to order</th></tr></thead>
          <tbody>{short.map(r => { const still = Math.max(0, -r.available - r.onOrder); return <tr key={r.id} className="click" onClick={() => setProductModal(r.id)}>
            <td className="bold">{name(r.id)}</td><td className={'num' + (r.onHand < 0 ? ' neg' : '')}>{fmt(r.onHand)}</td><td className="num">{fmt(r.owed)}</td><td className="num neg">{fmt(-r.available)}</td>
            <td className="num" style={{ color: r.onOrder ? 'var(--primary)' : undefined }}>{r.onOrder ? fmt(r.onOrder) : '—'}</td><td className={'num bold' + (still ? ' neg' : ' pos')}>{still ? fmt(still) : 'covered'}</td></tr>; })}</tbody></table></div>}
    </Panel>}

    {drill === 'pumps' && <Panel title="Pumps & totes on farms" onClose={() => setDrill(null)} action={<button className="btn btn-sm btn-secondary" onClick={() => onNavigate('deliveries', null, { tab: 'equipment' })}>Check equipment in →</button>}>
      <EquipmentTable rows={equipment.rows} summary={eq} onCustomer={c => onNavigate('customer', c)} />
    </Panel>}

    {drill === 'sales' && <Panel title={`Sales by product — ${activeYear === 'all' ? 'all years' : 'FY ' + activeYear}`} onClose={() => setDrill(null)}>
      <SalesByProduct />
    </Panel>}

    {/* ── NEEDS ATTENTION ── */}
    {(exceptions.length > 0 || negOnHand.length > 0 || eq.overdue > 0) && <div className="card attention">
      <div className="card-header"><h3 style={{ color: 'var(--danger)' }}><Icon name="alert" size={16} />Needs attention</h3></div>
      {exceptions.length > 0 && <>
        <div className="toolbar small muted" style={{ paddingBottom: 0 }}><b style={{ color: 'var(--text)' }}>Delivered more than ordered</b> — add it to the order so it gets invoiced, record the weigh-back, or mark it settled.</div>
        <div className="table-wrap short"><table className="freeze"><thead><tr><th>Customer</th><th>Product</th><th className="num">Ordered</th><th className="num">Delivered</th><th className="num">Over</th><th></th></tr></thead>
          <tbody>{exceptions.map(x => { const order = data.orders.find(o => o.id === x.orderId); return <tr key={x.orderId + x.productId}>
            <td><b>{x.customer}</b><div className="tiny muted">order {fmtDate(x.date)}</div></td>
            <td>{name(x.productId)}{x.notOnOrder && <div className="tiny" style={{ color: 'var(--danger)' }}>not on this order</div>}{x.weighedBack > 0 && <div className="tiny muted">{fmt(x.weighedBack)} already weighed back</div>}</td>
            <td className="num">{fmt(x.ordered)}</td><td className="num">{fmt(x.delivered)}</td><td className="num neg">+{fmt(x.over)}</td>
            <td className="right"><div className="row" style={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button className="btn btn-sm btn-secondary" title="Increase the ordered quantity so the extra is invoiced" onClick={() => { const prev = order.products[x.productId]; updateOrder(order.id, { products: { ...order.products, [x.productId]: round(num(prev) + x.over) }, invoiced: false }); showToast(`Added ${fmt(x.over)} to ${x.customer}'s order — marked not invoiced`, { undo: () => updateOrder(order.id, { products: { ...order.products }, invoiced: order.invoiced }) }); }}><Icon name="dollar" size={14} />Add to order</button>
              <button className="btn btn-sm btn-secondary" onClick={() => setWeighBack({ customer: x.customer, orderId: x.orderId, products: { [x.productId]: x.over } })}><Icon name="scale" size={14} />Weigh back</button>
              <button className="btn btn-sm btn-ghost" title="Already handled some other way" onClick={() => { updateOrder(order.id, { overageResolved: { ...(order.overageResolved || {}), [x.productId]: true } }); showToast('Marked settled', { undo: () => updateOrder(order.id, { overageResolved: order.overageResolved || {} }) }); }}>Settled</button>
            </div></td>
          </tr>; })}</tbody></table></div>
      </>}
      {negOnHand.length > 0 && <div className="toolbar" style={{ borderTop: '1px solid var(--border-soft)', display: 'block' }}>
        <div className="small" style={{ marginBottom: 6 }}><b>More delivered than ever received</b> — a receipt was probably never entered. Tap to see the history and fix it.</div>
        <div className="tags">{negOnHand.map(r => <button key={r.id} className="tag red" style={{ border: 0, cursor: 'pointer' }} onClick={() => setProductModal(r.id)}>{name(r.id)}: {fmt(r.onHand)} on hand</button>)}</div>
      </div>}
      {eq.overdue > 0 && <div className="toolbar small" style={{ borderTop: '1px solid var(--border-soft)' }}><Icon name="pump" size={16} /><b>{eq.overdue}</b> pump return{eq.overdue > 1 ? 's are' : ' is'} past due.<button className="btn-link" onClick={() => onNavigate('deliveries', null, { tab: 'equipment' })}>Review →</button></div>}
    </div>}

    {/* ── EQUIPMENT (always visible — item 13) ── */}
    <div className="card">
      <div className="card-header"><h3><Icon name="pump" size={16} />Pumps & totes</h3><span className="small muted">All years — equipment doesn't reset at year end</span></div>
      <div className="split">
        <Stat label="Pumps out" v={eq.out} />
        <Stat label="Returned" v={eq.back} color="var(--success)" />
        <Stat label="Still on farms" v={eq.held} color={eq.held ? 'var(--orange)' : 'var(--success)'} sub={`${eq.customersHolding} customer${eq.customersHolding !== 1 ? 's' : ''}`} />
        <Stat label="Overdue" v={eq.overdue} color={eq.overdue ? 'var(--danger)' : 'var(--text-3)'} />
        <Stat label="Totes out" v={eq.totesHeld} color={eq.totesHeld ? 'var(--purple)' : 'var(--success)'} sub={`${fmt(eq.totesBack)} of ${fmt(eq.totesOut)} back`} />
      </div>
    </div>

    {/* ── STATUS BREAKDOWN — each row opens Orders filtered to it ── */}
    <div className="card">
      <div className="card-header"><h3>Orders by status — {activeYear === 'all' ? 'all years' : 'FY ' + activeYear}</h3></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(200px,1fr))', gap: 8, padding: 12 }}>
        {STATUS_OPTIONS.map(s => { const c = yearOrders.filter(o => o.status === s.value).length; return <button key={s.value} className="btn btn-secondary" style={{ justifyContent: 'space-between' }} onClick={() => onNavigate('orders', null, { status: s.value })}>
          <StatusBadge value={s.value} /><b style={{ fontSize: 16 }}>{c}</b></button>; })}
      </div>
    </div>

    {orderModal && <OrderModal order={orderModal.order} onClose={() => setOrderModal(null)} onDeliver={o => { setOrderModal(null); setDeliver({ orderId: o.id }); }} />}
    {deliver && <NewDeliveryModal presetOrderId={deliver.orderId} onClose={() => setDeliver(null)} />}
    {weighBack && <ReturnModal preset={{ ...weighBack, reason: 'weigh-back' }} onClose={() => setWeighBack(null)} />}
    {productModal && <ProductDetailModal productId={productModal} onClose={() => setProductModal(null)} onNavigate={onNavigate} />}
  </div>;
}

function Panel({ title, onClose, children, action }) {
  return <div className="card fade-in" style={{ borderColor: 'var(--primary-light)' }}>
    <div className="card-header"><h3 style={{ color: 'var(--primary)' }}>{title}</h3><div className="row">{action}<button className="btn-icon plain" onClick={onClose} aria-label="Close"><Icon name="x" /></button></div></div>
    {children}
  </div>;
}
const Stat = ({ label, v, color, sub }) => <div><div className="stat-label">{label}</div><div className="stat-value" style={{ color }}>{fmt(v)}</div>{sub && <div className="tiny muted">{sub}</div>}</div>;

export function EquipmentTable({ rows, summary, onCustomer }) {
  const list = [...rows].filter(r => r.pumpsHeld > 0 || r.totesHeld > 0).sort((a, b) => b.pumpsHeld - a.pumpsHeld || a.customer.localeCompare(b.customer));
  if (!list.length) return <Empty icon="check">No pumps or totes are out.</Empty>;
  return <div className="table-wrap short"><table className="freeze"><thead><tr><th>Customer</th><th className="num">Pumps held</th><th className="num">Returned</th><th className="num">Totes held</th><th>Last out</th></tr></thead>
    <tbody>{list.map(r => <tr key={r.customer} className="click" onClick={() => onCustomer?.(r.customer)}>
      <td className="bold">{r.customer}{r.overdue > 0 && <span className="tag red" style={{ marginLeft: 6 }}>overdue</span>}</td>
      <td className="num" style={{ color: r.pumpsHeld ? 'var(--orange)' : undefined, fontWeight: 700 }}>{fmt(r.pumpsHeld)}</td>
      <td className="num muted">{fmt(r.pumpsReturned)} / {fmt(r.pumpsOut)}</td>
      <td className="num" style={{ color: r.totesHeld ? 'var(--purple)' : undefined }}>{fmt(r.totesHeld)}</td>
      <td className="nowrap">{fmtDate(r.lastOut)}</td></tr>)}</tbody>
    <tfoot><tr><td>Total</td><td className="num">{fmt(summary.held)}</td><td className="num">{fmt(summary.back)} / {fmt(summary.out)}</td><td className="num">{fmt(summary.totesHeld)}</td><td></td></tr></tfoot>
  </table></div>;
}

function SalesByProduct() {
  const { yearOrders, productsById } = useApp();
  const rows = useMemo(() => {
    const m = {};
    yearOrders.forEach(o => lines(o.products).forEach(([pid, q]) => { m[pid] = m[pid] || { pid, qty: 0, value: 0, orders: 0 }; m[pid].qty += q; m[pid].value += q * linePrice(o, pid, productsById); m[pid].orders++; }));
    return Object.values(m).sort((a, b) => b.value - a.value);
  }, [yearOrders, productsById]);
  const total = rows.reduce((s, r) => s + r.value, 0);
  if (!rows.length) return <Empty>No orders in this year yet.</Empty>;
  return <div className="table-wrap short"><table className="freeze"><thead><tr><th>Product</th><th className="num">Orders</th><th className="num">Qty</th><th className="num">Value</th><th className="hide-sm">Share</th></tr></thead>
    <tbody>{rows.map(r => <tr key={r.pid}><td className="bold">{productDisplayName(productsById[r.pid] || { name: r.pid })}</td><td className="num">{r.orders}</td><td className="num">{fmt(r.qty)}</td><td className="num"><Money v={r.value} /></td>
      <td className="hide-sm" style={{ width: 140 }}><div className="progress"><span style={{ width: (total ? r.value / total * 100 : 0) + '%', background: 'var(--primary-light)' }} /></div></td></tr>)}</tbody>
    <tfoot><tr><td>Total</td><td></td><td></td><td className="num"><Money v={total} /></td><td className="hide-sm"></td></tr></tfoot></table></div>;
}
