import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useApp } from '../state.jsx';
import { Icon, Modal, Search, Empty, Combo } from '../ui/kit.jsx';
import { SyncPill } from '../App.jsx';
import { MONTHS, PACKAGING_OPTIONS, PACKAGING_SUFFIX, APP_VERSION } from '../lib/constants.js';
import { fmt, money, matches, productDisplayName, slug, num } from '../lib/util.js';

export default function Settings({ onSignOut }) {
  const app = useApp();
  const { data, mode, sync, user, syncNow, exportData, importData, updateSettings, availableYears, archivedYears, showToast, resetSyncCache } = app;
  const fileRef = useRef();
  const fy = data.settings;
  const [sm, setSm] = useState(fy.fiscalYearStart?.month || 10), [sd, setSd] = useState(fy.fiscalYearStart?.day || 1), [lbl, setLbl] = useState(fy.fiscalYearLabel || 'end');

  return <div className="fade-in">
    <div className="page-header"><div><h2>Settings</h2><p>Account, products, people, groups and data</p></div></div>

    {/* ── ACCOUNT & SYNC ── */}
    <div className="card"><div className="card-header"><h3><Icon name="cloud" size={16} />Account & sync</h3><SyncPill sync={sync} mode={mode} light /></div>
      <div className="toolbar" style={{ display: 'block' }}>
        {mode === 'neon' ? <>
          <p className="small">Signed in as <b>{user?.email}</b>. Data lives in Neon (Postgres) and syncs every 30 seconds while the app is open, when you come back to it, and right after each change. Two people editing different records never overwrite each other.</p>
          {sync.pending > 0 && <p className="small" style={{ color: 'var(--warning)', marginTop: 6 }}>{sync.pending} change{sync.pending > 1 ? 's' : ''} waiting to upload{sync.status === 'offline' ? ' — will send when you\'re back online' : ''}.</p>}
          {sync.error && <p className="small" style={{ color: 'var(--danger)', marginTop: 6 }}>Last error: {sync.error}</p>}
          <div className="row wrap" style={{ marginTop: 10 }}>
            <button className="btn btn-secondary btn-sm" onClick={() => syncNow()}><Icon name="refresh" size={14} />Sync now</button>
            {onSignOut && <button className="btn btn-secondary btn-sm" onClick={onSignOut}><Icon name="logout" size={14} />Sign out</button>}
            <button className="btn btn-ghost btn-sm" title="Re-download everything from the server" onClick={() => { if (confirm('Re-download all data from the server? Unsent changes on this device will be uploaded first if possible.')) { syncNow().finally(resetSyncCache); } }}>Full resync</button>
          </div>
          <Editors />
        </> : <p className="small">Running in <b>local mode</b> — data is saved only in this browser. Import a backup below to try things out.</p>}
      </div>
    </div>

    <ProductsCard />
    <UsersCard />
    <GroupsCard />

    {/* ── FISCAL YEAR ── */}
    <div className="card"><div className="card-header"><h3>Fiscal year</h3></div>
      <div className="toolbar" style={{ display: 'block' }}>
        <div className="grid3">
          <div className="form-group"><label>Starts</label><div className="row"><select value={sm} onChange={e => setSm(+e.target.value)}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select><input type="number" min="1" max="31" value={sd} onChange={e => setSd(+e.target.value)} style={{ width: 80 }} /></div></div>
          <div className="form-group"><label>Label a year by</label><select value={lbl} onChange={e => setLbl(e.target.value)}><option value="end">The year it ends (Oct 2025–Sep 2026 → 2026)</option><option value="start">The year it starts (→ 2025)</option><option value="range">Both (→ 2025-2026)</option></select></div>
          <div className="form-group"><label>&nbsp;</label><button className="btn btn-primary" onClick={() => { const endM = sm === 1 ? 12 : sm - 1; updateSettings({ fiscalYearStart: { month: sm, day: sd }, fiscalYearEnd: { month: endM, day: new Date(2001, endM, 0).getDate() }, fiscalYearLabel: lbl }); showToast('Fiscal year saved'); }}>Save</button></div>
        </div>
        <div className="label" style={{ marginTop: 6 }}>Hide old years from the year picker</div>
        <div className="row wrap">{availableYears.map(y => <label key={y} className="check chip" style={{ cursor: 'pointer' }}><input type="checkbox" checked={!archivedYears.includes(y)} onChange={() => updateSettings({ archivedYears: archivedYears.includes(y) ? archivedYears.filter(x => x !== y) : [...archivedYears, y] })} />FY {y}</label>)}</div>
      </div>
    </div>

    <ActivityCard />

    {/* ── DATA ── */}
    <div className="card"><div className="card-header"><h3>Backup & data</h3></div>
      <div className="toolbar">
        <button className="btn btn-secondary" onClick={exportData}><Icon name="download" size={15} />Download backup (JSON)</button>
        <button className="btn btn-secondary" onClick={() => fileRef.current.click()}><Icon name="upload" size={15} />Restore from backup</button>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={e => { const f = e.target.files[0]; if (!f) return; if (!confirm('Replace the current data with this backup?' + (mode === 'neon' ? '\n\nThe change will sync to everyone.' : ''))) return; const r = new FileReader(); r.onload = ev => importData(ev.target.result); r.readAsText(f); e.target.value = ''; }} />
      </div>
      <div className="card-foot">v{APP_VERSION} · Every change is also kept in the database history, so nothing is ever truly lost.</div>
    </div>
  </div>;
}

