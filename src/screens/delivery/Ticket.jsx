import React, { useMemo } from 'react';
import { useApp } from '../../state.jsx';
import { Modal, Icon } from '../../ui/kit.jsx';
import { fmt, fmtDate, num, lines, productDisplayName } from '../../lib/util.js';
import { returnReasonLabel as reasonLabel } from '../../lib/constants.js';
import { AttachmentThumb } from './Photos.jsx';

// Print only the ticket: hide the app, print, restore.
export function printNode() {
  document.body.classList.add('printing');
  setTimeout(() => { window.print(); setTimeout(() => document.body.classList.remove('printing'), 300); }, 50);
}

// A delivery ticket can be opened from a saved ticket (ticketId), from a single delivery
// row (deliveryId — older records that pre-date ticket links), or straight after saving.
export function TicketModal({ ticketId, deliveryId, onClose, justSaved }) {
  const { data, productsById, showToast } = useApp();
  const t = useMemo(() => {
    if (ticketId) return data.deliveryTickets.find(x => x.id === ticketId);
    const d = data.deliveries.find(x => x.id === deliveryId);
    if (!d) return null;
    if (d.ticketId) { const tk = data.deliveryTickets.find(x => x.id === d.ticketId); if (tk) return tk; }
    return { ...d, orderIds: [d.orderId] };
  }, [ticketId, deliveryId, data]);
  if (!t) return <Modal title="Ticket" onClose={onClose}><p className="muted">This ticket no longer exists.</p></Modal>;
  const rows = lines(t.products);
  const total = rows.reduce((s, [, q]) => s + q, 0);
  const name = pid => productDisplayName(productsById[pid] || { name: pid });
  const shareText = `Quantum Ag delivery — ${t.customer}, ${fmtDate(t.date)}\n` + rows.map(([p, q]) => `• ${name(p)}: ${fmt(q)}`).join('\n') +
    (num(t.pumpsOut) ? `\nPumps out: ${fmt(t.pumpsOut)}${t.pumpsReturnDate ? ' (due back ' + fmtDate(t.pumpsReturnDate) + ')' : ''}` : '') + (num(t.totes) ? `\nTotes: ${fmt(t.totes)}` : '') + (t.notes ? `\nNotes: ${t.notes}` : '');
  const share = async () => {
    try { if (navigator.share) await navigator.share({ title: 'Delivery ticket', text: shareText }); else { await navigator.clipboard.writeText(shareText); showToast('Ticket copied — paste it into a text or email'); } } catch {}
  };
  return <Modal size="wide" title={justSaved ? 'Delivery recorded ✓' : 'Delivery ticket'} onClose={onClose}
    footer={<><button className="btn btn-secondary" onClick={share}><Icon name="share" size={15} />Share / text</button><span className="spacer" />
      <button className="btn btn-secondary" onClick={onClose}>{justSaved ? 'Done' : 'Close'}</button>
      <button className="btn btn-primary" onClick={printNode}><Icon name="printer" size={15} />Print / PDF</button></>}>
    <div className="ticket-sheet">
      <div style={{ textAlign: 'center', paddingBottom: 12, borderBottom: '2px solid #0f172a', marginBottom: 16 }}>
        <h2>Quantum Ag — Delivery Ticket</h2><div className="small muted">BWF product delivery</div></div>
      <div className="grid2" style={{ gap: 6, marginBottom: 14 }}>
        <div><b>Customer:</b> {t.customer}</div><div><b>Date:</b> {fmtDate(t.date)}</div>
        {t.deliveredBy && <div><b>Delivered by:</b> {t.deliveredBy}</div>}
        {num(t.pumpsOut) > 0 && <div><b>Pumps out:</b> {fmt(t.pumpsOut)}{t.pumpsReturnDate ? ` — return by ${fmtDate(t.pumpsReturnDate)}` : ''}</div>}
        {num(t.totes) > 0 && <div><b>Totes:</b> {fmt(t.totes)}</div>}
      </div>
      {rows.length > 0 && <table style={{ marginBottom: 12 }}><thead><tr><th>Product</th><th className="num">Quantity</th></tr></thead>
        <tbody>{rows.map(([p, q]) => <tr key={p}><td>{name(p)}</td><td className="num bold">{fmt(q)}</td></tr>)}</tbody>
        <tfoot><tr><td className="bold">Total units</td><td className="num bold">{fmt(total)}</td></tr></tfoot></table>}
      {t.overage && Object.keys(t.overage).length > 0 && <div className="note danger" style={{ margin: '10px 0' }}>
        <b>Delivered above ordered quantity — to be invoiced or weighed back:</b>
        <ul style={{ margin: '4px 0 0 18px' }}>{Object.entries(t.overage).map(([p, q]) => <li key={p}>{name(p)}: +{fmt(q)}</li>)}</ul></div>}
      {t.notes && <div className="note" style={{ background: '#f8fafc', color: 'var(--text)', borderColor: 'var(--border)', margin: '10px 0' }}><b className="small muted">NOTES</b><div style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{t.notes}</div></div>}
      {(t.attachments || []).length > 0 && <div style={{ margin: '12px 0' }}><div className="label">Photos</div><div className="row wrap">{t.attachments.map((a, i) => <AttachmentThumb key={a.id || i} att={a} />)}</div></div>}
      <div className="grid2 keep" style={{ marginTop: 34, gap: 30 }}>
        <Sig img={t.driverSig} label={'Driver' + (t.deliveredBy ? ' — ' + t.deliveredBy : '')} />
        <Sig img={t.customerSig} label={'Customer' + (t.customerSigName ? ' — ' + t.customerSigName : '')} />
      </div>
      {t.signedAt && (t.driverSig || t.customerSig) && <p className="tiny muted" style={{ marginTop: 8 }}>Signed electronically {new Date(t.signedAt).toLocaleString()}</p>}
      <p className="tiny faint center" style={{ marginTop: 24, borderTop: '1px solid var(--border)', paddingTop: 10 }}>Quantum Ag · printed {new Date().toLocaleDateString()}</p>
    </div>
  </Modal>;
}

