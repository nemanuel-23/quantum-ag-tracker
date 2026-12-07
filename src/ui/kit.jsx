import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { getStatus } from '../lib/constants.js';
import { matches, productDisplayName, fmt, num } from '../lib/util.js';

// ── ICONS ──
const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' };
const ICONS = {
  dashboard: <><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></>,
  inventory: <><path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 002 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z"/><path d="M3.27 6.96L12 12.01l8.73-5.05M12 22.08V12"/></>,
  orders: <><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/></>,
  truck: <><rect x="1" y="3" width="15" height="13" rx="1"/><path d="M16 8h4l3 3v5h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></>,
  users: <><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/></>,
  settings: <><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/></>,
  plus: <><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></>,
  x: <><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></>,
  search: <><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></>,
  download: <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3"/>,
  upload: <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12"/>,
  edit: <><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></>,
  trash: <path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/>,
  check: <polyline points="20 6 9 17 4 12"/>,
  menu: <><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/></>,
  printer: <><path d="M6 9V2h12v7M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></>,
  chevron: <polyline points="9 18 15 12 9 6"/>,
  back: <polyline points="15 18 9 12 15 6"/>,
  down: <polyline points="6 9 12 15 18 9"/>,
  camera: <><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/></>,
  archive: <><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/></>,
  alert: <><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></>,
  cloud: <path d="M18 10h-1.26A8 8 0 109 20h9a5 5 0 000-10z"/>,
  list: <><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></>,
  grid: <><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></>,
  undo: <><path d="M3 7v6h6"/><path d="M21 17a9 9 0 00-9-9 9 9 0 00-6 2.3L3 13"/></>,
  pen: <><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/></>,
  phone: <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6A19.79 19.79 0 012.12 4.18 2 2 0 014.11 2h3a2 2 0 012 1.72c.13.96.36 1.9.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0122 16.92z"/>,
  msg: <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/>,
  note: <><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8"/></>,
  refresh: <><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/></>,
  scale: <><path d="M12 3v18M5 7h14M5 7l-3 7a4 4 0 006 0L5 7zM19 7l-3 7a4 4 0 006 0l-3-7z"/></>,
  box: <><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/></>,
  dollar: <><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"/></>,
  pump: <><path d="M7 21h10M9 21V9a3 3 0 016 0v12M15 12h3a2 2 0 002-2V6l-2-2"/></>,
  logout: <><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"/></>,
  history: <><path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 106 5.3L3 8"/><path d="M12 7v5l4 2"/></>,
  info: <><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></>,
  share: <><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></>
};
export function Icon({ name, size = 18, style, className }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" {...P} style={{ flexShrink: 0, ...style }} className={className} aria-hidden="true">{ICONS[name]}</svg>;
}

// ── MODAL ──
// Escape closes; body scroll is locked while open; on phones it renders as a bottom sheet (CSS).
export function Modal({ title, onClose, children, footer, size, subtitle }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose?.(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [onClose]);
  return <div className="modal-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose?.(); }}>
    <div className={'modal ' + (size || '')} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined}>
      <div className="modal-header">
        <div className="grow"><h3 className="ellipsis">{title}</h3>{subtitle && <div className="small muted">{subtitle}</div>}</div>
        <button className="btn-icon plain" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
      </div>
      <div className="modal-body">{children}</div>
      {footer && <div className="modal-footer">{footer}</div>}
    </div>
  </div>;
}

// ── SORTING ──
export function useSort(defaultKey = null, defaultDir = 'asc') {
  const [sortKey, setSortKey] = useState(defaultKey);
  const [sortDir, setSortDir] = useState(defaultDir);
  const toggle = k => { if (sortKey === k) setSortDir(d => d === 'asc' ? 'desc' : 'asc'); else { setSortKey(k); setSortDir(typeof k === 'string' && /date|latest/.test(k) ? 'desc' : 'asc'); } };
  const sort = useCallback((rows, get) => {
    if (!sortKey) return rows;
    return [...rows].sort((a, b) => {
      let va = get(a, sortKey), vb = get(b, sortKey);
      if (va == null) va = ''; if (vb == null) vb = '';
      const c = (typeof va === 'number' && typeof vb === 'number') ? va - vb : String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: 'base' });
      return sortDir === 'asc' ? c : -c;
    });
  }, [sortKey, sortDir]);
  return { sortKey, sortDir, toggle, sort };
}
export function Th({ label, k, s, className, style, title }) {
  const active = s.sortKey === k;
  return <th className={className} style={{ cursor: 'pointer', userSelect: 'none', ...style }} onClick={() => s.toggle(k)} title={title} aria-sort={active ? (s.sortDir === 'asc' ? 'ascending' : 'descending') : undefined}>
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>{label}<span style={{ fontSize: 9, opacity: active ? 1 : .25 }}>{active && s.sortDir === 'desc' ? '▼' : '▲'}</span></span>
  </th>;
}

