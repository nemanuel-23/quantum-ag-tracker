import React, { useState, useMemo } from 'react';
import { useApp } from '../state.jsx';
import { Icon, Search, Empty, useSort, Th, Modal, StatusBadge, Money, ProductTags } from '../ui/kit.jsx';
import { fmt, fmtDate, num, lines, matches, productDisplayName, telHref, smsHref, formatPhone, money } from '../lib/util.js';
import { returnReasonLabel } from '../lib/constants.js';
import { OrderModal } from './OrderModal.jsx';
import { NewDeliveryModal } from './delivery/NewDelivery.jsx';
import { ReturnModal } from './delivery/Returns.jsx';
import { TicketModal } from './delivery/Ticket.jsx';

function useCustomerRows() {
  const { data, ledger, equipment, valueOf } = useApp();
  return useMemo(() => {
    const byCust = {};
    data.orders.forEach(o => { (byCust[o.customer] = byCust[o.customer] || []).push(o); });
    return data.customers.map(name => {
      const orders = byCust[name] || [];
      const latest = [...orders].sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
      const eq = equipment.byCustomer[name];
      const group = data.customerGroups.find(g => g.members.includes(name));
      return {
        name, orders, latest, group: group?.name || '', phone: data.customerMeta[name]?.phone || '',
        open: orders.filter(o => lines(o.products).length && !ledger.isFullyDelivered(o.id)).length,
        unbilled: orders.filter(o => !o.invoiced).reduce((s, o) => s + valueOf(o), 0),
        pumps: eq?.pumpsHeld || 0, pumpsOut: eq?.pumpsOut || 0, totes: eq?.totesHeld || 0
      };
    });
  }, [data, ledger, equipment, valueOf]);
}

