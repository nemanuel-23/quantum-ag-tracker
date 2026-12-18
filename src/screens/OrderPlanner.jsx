import React, { useState, useMemo } from 'react';
import { useApp } from '../state.jsx';
import { Icon, Empty } from '../ui/kit.jsx';
import { buildPlan, poLinesFromPlan, DEFAULT_TOTE, DEFAULT_MIN_PARTIAL } from '../lib/planner.js';
import { fmt, num, productDisplayName, today } from '../lib/util.js';
import { POModal } from './PurchaseOrders.jsx';

// Planner settings live on this device only (light per-viewer convenience).
const load = (k, d) => { try { const v = parseFloat(localStorage.getItem('qa.planner.' + k)); return Number.isFinite(v) && v > 0 ? v : d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem('qa.planner.' + k, String(v)); } catch { /* private mode */ } };
const loadFlag = k => { try { return localStorage.getItem('qa.planner.' + k) === '1'; } catch { return false; } };

export function OrderPlannerPanel() {
  const { data, ledger, productsById, showToast } = useApp();
  const [tote, setTote] = useState(() => load('tote', DEFAULT_TOTE));
  const [minPartial, setMinPartial] = useState(() => load('min', DEFAULT_MIN_PARTIAL));
  const [topOff, setTopOff] = useState(() => loadFlag('topoff'));
  const [open, setOpen] = useState(null);
  const [skip, setSkip] = useState({});                 // pid → true when left off the PO
  const [po, setPo] = useState(null);

  const plan = useMemo(() => buildPlan({ data, ledger, productsById, tote: tote || DEFAULT_TOTE, minPartial: minPartial || DEFAULT_MIN_PARTIAL, topOff }),
    [data, ledger, productsById, tote, minPartial, topOff]);
  const name = r => productDisplayName(r.product);
  const totes = [...plan.totes].sort((a, b) => name(a).localeCompare(name(b)));
  const other = [...plan.other].sort((a, b) => name(a).localeCompare(name(b)));
  const buy = totes.filter(t => t.orderTotal > 0).length + other.filter(o => o.net > 0).length;
  const lines = Object.fromEntries(Object.entries(poLinesFromPlan(plan)).filter(([pid]) => !skip[pid]));
  const nLines = Object.keys(lines).length;

  const text = () => {
    const out = [`Order plan — ${new Date().toLocaleDateString('en-US')}  (tote = ${fmt(tote)} gal, partials ≥ ${fmt(minPartial)} gal)`, ''];
    totes.filter(t => t.orderTotal > 0 && !skip[t.pid]).forEach(t => {
      out.push(`${name(t)}: ${fmt(t.orderTotal)} gal`);
      if (t.fullToOrder) out.push(`   ${t.fullToOrder} full tote${t.fullToOrder > 1 ? 's' : ''} (${fmt(t.fullToOrder * tote)} gal)`);
      t.partials.forEach(p => out.push(`   partial ${fmt(p.qty)} gal — ${p.who}`));
      if (t.inhouse) out.push(`   partial ${fmt(t.inhouse.order)} gal — in-house weigh-outs (${t.inhouse.who.join(', ')})`);
    });
    const o = other.filter(x => x.net > 0 && !skip[x.pid]);
    if (o.length) { out.push('', 'Jugs / units:'); o.forEach(x => out.push(`${name(x)}: ${fmt(x.net)}${x.jugs ? ` gal (${x.jugs} jugs)` : ''}`)); }
    return out.join('\n');
  };
  const copy = async () => { try { await navigator.clipboard.writeText(text()); showToast('Order list copied'); } catch { showToast('Could not copy — select the table instead'); } };

  const SkipBox = ({ pid }) => <input type="checkbox" checked={!skip[pid]} title="Include on the purchase order" onClick={e => e.stopPropagation()} onChange={e => setSkip(s => ({ ...s, [pid]: !e.target.checked }))} />;
  const noOrders = totes.length === 0 && other.length === 0;

  return <div>
    <div className="note" style={{ marginBottom: 14 }}>
      <b>What to order, from what you still owe.</b> Every open order (any year) minus what's on the shelf and what's already on a purchase order. Customers in a group (Webster Ag, Mensik) are combined into shared totes.
      Remainders of <b>{fmt(minPartial)}+ gal</b> go on as partial totes that arrive weighed out; smaller ones are weighed in house, so they're pooled into one {fmt(minPartial)} gal partial if we have to buy them.
    </div>

    <div className="card pad">
      <div className="row wrap" style={{ gap: 16, alignItems: 'center' }}>
        <label className="small">Tote size <input inputMode="decimal" value={tote} style={{ width: 70, display: 'inline-block', minHeight: 30, padding: '2px 8px' }} onChange={e => { setTote(e.target.value); save('tote', num(e.target.value) || DEFAULT_TOTE); }} onBlur={() => setTote(num(tote) || DEFAULT_TOTE)} /> gal</label>
        <label className="small">Min partial <input inputMode="decimal" value={minPartial} style={{ width: 70, display: 'inline-block', minHeight: 30, padding: '2px 8px' }} onChange={e => { setMinPartial(e.target.value); save('min', num(e.target.value) || DEFAULT_MIN_PARTIAL); }} onBlur={() => setMinPartial(num(minPartial) || DEFAULT_MIN_PARTIAL)} /> gal</label>
        <label className="check small"><input type="checkbox" checked={topOff} onChange={e => { setTopOff(e.target.checked); try { localStorage.setItem('qa.planner.topoff', e.target.checked ? '1' : '0'); } catch { /* ignore */ } }} />Top off partials from leftover stock</label>
        <span className="spacer" />
        <button className="btn btn-secondary" disabled={!buy} onClick={copy}><Icon name="note" size={15} />Copy list</button>
        <button className="btn btn-primary" disabled={!nLines} onClick={() => setPo({ prefill: { products: lines, notes: `From Order planner ${today()} — tote ${fmt(tote)} gal, partials ≥ ${fmt(minPartial)} gal.` } })}><Icon name="plus" size={15} />Create PO from plan{nLines ? ` (${nLines})` : ''}</button>
      </div>
    </div>

    {noOrders ? <div className="card"><Empty icon="box">Nothing is owed on open orders, so there's nothing to order.</Empty></div> : <>
      <div className="card has-cards">
        <div className="card-header"><h3><Icon name="box" size={16} />Totes</h3><span className="small muted">tap a row for the customer breakdown</span></div>
        <div className="table-wrap"><table className="freeze">
          <thead><tr><th style={{ width: 28 }}></th><th>Product</th><th className="num">Owed</th><th className="num">On hand</th><th className="num">On PO</th><th className="num">Full totes</th><th>Partial totes to order</th><th className="num">Order (gal)</th><th className="num">Spare</th></tr></thead>
          <tbody>{totes.map(t => <React.Fragment key={t.pid}>
            <tr className="click" onClick={() => setOpen(open === t.pid ? null : t.pid)}>
              <td onClick={e => e.stopPropagation()}>{t.orderTotal > 0 && <SkipBox pid={t.pid} />}</td>
              <td className="first-cell bold">{name(t)}</td>
              <td className="num">{fmt(t.demand)}</td><td className="num">{t.onHand ? fmt(t.onHand) : '—'}</td><td className="num">{t.onOrder ? '+' + fmt(t.onOrder) : '—'}</td>
              <td className="num">{t.fullNeeded} <span className="tiny muted">need</span>{t.fullToOrder > 0 ? <div className="bold" style={{ color: 'var(--danger)' }}>order {t.fullToOrder}</div> : <div className="tiny" style={{ color: 'var(--success)' }}>covered</div>}</td>
              <td>{t.partials.length === 0 && !t.inhouse ? <span className="faint">—</span> : <div className="row wrap" style={{ gap: 4 }}>
                {t.partials.map((p, i) => <span key={i} className="tag blue" title={p.fromStock ? `${fmt(p.need)} needed: ${fmt(p.fromStock)} from leftover stock + ${fmt(p.qty)} ordered${p.bumped ? ' (minimum partial)' : ''}` : ''}><b>{fmt(p.qty)}</b> {p.who}{p.bumped ? ' · min' : ''}</span>)}
                {t.inhouse && <span className="tag orange" title={`In-house weigh-outs: ${t.inhouse.pieces.map(w => `${w.who} ${fmt(w.qty)}`).join(', ')}`}><b>{fmt(t.inhouse.order)}</b> in-house pool{t.inhouse.order > t.inhouse.need ? ` · min` : ''}</span>}</div>}</td>
              <td className={'num bold' + (t.orderTotal > 0 ? '' : ' faint')}>{t.orderTotal > 0 ? fmt(t.orderTotal) : '—'}</td>
              <td className={'num' + (t.spare > 0 ? '' : ' faint')} style={t.spare > tote ? { color: 'var(--orange)' } : undefined}>{t.spare > 0 ? fmt(t.spare) : '—'}</td>
            </tr>
            {open === t.pid && <tr><td></td><td colSpan="8" style={{ background: '#f8fafc' }}><div className="small" style={{ padding: '6px 0' }}>
              <table className="mini"><thead><tr><th>Customer / group</th><th className="num">Owes</th><th>Becomes</th></tr></thead><tbody>
                {t.pieces.map(pc => { const f = Math.floor(pc.qty / tote + 1e-6), r = Math.round((pc.qty - f * tote) * 100) / 100;
                  return <tr key={pc.who}><td className="bold">{pc.who}</td><td className="num">{fmt(pc.qty)}</td>
                    <td>{f > 0 && <span className="tag green">{f} full tote{f > 1 ? 's' : ''}</span>} {r > 0 && (r >= minPartial ? <span className="tag blue">{fmt(r)} partial</span> : <span className="tag orange">{fmt(r)} weigh in house</span>)}</td></tr>; })}
              </tbody></table>
              {t.spare > tote && <div className="tiny" style={{ color: 'var(--orange)', marginTop: 4 }}>{fmt(t.spare)} gal more is on hand / on order than customers owe — check the PO.</div>}
            </div></td></tr>}
          </React.Fragment>)}</tbody>
        </table></div>
      </div>

      {other.length > 0 && <div className="card">
        <div className="card-header"><h3><Icon name="inventory" size={16} />Jugs &amp; other units</h3><span className="small muted">2.5-gal jugs are listed in gallons</span></div>
        <div className="table-wrap"><table className="freeze">
          <thead><tr><th style={{ width: 28 }}></th><th>Product</th><th className="num">Owed</th><th className="num">On hand</th><th className="num">On PO</th><th className="num">Short</th><th className="num">Jugs</th><th className="num">Spare</th></tr></thead>
          <tbody>{other.map(o => <tr key={o.pid}>
            <td>{o.net > 0 && <SkipBox pid={o.pid} />}</td><td className="first-cell bold">{name(o)}</td>
            <td className="num">{fmt(o.demand)}</td><td className="num">{o.onHand ? fmt(o.onHand) : '—'}</td><td className="num">{o.onOrder ? '+' + fmt(o.onOrder) : '—'}</td>
            <td className={'num bold' + (o.net > 0 ? ' neg' : ' faint')}>{o.net > 0 ? fmt(o.net) : '—'}</td><td className="num">{o.jugs ? o.jugs : '—'}</td>
            <td className={'num' + (o.spare > 0 ? '' : ' faint')}>{o.spare > 0 ? fmt(o.spare) : '—'}</td></tr>)}</tbody>
        </table></div>
      </div>}
    </>}
    {po && <POModal po={null} prefill={po.prefill} onClose={() => setPo(null)} onReceive={() => setPo(null)} />}
  </div>;
}