// Who may sign in and edit. Managed in the database (app_editors) so it can't be changed
// from a phone that's been left unlocked.
function Editors() {
  const { backend } = useApp();
  const [list, setList] = useState(null);
  useEffect(() => { backend?.editors?.().then(setList).catch(() => setList([])); }, [backend]);
  return <p className="tiny muted" style={{ marginTop: 10 }}>Approved to sign in: {list == null ? '…' : list.map(e => e.display_name ? `${e.display_name} (${e.email})` : e.email).join(', ') || '—'}. To add someone, ask Claude (or add their email to the <code>app_editors</code> table in Neon).</p>;
}

function ProductsCard() {
  const { data, ledger, saveProduct, deleteProduct } = useApp();
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null);
  const [showArch, setShowArch] = useState(false);
  const archCount = data.products.filter(p => p.archived).length;
  const list = useMemo(() => [...data.products].filter(p => (showArch || !p.archived) && matches(productDisplayName(p), q)).sort((a, b) => productDisplayName(a).localeCompare(productDisplayName(b))), [data.products, q, showArch]);
  const used = id => data.orders.some(o => num(o.products?.[id]) > 0) || data.deliveries.some(d => num(d.products?.[id]) > 0) || (data.inventory[id]?.additions || []).length;
  return <div className="card"><div className="card-header"><h3>Products & prices</h3><button className="btn btn-sm btn-primary" onClick={() => setEdit({})}><Icon name="plus" size={14} />Add product</button></div>
    <div className="toolbar"><Search value={q} onChange={setQ} placeholder="Search products…" />{archCount > 0 && <label className="check small"><input type="checkbox" checked={showArch} onChange={e => setShowArch(e.target.checked)} />Show archived ({archCount})</label>}</div>
    <div className="table-wrap short"><table className="freeze"><thead><tr><th>Product</th><th>Packaging</th><th className="num">Price</th><th className="num">On hand</th><th></th></tr></thead>
      <tbody>{list.map(p => <tr key={p.id} className="click" onClick={() => setEdit(p)} style={p.archived ? { opacity: .55 } : undefined}><td className="first-cell bold">{p.name}{p.archived && <span className="tag" style={{ marginLeft: 6 }}>Archived</span>}</td><td>{p.packaging ? <span className={'tag ' + (p.packaging === 'Tote' ? 'purple' : p.packaging === '2.5 Gal' ? 'cyan' : '')}>{p.packaging}</span> : <span className="faint">—</span>}</td>
        <td className="num">{num(p.price) ? money(p.price) : <span className="warn">no price</span>}</td><td className="num">{fmt(ledger.byProduct[p.id]?.onHand || 0)}</td><td className="right"><Icon name="edit" size={15} /></td></tr>)}</tbody></table></div>
    {edit && <ProductModal product={edit.id ? edit : null} used={edit.id && used(edit.id)} onClose={() => setEdit(null)} onSave={saveProduct} onDelete={deleteProduct} existing={data.products} />}
  </div>;
}
function ProductModal({ product, onClose, onSave, onDelete, existing, used }) {
  const [name, setName] = useState(product?.name || ''); const [pack, setPack] = useState(product?.packaging || ''); const [price, setPrice] = useState(product?.price ?? '');
  const id = product?.id || (slug(name) + (PACKAGING_SUFFIX[pack] ?? ''));
  const dup = !product && existing.some(p => p.id === id);
  return <Modal title={product ? 'Edit product' : 'Add product'} onClose={onClose}
    footer={<>{product && <button className="btn btn-ghost" title={product.archived ? 'Offer this product again' : 'Hide from pickers; history keeps it'} onClick={() => { onSave({ ...product, archived: !product.archived || undefined, archivedAt: product.archived ? undefined : new Date().toISOString().slice(0, 10) }); onClose(); }}><Icon name="archive" size={15} />{product.archived ? 'Restore' : 'Archive'}</button>}
      {product && !used && <button className="btn btn-ghost" style={{ color: 'var(--danger)' }} onClick={() => { onDelete(product.id); onClose(); }}><Icon name="trash" size={15} />Delete</button>}<span className="spacer" />
      <button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!name.trim() || dup} onClick={() => { onSave({ ...(product || {}), id, name: name.trim(), packaging: pack, price: num(price) }); onClose(); }}>Save</button></>}>
    <div className="form-group"><label>Name</label><input value={name} onChange={e => setName(e.target.value)} autoFocus /></div>
    <div className="grid2 keep"><div className="form-group"><label>Packaging</label><select value={pack} onChange={e => setPack(e.target.value)}>{PACKAGING_OPTIONS.map(o => <option key={o} value={o}>{o || 'None'}</option>)}</select></div>
      <div className="form-group"><label>Price per unit ($)</label><input inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} /></div></div>
    {dup && <div className="note danger">A product with this name and packaging already exists.</div>}
    {product && used && <p className="tiny muted">In use on orders or stock, so it can't be deleted — rename it instead.</p>}
  </Modal>;
}