export default function Customers({ onNavigate }) {
  const { data, addCustomer } = useApp();
  const rows = useCustomerRows();
  const [q, setQ] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [add, setAdd] = useState(false);
  const [contact, setContact] = useState(null);
  const s = useSort('name');
  const list = useMemo(() => {
    let r = rows.filter(c => showAll || c.orders.length || c.phone);
    if (q) r = rows.filter(c => matches(c.name, q) || (c.phone && c.phone.replace(/\D/g, '').includes(q.replace(/\D/g, '') || '§')));
    return s.sort(r, (c, k) => k === 'name' ? c.name : k === 'group' ? c.group : k === 'latest' ? c.latest?.date || '' : num(c[k] ?? c.orders.length));
  }, [rows, q, showAll, s.sortKey, s.sortDir]);
  const groupRows = useMemo(() => data.customerGroups.map(g => {
    const ms = rows.filter(c => g.members.includes(c.name));
    const tp = {}; ms.forEach(m => m.orders.forEach(o => lines(o.products).forEach(([p, q]) => { tp[p] = num(tp[p]) + q; })));
    return { ...g, ms, tp, pumps: ms.reduce((s, m) => s + m.pumps, 0), totes: ms.reduce((s, m) => s + m.totes, 0), open: ms.reduce((s, m) => s + m.open, 0) };
  }), [data.customerGroups, rows]);
  const totals = list.reduce((t, c) => ({ pumps: t.pumps + c.pumps, totes: t.totes + c.totes, open: t.open + c.open, unbilled: t.unbilled + c.unbilled }), { pumps: 0, totes: 0, open: 0, unbilled: 0 });

  return <div className="fade-in">
    <div className="page-header">
      <div><h2>Customers</h2><p>{rows.filter(c => c.orders.length).length} with orders · {rows.length} total</p></div>
      <div className="page-actions"><button className="btn btn-primary" onClick={() => setAdd(true)}><Icon name="plus" size={16} />Add customer</button></div>
    </div>
    <div className="card"><div className="toolbar"><Search value={q} onChange={setQ} placeholder="Search name or phone…" />
      <label className="check small"><input type="checkbox" checked={showAll} onChange={e => setShowAll(e.target.checked)} />Include customers with no orders</label></div></div>

    {/* item 5: all customers first … */}
    <div className="card has-cards">
      <div className="table-wrap tall"><table className="freeze">
        <thead><tr><Th label="Customer" k="name" s={s} /><th>Phone</th><Th label="Group" k="group" s={s} /><Th label="Orders" k="orders" s={s} className="num" /><Th label="Open" k="open" s={s} className="num" />
          <Th label="Pumps out" k="pumps" s={s} className="num" /><Th label="Totes out" k="totes" s={s} className="num" /><Th label="Not invoiced" k="unbilled" s={s} className="num" /><Th label="Latest" k="latest" s={s} /></tr></thead>
        <tbody>{list.length === 0 ? <tr><td colSpan="9"><Empty icon="users">No customers match.</Empty></td></tr> : list.map(c => <tr key={c.name} className="click" onClick={() => onNavigate('customer', c.name)}>
          <td className="first-cell bold">{c.name}</td>
          <td className="nowrap" onClick={e => e.stopPropagation()}>{c.phone ? <a href={telHref(c.phone)}>{c.phone}</a> : <button className="btn-link small" onClick={() => setContact(c.name)}>+ add</button>}</td>
          <td>{c.group ? <span className="tag blue">{c.group}</span> : <span className="faint">—</span>}</td>
          <td className="num">{c.orders.length || '—'}</td><td className={'num' + (c.open ? ' warn bold' : ' faint')}>{c.open || '—'}</td>
          <td className="num" style={{ color: c.pumps ? 'var(--orange)' : undefined, fontWeight: c.pumps ? 700 : 400 }}>{c.pumps || '—'}</td>
          <td className="num" style={{ color: c.totes ? 'var(--purple)' : undefined }}>{c.totes || '—'}</td>
          <td className="num">{c.unbilled ? <Money v={c.unbilled} /> : '—'}</td>
          <td className="nowrap">{c.latest ? fmtDate(c.latest.date) : '—'}</td>
        </tr>)}</tbody>
        <tfoot><tr><td>{list.length} customers</td><td></td><td></td><td></td><td className="num">{totals.open}</td><td className="num">{fmt(totals.pumps)}</td><td className="num">{fmt(totals.totes)}</td><td className="num"><Money v={totals.unbilled} /></td><td></td></tr></tfoot>
      </table></div>
      <div className="cards">{list.map(c => <div key={c.name} className="lcard">
        <div className="main-col" onClick={() => onNavigate('customer', c.name)}><div className="title">{c.name}</div>
          <div className="meta">{c.group && <span className="tag blue">{c.group}</span>}{c.orders.length} orders{c.open ? <span className="tag orange">{c.open} open</span> : null}{c.pumps ? <span className="tag orange">{c.pumps} pumps</span> : null}{c.totes ? <span className="tag purple">{c.totes} totes</span> : null}</div></div>
        <div className="actions">{c.phone && <a className="btn-icon" href={telHref(c.phone)} aria-label={'Call ' + c.name}><Icon name="phone" size={17} /></a>}</div>
      </div>)}</div>
    </div>

    {/* … groups at the bottom */}
    {groupRows.length > 0 && <>
      <h3 className="small muted" style={{ textTransform: 'uppercase', letterSpacing: '.5px', margin: '22px 0 10px' }}>Customer groups</h3>
      {groupRows.map(g => <div className="card" key={g.id}>
        <div className="card-header"><h3 style={{ color: 'var(--primary)' }}>{g.name}</h3><span className="small muted">{g.ms.length} members · {g.open} open · {fmt(g.pumps)} pumps · {fmt(g.totes)} totes out</span></div>
        <div className="table-wrap free"><table className="freeze"><thead><tr><th>Member</th><th>Phone</th><th className="num">Orders</th><th className="num">Open</th><th className="num">Pumps out</th><th className="num">Totes out</th></tr></thead>
          <tbody>{g.ms.map(m => <tr key={m.name} className="click" onClick={() => onNavigate('customer', m.name)}><td className="first-cell bold">{m.name}</td><td>{m.phone ? <a href={telHref(m.phone)} onClick={e => e.stopPropagation()}>{m.phone}</a> : '—'}</td><td className="num">{m.orders.length}</td><td className="num">{m.open || '—'}</td><td className="num">{m.pumps || '—'}</td><td className="num">{m.totes || '—'}</td></tr>)}</tbody>
          <tfoot><tr><td>Group total</td><td></td><td className="num">{g.ms.reduce((s, m) => s + m.orders.length, 0)}</td><td className="num">{g.open}</td><td className="num">{fmt(g.pumps)}</td><td className="num">{fmt(g.totes)}</td></tr></tfoot></table></div>
      </div>)}
    </>}

    {add && <AddCustomerModal onClose={() => setAdd(false)} onDone={n => onNavigate('customer', n)} />}
    {contact && <ContactModal name={contact} onClose={() => setContact(null)} />}
  </div>;
}

