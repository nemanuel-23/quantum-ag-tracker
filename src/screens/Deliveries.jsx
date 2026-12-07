import React, { useState, useMemo } from 'react';
import { useApp } from '../state.jsx';
import { Icon, Search, Empty, useSort, Th, ProductTags, Modal, QtyInput, ProductLines } from '../ui/kit.jsx';
import { returnReasonLabel } from '../lib/constants.js';
import { fmt, fmtDate, num, lines, matches, productDisplayName, today, round } from '../lib/util.js';
import { NewDeliveryModal } from './delivery/NewDelivery.jsx';
import { TicketModal, ReturnTicketModal } from './delivery/Ticket.jsx';
import { ReturnModal } from './delivery/Returns.jsx';
import { EquipmentTable } from './Dashboard.jsx';

export default function Deliveries({ onNavigate, navArg }) {
  const { data, productsById, equipment, inYear, activeYear } = useApp();
  const [tab, setTab] = useState(navArg?.tab || 'deliveries');
  const [q, setQ] = useState('');
  const [newDel, setNewDel] = useState(false);
  const [newRet, setNewRet] = useState(false);
  const [ticket, setTicket] = useState(null);
  const [editDel, setEditDel] = useState(null);
  const [retView, setRetView] = useState(null);
  const [retEdit, setRetEdit] = useState(null);
  const s = useSort('date', 'desc');
  const all = Object.values(productsById);

  const deliveries = useMemo(() => {
    let r = data.deliveries.filter(d => lines(d.products).length || num(d.pumpsOut) || num(d.totes));
    r = r.filter(d => activeYear === 'all' || inYear({ date: d.date }));
    if (q) r = r.filter(d => matches(d.customer, q) || Object.keys(d.products || {}).some(p => matches(productDisplayName(productsById[p]), q)) || matches(d.notes || '', q));
    return s.sort(r, (d, k) => k === 'customer' ? d.customer : k === 'pumps' ? num(d.pumpsOut) : k === 'totes' ? num(d.totes) : d.date || '');
  }, [data.deliveries, q, s.sortKey, s.sortDir, activeYear, inYear]);
  const returns = useMemo(() => [...data.returns].filter(r => !q || matches(r.customer, q)).sort((a, b) => (b.date || '').localeCompare(a.date || '')), [data.returns, q]);
  const tickets = useMemo(() => [...data.deliveryTickets].filter(t => !q || matches(t.customer, q)).sort((a, b) => (b.date || '').localeCompare(a.date || '')), [data.deliveryTickets, q]);
  const outstanding = data.deliveries.filter(d => num(d.pumpsOut) > num(d.pumpsReturnedQty) || num(d.totes) > num(d.totesReturnedQty));

  const tabs = [
    { id: 'deliveries', label: 'Deliveries', n: deliveries.length },
    { id: 'returns', label: 'Returns', n: data.returns.length },
    { id: 'equipment', label: 'Pumps & totes', n: equipment.summary.held + equipment.summary.totesHeld },
    { id: 'tickets', label: 'Tickets', n: data.deliveryTickets.length }
  ];

  return <div className="fade-in">
    <div className="page-header">
      <div><h2>Deliveries</h2><p>Deliveries, returns, equipment out on farms</p></div>
      <div className="page-actions">
        <button className="btn btn-secondary" onClick={() => setNewRet(true)}><Icon name="undo" size={16} />New return</button>
        <button className="btn btn-primary" onClick={() => setNewDel(true)}><Icon name="truck" size={16} />New delivery</button>
      </div>
    </div>
    <div className="card">
      <div className="toolbar"><div className="seg" style={{ overflowX: 'auto', maxWidth: '100%' }}>{tabs.map(t => <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>{t.label} <span style={{ opacity: .7 }}>{t.n}</span></button>)}</div>
        {tab !== 'equipment' && <Search value={q} onChange={setQ} placeholder="Search customer, product, notes…" />}</div>
    </div>

    {tab === 'deliveries' && <div className="card has-cards">
      <div className="table-wrap tall"><table className="freeze">
        <thead><tr><Th label="Customer" k="customer" s={s} /><Th label="Date" k="date" s={s} /><th>Products</th><Th label="Pumps" k="pumps" s={s} className="num" /><Th label="Totes" k="totes" s={s} className="num" /><th>Signed</th><th></th></tr></thead>
        <tbody>{deliveries.length === 0 ? <tr><td colSpan="7"><Empty icon="truck">No deliveries {activeYear !== 'all' ? 'in FY ' + activeYear : ''}.</Empty></td></tr> : deliveries.map(d => <tr key={d.id} className="click" onClick={() => setTicket({ deliveryId: d.id })}>
          <td className="first-cell"><b>{d.customer}</b>{d.groupName && <div className="tiny muted">{d.groupName} group</div>}{d.deliveryNum > 1 && <div className="tiny muted">delivery #{d.deliveryNum}</div>}</td>
          <td className="nowrap">{fmtDate(d.date)}</td>
          <td><ProductTags products={d.products} allProducts={all} max={3} />{d.overage && <span className="tag red" style={{ marginTop: 3 }}>over-delivered</span>}</td>
          <td className="num">{num(d.pumpsOut) ? `${fmt(num(d.pumpsOut) - num(d.pumpsReturnedQty))}/${fmt(d.pumpsOut)} out` : '—'}</td>
          <td className="num">{num(d.totes) ? `${fmt(num(d.totes) - num(d.totesReturnedQty))}/${fmt(d.totes)} out` : '—'}</td>
          <td>{d.driverSig || d.customerSig ? <span className="tag green"><Icon name="check" size={12} />Signed</span> : <span className="faint small">—</span>}{(d.attachments || []).length > 0 && <span className="tag" style={{ marginLeft: 4 }}><Icon name="camera" size={12} />{d.attachments.length}</span>}</td>
          <td className="right nowrap" onClick={e => e.stopPropagation()}>
            <button className="btn btn-sm btn-secondary" onClick={() => setTicket({ deliveryId: d.id })}><Icon name="printer" size={14} />Ticket</button>{' '}
            <button className="btn-icon" onClick={() => setEditDel(d)} aria-label="Edit delivery"><Icon name="edit" size={15} /></button></td>
        </tr>)}</tbody>
      </table></div>
      <div className="cards">{deliveries.length === 0 ? <Empty icon="truck">No deliveries.</Empty> : deliveries.map(d => <div key={d.id} className="lcard">
        <div className="main-col" onClick={() => setTicket({ deliveryId: d.id })}>
          <div className="title">{d.customer}</div>
          <div className="meta">{fmtDate(d.date)}{num(d.pumpsOut) > 0 && <span className="tag orange">{fmt(d.pumpsOut)} pumps</span>}{num(d.totes) > 0 && <span className="tag purple">{fmt(d.totes)} totes</span>}{(d.driverSig || d.customerSig) && <span className="tag green">signed</span>}</div>
          <div style={{ marginTop: 6 }}><ProductTags products={d.products} allProducts={all} max={3} /></div>
        </div>
        <div className="actions"><button className="btn-icon" onClick={() => setEditDel(d)} aria-label="Edit"><Icon name="edit" size={16} /></button></div>
      </div>)}</div>
    </div>}

    {tab === 'returns' && <div className="card">
      {returns.length === 0 ? <Empty icon="undo">No returns yet. Use <b>New return</b> when product comes back — it goes back into stock.</Empty> :
        <div className="table-wrap tall"><table className="freeze"><thead><tr><th>Customer</th><th>Date</th><th>Products</th><th>Reason</th><th className="hide-sm">Received by</th><th></th></tr></thead>
          <tbody>{returns.map(r => <tr key={r.id} className="click" onClick={() => setRetView(r)}>
            <td className="first-cell bold">{r.customer}</td><td className="nowrap">{fmtDate(r.date)}</td><td><ProductTags products={r.products} allProducts={all} max={3} /></td>
            <td><span className={'tag' + (r.reason === 'weigh-back' ? ' orange' : '')}>{returnReasonLabel(r.reason)}</span>{r.orderId && <div className="tiny muted">linked to order</div>}</td>
            <td className="hide-sm">{r.receivedBy || '—'}</td>
            <td className="right nowrap" onClick={e => e.stopPropagation()}><button className="btn-icon" onClick={() => setRetEdit(r)} aria-label="Edit return"><Icon name="edit" size={15} /></button></td>
          </tr>)}</tbody></table></div>}
    </div>}

    {tab === 'equipment' && <>
      <div className="card"><div className="card-header"><h3>By customer</h3><span className="small muted">{fmt(equipment.summary.held)} pumps · {fmt(equipment.summary.totesHeld)} totes still out</span></div>
        <EquipmentTable rows={equipment.rows} summary={equipment.summary} onCustomer={c => onNavigate('customer', c)} /></div>
      <div className="card"><div className="card-header"><h3>Check equipment back in</h3></div>
        {outstanding.length === 0 ? <Empty icon="check">Everything is back.</Empty> : <EquipmentCheckIn rows={outstanding} />}</div>
    </>}

    {tab === 'tickets' && <div className="card">
      {tickets.length === 0 ? <Empty>No tickets yet.</Empty> : <div className="table-wrap tall"><table className="freeze"><thead><tr><th>Customer</th><th>Date</th><th>Products</th><th>Signed</th></tr></thead>
        <tbody>{tickets.map(t => <tr key={t.id} className="click" onClick={() => setTicket({ ticketId: t.id })}>
          <td className="first-cell bold">{t.customer}</td><td className="nowrap">{fmtDate(t.date)}</td><td><ProductTags products={t.products} allProducts={all} max={3} /></td>
          <td>{t.driverSig || t.customerSig ? <span className="tag green">Signed</span> : '—'}</td></tr>)}</tbody></table></div>}
    </div>}

    {newDel && <NewDeliveryModal onClose={() => setNewDel(false)} />}
    {newRet && <ReturnModal onClose={() => setNewRet(false)} />}
    {ticket && <TicketModal {...ticket} onClose={() => setTicket(null)} />}
    {editDel && <EditDeliveryModal delivery={editDel} onClose={() => setEditDel(null)} />}
    {retView && <ReturnTicketModal ret={retView} onClose={() => setRetView(null)} />}
    {retEdit && <ReturnModal ret={retEdit} onClose={() => setRetEdit(null)} />}
  </div>;
}

function EquipmentCheckIn({ rows }) {
  const { returnEquipment, showToast } = useApp();
  const [partial, setPartial] = useState(null);
  return <>
    <div className="table-wrap"><table className="freeze"><thead><tr><th>Customer</th><th>Delivered</th><th className="num">Pumps out</th><th>Due</th><th className="num">Totes out</th><th></th></tr></thead>
      <tbody>{rows.sort((a, b) => (a.pumpsReturnDate || 'z').localeCompare(b.pumpsReturnDate || 'z')).map(d => {
        const p = num(d.pumpsOut) - num(d.pumpsReturnedQty), t = num(d.totes) - num(d.totesReturnedQty);
        const overdue = p > 0 && d.pumpsReturnDate && d.pumpsReturnDate < today();
        return <tr key={d.id}>
          <td className="first-cell bold">{d.customer}</td><td className="nowrap">{fmtDate(d.date)}</td>
          <td className="num" style={{ color: p ? 'var(--orange)' : undefined, fontWeight: 600 }}>{p ? `${fmt(p)} of ${fmt(d.pumpsOut)}` : '—'}</td>
          <td className="nowrap" style={{ color: overdue ? 'var(--danger)' : undefined }}>{p && d.pumpsReturnDate ? fmtDate(d.pumpsReturnDate) + (overdue ? ' · overdue' : '') : '—'}</td>
          <td className="num" style={{ color: t ? 'var(--purple)' : undefined, fontWeight: 600 }}>{t ? `${fmt(t)} of ${fmt(d.totes)}` : '—'}</td>
          <td className="right"><div className="row" style={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            {p > 0 && <button className="btn btn-sm btn-success" onClick={() => { returnEquipment(d.id, 'pumps', p); showToast(`${fmt(p)} pump${p !== 1 ? 's' : ''} checked in — ${d.customer}`); }}>Pumps back</button>}
            {t > 0 && <button className="btn btn-sm btn-success" onClick={() => { returnEquipment(d.id, 'totes', t); showToast(`${fmt(t)} tote${t !== 1 ? 's' : ''} checked in — ${d.customer}`); }}>Totes back</button>}
            <button className="btn btn-sm btn-secondary" onClick={() => setPartial({ d, p, t })}>Some…</button>
          </div></td>
        </tr>; })}</tbody></table></div>
    {partial && <PartialReturn info={partial} onClose={() => setPartial(null)} />}
  </>;
}

function PartialReturn({ info, onClose }) {
  const { returnEquipment, showToast } = useApp();
  const [p, setP] = useState(0), [t, setT] = useState(0);
  const valid = (p > 0 || t > 0) && p <= info.p && t <= info.t;
  return <Modal title={`Check in — ${info.d.customer}`} onClose={onClose}
    footer={<><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-success" disabled={!valid} onClick={() => { if (p) returnEquipment(info.d.id, 'pumps', p); if (t) returnEquipment(info.d.id, 'totes', t); showToast('Equipment checked in'); onClose(); }}>Check in</button></>}>
    <div className="grid2 keep">
      {info.p > 0 && <div className="form-group"><label>Pumps back (of {fmt(info.p)} out)</label><QtyInput className="" value={p} onChange={setP} autoFocus /></div>}
      {info.t > 0 && <div className="form-group"><label>Totes back (of {fmt(info.t)} out)</label><QtyInput className="" value={t} onChange={setT} /></div>}
    </div>
    {!valid && (p > info.p || t > info.t) && <div className="note danger">Can't check in more than is out.</div>}
  </Modal>;
}

// Fix a delivery after the fact: wrong qty, wrong date, forgot pumps. v6 had no way to
// correct or remove a delivery, which is how bad rows (like a duplicate Defend jug) stuck.
export function EditDeliveryModal({ delivery, onClose }) {
  const { productsAZ, productsById, updateDelivery, deleteDelivery, data } = useApp();
  const order = data.orders.find(o => o.id === delivery.orderId);
  const [date, setDate] = useState(delivery.date || today());
  const [products, setProducts] = useState(() => ({ ...(delivery.products || {}) }));
  const [notes, setNotes] = useState(delivery.notes || '');
  const [pumpsOut, setPumpsOut] = useState(num(delivery.pumpsOut));
  const [pumpsBack, setPumpsBack] = useState(num(delivery.pumpsReturnedQty));
  const [pumpsDue, setPumpsDue] = useState(delivery.pumpsReturnDate || '');
  const [totes, setTotes] = useState(num(delivery.totes));
  const [totesBack, setTotesBack] = useState(num(delivery.totesReturnedQty));
  const save = () => {
    const clean = Object.fromEntries(Object.entries(products).filter(([, q]) => num(q) > 0).map(([p, q]) => [p, round(num(q))]));
    updateDelivery(delivery.id, { date, products: clean, notes: notes.trim() || undefined, pumpsOut, pumpsReturnedQty: Math.min(pumpsBack, pumpsOut), pumpsReturned: pumpsOut > 0 && pumpsBack >= pumpsOut, pumpsReturnDate: pumpsDue, totes, totesReturnedQty: Math.min(totesBack, totes), totesReturned: totes > 0 && totesBack >= totes });
    onClose();
  };
  return <Modal size="wide" title={`Edit delivery — ${delivery.customer}`} subtitle={order ? `Order of ${fmtDate(order.date)}` : 'Not linked to an order'} onClose={onClose}
    footer={<><button className="btn btn-ghost" style={{ color: 'var(--danger)' }} onClick={() => { if (confirm('Delete this delivery? Stock and the order\'s delivered amounts will be recalculated.')) { deleteDelivery(delivery.id); onClose(); } }}><Icon name="trash" size={15} />Delete</button>
      <span className="spacer" /><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save}>Save</button></>}>
    <div className="form-group" style={{ maxWidth: 200 }}><label>Delivery date</label><input type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
    <div className="label">Products delivered</div>
    <ProductLines products={productsAZ} value={products} onChange={setProducts} lineMeta={p => order ? `ordered ${fmt(num(order.products?.[p.id]))}` : ''} />
    <div className="grid3" style={{ marginTop: 14 }}>
      <div className="form-group"><label>Pumps out</label><QtyInput className="" value={pumpsOut} onChange={setPumpsOut} /></div>
      <div className="form-group"><label>Pumps returned</label><QtyInput className="" value={pumpsBack} onChange={setPumpsBack} /></div>
      <div className="form-group"><label>Pumps due back</label><input type="date" value={pumpsDue} onChange={e => setPumpsDue(e.target.value)} /></div>
      <div className="form-group"><label>Totes out</label><QtyInput className="" value={totes} onChange={setTotes} /></div>
      <div className="form-group"><label>Totes returned</label><QtyInput className="" value={totesBack} onChange={setTotesBack} /></div>
    </div>
    <div className="form-group"><label>Notes</label><textarea rows="2" value={notes} onChange={e => setNotes(e.target.value)} /></div>
  </Modal>;
}