// item 9 — the people who can deliver / receive (names on tickets). An optional email links
// a sign-in to a name so "Delivered by" fills itself in.
function UsersCard() {
  const { data, updateSettings, showToast } = useApp();
  const [name, setName] = useState(''); const [email, setEmail] = useState('');
  const users = data.settings.users || []; const map = data.settings.userEmails || {};
  const emailOf = u => Object.keys(map).find(e => map[e] === u) || '';
  const add = () => { const n = name.trim(); if (!n) return; if (users.includes(n)) return showToast('Already listed');
    updateSettings({ users: [...users, n].sort(), userEmails: email.trim() ? { ...map, [email.trim().toLowerCase()]: n } : map }); setName(''); setEmail(''); };
  return <div className="card"><div className="card-header"><h3><Icon name="pen" size={15} />Drivers & staff</h3><span className="small muted">Shown in “Delivered by” / “Received by”</span></div>
    <table><tbody>{users.map(u => <tr key={u}><td className="bold">{u}</td><td className="small muted">{emailOf(u) || '—'}</td>
      <td className="right"><button className="btn-icon plain" aria-label={'Remove ' + u} onClick={() => { if (users.length === 1) return showToast('Keep at least one person'); if (confirm(`Remove ${u}? Past tickets keep their name.`)) { const m = { ...map }; Object.keys(m).forEach(e => m[e] === u && delete m[e]); updateSettings({ users: users.filter(x => x !== u), userEmails: m }); } }}><Icon name="trash" size={15} /></button></td></tr>)}</tbody></table>
    <div className="toolbar"><input value={name} onChange={e => setName(e.target.value)} placeholder="Name" style={{ flex: 1, minWidth: 140 }} /><input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="Sign-in email (optional)" style={{ flex: 1, minWidth: 180 }} /><button className="btn btn-primary btn-sm" onClick={add}>Add</button></div>
  </div>;
}