function AddCustomerModal({ onClose, onDone }) {
  const { data, addCustomer } = useApp();
  const [name, setName] = useState(''); const [phone, setPhone] = useState(''); const [email, setEmail] = useState('');
  const exists = data.customers.some(c => c.toLowerCase() === name.trim().toLowerCase());
  const save = () => { const n = name.trim(); if (!n || exists) return; addCustomer(n, phone || email ? { phone: formatPhone(phone), email: email.trim() } : null); onClose(); onDone?.(n); };
  return <Modal title="Add customer" onClose={onClose} footer={<><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!name.trim() || exists} onClick={save}>Add customer</button></>}>
    <div className="form-group"><label>Name</label><input value={name} onChange={e => setName(e.target.value)} autoFocus placeholder="Farm or person" />{exists && <div className="small" style={{ color: 'var(--danger)', marginTop: 4 }}>Already a customer</div>}</div>
    <div className="form-group"><label>Phone</label><input type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} onBlur={() => setPhone(formatPhone(phone))} placeholder="(402) 555-0123" /></div>
    <div className="form-group"><label>Email</label><input type="email" value={email} onChange={e => setEmail(e.target.value)} /></div>
  </Modal>;
}

// item 5.1 — phone, email, notes on the customer account
export function ContactModal({ name, onClose }) {
  const { data, setCustomerMeta, showToast } = useApp();
  const m = data.customerMeta[name] || {};
  const [phone, setPhone] = useState(m.phone || ''); const [phone2, setPhone2] = useState(m.phone2 || '');
  const [email, setEmail] = useState(m.email || ''); const [address, setAddress] = useState(m.address || ''); const [notes, setNotes] = useState(m.notes || '');
  const save = () => { setCustomerMeta(name, { phone: formatPhone(phone), phone2: formatPhone(phone2), email: email.trim(), address: address.trim(), notes: notes.trim() }); showToast('Contact saved'); onClose(); };
  return <Modal title={`Contact — ${name}`} onClose={onClose} footer={<><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save}>Save</button></>}>
    <div className="grid2">
      <div className="form-group"><label>Phone</label><input type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} onBlur={() => setPhone(formatPhone(phone))} autoFocus placeholder="(402) 555-0123" /></div>
      <div className="form-group"><label>Second phone</label><input type="tel" inputMode="tel" value={phone2} onChange={e => setPhone2(e.target.value)} onBlur={() => setPhone2(formatPhone(phone2))} /></div>
    </div>
    <div className="form-group"><label>Email</label><input type="email" value={email} onChange={e => setEmail(e.target.value)} /></div>
    <div className="form-group"><label>Address / delivery location</label><input value={address} onChange={e => setAddress(e.target.value)} placeholder="Yard, shed, road…" /></div>
    <div className="form-group"><label>Notes</label><textarea rows="3" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Gate code, best time to call…" /></div>
  </Modal>;
}