export function StatusBadge({ value }) {
  const s = getStatus(value);
  return <span className={'badge ' + s.cls}><span className="dot" />{s.label}</span>;
}

export function Empty({ icon = 'info', children }) {
  return <div className="empty"><div className="ico"><Icon name={icon} size={26} /></div>{children}</div>;
}

export function Search({ value, onChange, placeholder = 'Search…', autoFocus, inputRef, onKeyDown }) {
  return <div className="search"><span className="ico"><Icon name="search" size={16} /></span>
    <input ref={inputRef} type="search" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} autoFocus={autoFocus} onKeyDown={onKeyDown} enterKeyHint="search" /></div>;
}

export function Chips({ options, value, onChange }) {
  return <div className="chips">{options.map(o => <button type="button" key={o.value} className={'chip' + (value === o.value ? ' on' : '')} onClick={() => onChange(o.value)}>{o.label}{o.count != null && <span className="n">{o.count}</span>}</button>)}</div>;
}

// Numeric input that keeps the user's raw text while typing ("12." stays "12.") and
// reports a number. Opens the decimal keypad on phones.
export function QtyInput({ value, onChange, className = 'qty', placeholder = '0', autoFocus, inputRef, disabled, onKeyDown, ...rest }) {
  const [text, setText] = useState(value === 0 || value == null || value === '' ? '' : String(value));
  useEffect(() => { if (num(text) !== num(value)) setText(value === 0 || value == null || value === '' ? '' : String(value)); }, [value]);
  return <input ref={inputRef} type="text" inputMode="decimal" className={className} placeholder={placeholder} autoFocus={autoFocus} disabled={disabled}
    value={text} onKeyDown={onKeyDown} onFocus={e => e.target.select()}
    onChange={e => { const t = e.target.value.replace(/[^0-9.\-]/g, ''); setText(t); onChange(t === '' ? 0 : num(t)); }} {...rest} />;
}

// ── TYPE-AHEAD PICKER ──
// Type a few letters, arrow/enter to pick. Used for products and customers everywhere.
export function Combo({ items, getLabel = x => x, getKey = x => x, renderMeta, onPick, placeholder, autoFocus, allowCreate, onCreate, clearOnPick = true, inputRef: extRef, initial = '' }) {
  const [q, setQ] = useState(initial);
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const ref = useRef(null);
  const inputRef = extRef || ref;
  const list = useMemo(() => items.filter(x => matches(getLabel(x), q)).slice(0, 50), [items, q]);
  const canCreate = allowCreate && q.trim() && !items.some(x => getLabel(x).toLowerCase() === q.trim().toLowerCase());
  useEffect(() => setHi(0), [q]);
  const pick = x => { onPick(x); if (clearOnPick) setQ(''); else setQ(getLabel(x)); setOpen(false); };
  const onKey = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setHi(h => Math.min(h + 1, list.length - 1 + (canCreate ? 1 : 0))); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(h => Math.max(h - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (list[hi]) pick(list[hi]); else if (canCreate) { onCreate(q.trim()); setQ(''); setOpen(false); } }
    else if (e.key === 'Escape') { if (open) { e.stopPropagation(); setOpen(false); } }
  };
  return <div className="combo">
    <div className="search"><span className="ico"><Icon name="search" size={16} /></span>
      <input ref={inputRef} value={q} placeholder={placeholder} autoFocus={autoFocus} autoComplete="off" autoCorrect="off" spellCheck={false}
        onChange={e => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onKeyDown={onKey} />
    </div>
    {open && (list.length > 0 || canCreate) && <div className="combo-list" role="listbox">
      {list.map((x, i) => <div key={getKey(x)} role="option" aria-selected={i === hi} className={'combo-item' + (i === hi ? ' on' : '')} onMouseDown={e => { e.preventDefault(); pick(x); }} onMouseEnter={() => setHi(i)}>
        <span className="ellipsis">{getLabel(x)}</span>{renderMeta && <span className="meta nowrap">{renderMeta(x)}</span>}</div>)}
      {canCreate && <div className={'combo-item' + (hi === list.length ? ' on' : '')} style={{ color: 'var(--primary)', fontWeight: 600 }} onMouseDown={e => { e.preventDefault(); onCreate(q.trim()); setQ(''); setOpen(false); }}>+ Add “{q.trim()}”</div>}
    </div>}
  </div>;
}

// Product line editor: type-ahead to add, A–Z list of lines with qty inputs.
// Used by orders, returns, stock receipts and delivery extras.
export function ProductLines({ products, value, onChange, meta, lineMeta, placeholder = 'Type a product name to add it…', allowNegative, autoFocusPicker }) {
  const qtyRefs = useRef({});
  const [focusPid, setFocusPid] = useState(null);
  const chosen = useMemo(() => products.filter(p => value[p.id] !== undefined).sort((a, b) => productDisplayName(a).localeCompare(productDisplayName(b))), [products, value]);
  const pool = useMemo(() => products.filter(p => value[p.id] === undefined && !p.archived), [products, value]);  // archived: kept for history, not offered
  useEffect(() => { if (focusPid && qtyRefs.current[focusPid]) { qtyRefs.current[focusPid].focus(); setFocusPid(null); } }, [focusPid, chosen]);
  const set = (pid, v) => onChange({ ...value, [pid]: v });
  const remove = pid => { const n = { ...value }; delete n[pid]; onChange(n); };
  return <div>
    <Combo items={pool} getLabel={productDisplayName} getKey={p => p.id} renderMeta={meta} placeholder={placeholder} autoFocus={autoFocusPicker}
      onPick={p => { onChange({ ...value, [p.id]: '' }); setFocusPid(p.id); }} />
    {chosen.length > 0 && <div className="line-list" style={{ marginTop: 8 }}>
      {chosen.map(p => <div className="line" key={p.id}>
        <div className="name ellipsis">{productDisplayName(p)}{lineMeta && <div className="sub">{lineMeta(p)}</div>}</div>
        <QtyInput value={value[p.id]} onChange={v => set(p.id, allowNegative ? v : Math.max(0, v))} inputRef={el => { qtyRefs.current[p.id] = el; }}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.target.closest('.modal-body')?.querySelector('.combo input')?.focus(); } }} />
        <button type="button" className="btn-icon plain" onClick={() => remove(p.id)} aria-label={'Remove ' + productDisplayName(p)}><Icon name="x" size={16} /></button>
      </div>)}
    </div>}
  </div>;
}