function GroupsCard() {
  const { data, saveGroup, deleteGroup, customersAZ } = useApp();
  const [edit, setEdit] = useState(null);
  return <div className="card"><div className="card-header"><h3>Customer groups</h3><button className="btn btn-sm btn-primary" onClick={() => setEdit({ name: '', members: [] })}><Icon name="plus" size={14} />Add group</button></div>
    {data.customerGroups.length === 0 ? <Empty>No groups.</Empty> : <table><tbody>{data.customerGroups.map(g => <tr key={g.id} className="click" onClick={() => setEdit(g)}><td className="bold">{g.name}</td><td className="small muted">{g.members.join(', ')}</td><td className="right"><Icon name="edit" size={15} /></td></tr>)}</tbody></table>}
    {edit && <Modal title={edit.id ? 'Edit group' : 'New group'} onClose={() => setEdit(null)}
      footer={<>{edit.id && <button className="btn btn-ghost" style={{ color: 'var(--danger)' }} onClick={() => { deleteGroup(edit.id); setEdit(null); }}><Icon name="trash" size={15} />Delete</button>}<span className="spacer" />
        <button className="btn btn-secondary" onClick={() => setEdit(null)}>Cancel</button><button className="btn btn-primary" disabled={!edit.name.trim() || edit.members.length < 2} onClick={() => { saveGroup({ ...edit, name: edit.name.trim() }); setEdit(null); }}>Save</button></>}>
      <div className="form-group"><label>Group name</label><input value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} autoFocus /></div>
      <div className="label">Members ({edit.members.length}) — at least 2</div>
      <Combo items={customersAZ.filter(c => !edit.members.includes(c))} placeholder="Add a member…" onPick={c => setEdit({ ...edit, members: [...edit.members, c] })} />
      <div className="tags" style={{ marginTop: 8 }}>{edit.members.map(m => <span key={m} className="tag blue">{m}<button className="btn-link" style={{ marginLeft: 4 }} onClick={() => setEdit({ ...edit, members: edit.members.filter(x => x !== m) })} aria-label={'Remove ' + m}>✕</button></span>)}</div>
    </Modal>}
  </div>;
}

// Database-side history of every change (who, when, what).
function ActivityCard() {
  const { mode, history, productsById } = useApp();
  const [rows, setRows] = useState(null);
  const [open, setOpen] = useState(false);
  useEffect(() => { if (open && mode === 'neon' && !rows) history().then(setRows).catch(() => setRows([])); }, [open]);
  if (mode !== 'neon') return null;
  const describe = r => { const d = r.data || {}; switch (r.kind) {
    case 'order': return `Order — ${d.customer}`; case 'delivery': return `Delivery — ${d.customer}`; case 'return': return `Return — ${d.customer}`;
    case 'inventory': return `Stock — ${productDisplayName(productsById[r.id]) || r.id}`; case 'customer': return `Customer — ${r.id}`; case 'customerMeta': return `Contact — ${r.id}`;
    case 'product': return `Product — ${productDisplayName(d)}`; case 'ticket': return `Ticket — ${d.customer}`; case 'group': return `Group — ${d.name}`; default: return r.kind; } };
  return <div className="card"><div className="card-header"><h3><Icon name="history" size={15} />Recent activity</h3><button className="btn btn-sm btn-secondary" onClick={() => { setOpen(!open); setRows(null); }}>{open ? 'Hide' : 'Show'}</button></div>
    {open && (rows == null ? <Empty>Loading…</Empty> : rows.length === 0 ? <Empty>No activity yet.</Empty> :
      <div className="table-wrap short"><table><thead><tr><th>When</th><th>What</th><th>Change</th><th>Who</th></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}><td className="nowrap small">{new Date(r.changed_at).toLocaleString()}</td><td>{describe(r)}</td><td><span className={'tag ' + (r.op === 'delete' ? 'red' : r.op === 'insert' ? 'green' : '')}>{r.op}</span></td><td className="small muted">{r.changed_by}</td></tr>)}</tbody></table></div>)}
  </div>;
}