export function CustomerDetail({ name, onNavigate }) {
  const app = useApp();
  const { data, ledger, equipment, productsById, valueOf, renameCustomer, deleteCustomer, showToast } = app;
  const [modal, setModal] = useState(null);
  const orders = useMemo(() => data.orders.filter(o => o.customer === name).sort((a, b) => (b.date || '').localeCompare(a.date || '')), [data.orders, name]);
  const deliveries = useMemo(() => data.deliveries.filter(d => d.customer === name).sort((a, b) => (b.date || '').localeCompare(a.date || '')), [data.deliveries, name]);
  const returns = data.returns.filter(r => r.customer === name);
  const meta = data.customerMeta[name] || {};
  const eq = equipment.byCustomer[name];
  const group = data.customerGroups.find(g => g.members.includes(name));
  // Per-product position for this customer: ordered / delivered / still owed.
  const position = useMemo(() => {
    const m = {};
    orders.forEach(o => { const del = ledger.orderDelivered(o.id); const owed = ledger.orderOwedFor(o.id);
      lines(o.products).forEach(([p, q]) => { m[p] = m[p] || { ord: 0, del: 0, owed: 0 }; m[p].ord += q; m[p].owed += num(owed[p]); });
      Object.entries(del).forEach(([p, q]) => { m[p] = m[p] || { ord: 0, del: 0, owed: 0 }; m[p].del += num(q); }); });
    returns.forEach(r => lines(r.products).forEach(([p, q]) => { m[p] = m[p] || { ord: 0, del: 0, owed: 0 }; m[p].ret = num(m[p].ret) + q; }));
    return Object.entries(m).sort((a, b) => productDisplayName(productsById[a[0]]).localeCompare(productDisplayName(productsById[b[0]])));
  }, [orders, returns, ledger, productsById]);
  if (!data.customers.includes(name) && !orders.length) return <Empty>Customer not found. <button className="btn-link" onClick={() => onNavigate('customers')}>Back to customers</button></Empty>;
  const unbilled = orders.filter(o => !o.invoiced).reduce((s, o) => s + valueOf(o), 0);
  const open = orders.filter(o => lines(o.products).length && !ledger.isFullyDelivered(o.id));

  return <div className="fade-in">
    <div className="page-header">
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <button className="btn-icon" onClick={() => history.length > 1 ? history.back() : onNavigate('customers')} aria-label="Back"><Icon name="back" /></button>
        <div><h2>{name}</h2>
          <div className="row wrap small muted" style={{ marginTop: 4 }}>
            {group && <span className="tag blue">{group.name} group</span>}
            {meta.phone ? <><a className="tag green" href={telHref(meta.phone)}><Icon name="phone" size={12} />{meta.phone}</a><a className="tag" href={smsHref(meta.phone)}><Icon name="msg" size={12} />Text</a></> : null}
            {meta.email && <a className="tag" href={'mailto:' + meta.email}>{meta.email}</a>}
            <button className="btn-link small" onClick={() => setModal({ t: 'contact' })}>{meta.phone ? 'Edit contact' : '+ Add phone'}</button>
          </div>
          {(meta.address || meta.notes) && <div className="small muted" style={{ marginTop: 6, maxWidth: 560 }}>{meta.address}{meta.address && meta.notes ? ' · ' : ''}{meta.notes}</div>}
        </div>
      </div>
      <div className="page-actions">
        <button className="btn btn-secondary" onClick={() => setModal({ t: 'order' })}><Icon name="plus" size={15} />Order</button>
        <button className="btn btn-success" disabled={!open.length} onClick={() => setModal({ t: 'deliver' })}><Icon name="truck" size={15} />Deliver</button>
        <button className="btn btn-secondary" onClick={() => setModal({ t: 'return' })}><Icon name="undo" size={15} />Return</button>
      </div>
    </div>

    <div className="card"><div className="split">
      <div><div className="stat-label">Orders</div><div className="stat-value">{orders.length}</div><div className="tiny muted">{open.length} open</div></div>
      <div><div className="stat-label">Not invoiced</div><div className="stat-value" style={{ color: unbilled ? 'var(--purple)' : undefined }}>{money(unbilled)}</div></div>
      <div><div className="stat-label">Pumps out</div><div className="stat-value" style={{ color: eq?.pumpsHeld ? 'var(--orange)' : 'var(--success)' }}>{fmt(eq?.pumpsHeld || 0)}</div><div className="tiny muted">{fmt(eq?.pumpsReturned || 0)} of {fmt(eq?.pumpsOut || 0)} back</div></div>
      <div><div className="stat-label">Totes out</div><div className="stat-value" style={{ color: eq?.totesHeld ? 'var(--purple)' : 'var(--success)' }}>{fmt(eq?.totesHeld || 0)}</div></div>
    </div></div>

    {position.length > 0 && <div className="card"><div className="card-header"><h3>Products — all orders</h3></div>
      <div className="table-wrap free"><table className="freeze"><thead><tr><th>Product</th><th className="num">Ordered</th><th className="num">Delivered</th><th className="num">Returned</th><th className="num">Still owed</th></tr></thead>
        <tbody>{position.map(([p, v]) => <tr key={p}><td className="first-cell bold">{productDisplayName(productsById[p] || { name: p })}</td><td className="num">{fmt(v.ord)}</td><td className="num pos">{fmt(v.del)}</td><td className="num">{v.ret ? fmt(v.ret) : '—'}</td>
          <td className={'num bold' + (v.owed ? ' warn' : '')}>{v.owed ? fmt(v.owed) : v.del > v.ord ? <span className="neg">+{fmt(v.del - v.ord)} over</span> : '✓'}</td></tr>)}</tbody></table></div></div>}

    <div className="card"><div className="card-header"><h3>Orders</h3></div>
      {orders.length === 0 ? <Empty>No orders yet.</Empty> : <div className="table-wrap free"><table className="freeze"><thead><tr><th>Date</th><th>Products</th><th>Status</th><th>Invoiced</th><th className="num">Value</th></tr></thead>
        <tbody>{orders.map(o => <tr key={o.id} className="click" onClick={() => setModal({ t: 'order', order: o })}>
          <td className="first-cell nowrap bold">{fmtDate(o.date)}</td><td><ProductTags products={o.products} allProducts={Object.values(productsById)} max={4} /></td>
          <td><StatusBadge value={o.status} /></td><td>{o.invoiced ? <span className="tag green">Yes</span> : <span className="tag">No</span>}</td><td className="num"><Money v={valueOf(o)} /></td></tr>)}</tbody></table></div>}
    </div>

    {deliveries.length > 0 && <div className="card"><div className="card-header"><h3>Deliveries</h3></div>
      <div className="table-wrap free"><table className="freeze"><thead><tr><th>Date</th><th>Products</th><th>Pumps</th><th>Totes</th><th className="hide-sm">Notes</th></tr></thead>
        <tbody>{deliveries.map(d => <tr key={d.id} className="click" onClick={() => setModal({ t: 'ticket', id: d.id })}>
          <td className="first-cell nowrap bold">{fmtDate(d.date)}</td><td><ProductTags products={d.products} allProducts={Object.values(productsById)} max={4} /></td>
          <td>{num(d.pumpsOut) ? `${fmt(num(d.pumpsReturnedQty))}/${fmt(d.pumpsOut)} back` : '—'}</td><td>{num(d.totes) ? `${fmt(num(d.totesReturnedQty))}/${fmt(d.totes)} back` : '—'}</td>
          <td className="hide-sm small">{d.notes || '—'}</td></tr>)}</tbody></table></div></div>}

    {returns.length > 0 && <div className="card"><div className="card-header"><h3>Returns</h3></div>
      <div className="table-wrap free"><table className="freeze"><thead><tr><th>Date</th><th>Products</th><th>Reason</th></tr></thead>
        <tbody>{returns.map(r => <tr key={r.id} className="click" onClick={() => setModal({ t: 'return', ret: r })}><td className="first-cell nowrap bold">{fmtDate(r.date)}</td><td><ProductTags products={r.products} allProducts={Object.values(productsById)} /></td><td>{returnReasonLabel(r.reason)}</td></tr>)}</tbody></table></div></div>}

    <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
      <button className="btn btn-sm btn-ghost" onClick={() => { const n = prompt('Rename customer — every order, delivery and return moves with it:', name); if (n && n.trim() && n.trim() !== name) { if (data.customers.includes(n.trim())) return alert('A customer with that name already exists.'); renameCustomer(name, n.trim()); onNavigate('customer', n.trim()); } }}>Rename</button>
      {!orders.length && !deliveries.length && <button className="btn btn-sm btn-ghost" style={{ color: 'var(--danger)' }} onClick={() => { if (confirm('Remove ' + name + '?')) { deleteCustomer(name); onNavigate('customers'); } }}>Remove</button>}
    </div>

    {modal?.t === 'contact' && <ContactModal name={name} onClose={() => setModal(null)} />}
    {modal?.t === 'order' && <OrderModal order={modal.order} presetCustomer={name} onClose={() => setModal(null)} onDeliver={o => setModal({ t: 'deliver', orderIds: [o.id] })} />}
    {modal?.t === 'deliver' && <NewDeliveryModal presetCustomer={name} presetOrderIds={modal.orderIds} onClose={() => setModal(null)} />}
    {modal?.t === 'return' && <ReturnModal preset={{ customer: name }} ret={modal.ret} onClose={() => setModal(null)} />}
    {modal?.t === 'ticket' && <TicketModal deliveryId={modal.id} onClose={() => setModal(null)} />}
  </div>;
}