// v6 stored typed names; v7 stores a drawn signature image. Show whichever exists.
function Sig({ img, label }) {
  const isImg = typeof img === 'string' && img.startsWith('data:image');
  return <div>
    <div style={{ minHeight: 60, display: 'flex', alignItems: 'flex-end' }}>
      {isImg ? <img src={img} className="sig-img" alt={label + ' signature'} /> : img ? <span style={{ fontFamily: 'Georgia,serif', fontStyle: 'italic', fontSize: 22 }}>{img}</span> : null}</div>
    <div style={{ borderTop: '1px solid #0f172a', paddingTop: 6 }} className="small muted">{label} signature</div>
  </div>;
}

export function ReturnTicketModal({ ret, onClose }) {
  const { productsById, data } = useApp();
  const order = ret.orderId ? data.orders.find(o => o.id === ret.orderId) : null;
  const rows = lines(ret.products);
  return <Modal size="wide" title="Return ticket" onClose={onClose}
    footer={<><span className="spacer" /><button className="btn btn-secondary" onClick={onClose}>Close</button><button className="btn btn-primary" onClick={printNode}><Icon name="printer" size={15} />Print / PDF</button></>}>
    <div className="ticket-sheet">
      <div style={{ textAlign: 'center', paddingBottom: 12, borderBottom: '2px solid #0f172a', marginBottom: 16 }}><h2>Quantum Ag — Return Ticket</h2><div className="small muted">Product received back</div></div>
      <div className="grid2" style={{ gap: 6, marginBottom: 14 }}>
        <div><b>Customer:</b> {ret.customer}</div><div><b>Date:</b> {fmtDate(ret.date)}</div>
        <div><b>Reason:</b> {reasonLabel(ret.reason)}</div>{ret.receivedBy && <div><b>Received by:</b> {ret.receivedBy}</div>}
        {order && <div><b>Against order:</b> {fmtDate(order.date)}</div>}
      </div>
      <table><thead><tr><th>Product</th><th className="num">Quantity returned</th></tr></thead>
        <tbody>{rows.map(([p, q]) => <tr key={p}><td>{productDisplayName(productsById[p] || { name: p })}</td><td className="num bold">{fmt(q)}</td></tr>)}</tbody></table>
      {ret.notes && <p style={{ marginTop: 12, whiteSpace: 'pre-wrap' }}><b>Notes:</b> {ret.notes}</p>}
      <div className="grid2 keep" style={{ marginTop: 40, gap: 30 }}><Sig img={ret.receivedSig} label="Received by" /><Sig img={ret.customerSig} label="Customer" /></div>
    </div>
  </Modal>;
}