// ── SIGNATURE PAD ──
// Finger or mouse. Stores a compact PNG data URL (~5–15 KB) that syncs with the delivery.
export function SignaturePad({ value, onChange, label }) {
  const canvasRef = useRef(null);
  const drawing = useRef(false);
  const dirty = useRef(false);
  useEffect(() => {
    const c = canvasRef.current; if (!c) return;
    const ratio = Math.max(window.devicePixelRatio || 1, 1);
    const resize = () => {
      const r = c.getBoundingClientRect();
      c.width = r.width * ratio; c.height = r.height * ratio;
      const ctx = c.getContext('2d'); ctx.scale(ratio, ratio); ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0f172a';
      if (value) { const img = new Image(); img.onload = () => ctx.drawImage(img, 0, 0, r.width, r.height); img.src = value; }
    };
    resize();
  }, []);
  const pos = e => { const r = canvasRef.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const down = e => { e.preventDefault(); canvasRef.current.setPointerCapture?.(e.pointerId); drawing.current = true; const ctx = canvasRef.current.getContext('2d'); const [x, y] = pos(e); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + .1, y + .1); ctx.stroke(); dirty.current = true; };
  const move = e => { if (!drawing.current) return; e.preventDefault(); const ctx = canvasRef.current.getContext('2d'); const [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke(); };
  const up = () => { if (!drawing.current) return; drawing.current = false; if (dirty.current) onChange(canvasRef.current.toDataURL('image/png')); };
  const clear = () => { const c = canvasRef.current; c.getContext('2d').clearRect(0, 0, c.width, c.height); dirty.current = false; onChange(''); };
  return <div>
    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
      <span className="label" style={{ margin: 0 }}>{label}</span>
      <button type="button" className="btn-link small" onClick={clear}>Clear</button>
    </div>
    <div className="sigpad">
      <canvas ref={canvasRef} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} onPointerCancel={up} aria-label={label} />
      {!value && <div className="hint">Sign here with finger or mouse</div>}
    </div>
  </div>;
}

export function Money({ v }) { return <span className="num">{'$' + (Math.round(num(v) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>; }

export function ProductTags({ products, allProducts, max = 4 }) {
  const ent = Object.entries(products || {}).filter(([, q]) => num(q) > 0);
  const byId = Object.fromEntries(allProducts.map(p => [p.id, p]));
  return <div className="tags">{ent.slice(0, max).map(([pid, q]) => <span key={pid} className="tag">{productDisplayName(byId[pid] || { name: pid })}: <b>{fmt(num(q))}</b></span>)}
    {ent.length > max && <span className="tag">+{ent.length - max} more</span>}</div>;
}

export function useMedia(q) {
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => { const mq = window.matchMedia(q); const f = () => setM(mq.matches); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f); }, [q]);
  return m;
}
export const usePhone = () => useMedia('(max-width: 860px)');
