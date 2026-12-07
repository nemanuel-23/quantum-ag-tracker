import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { AppProvider, useApp } from './state.jsx';
import { Icon, usePhone } from './ui/kit.jsx';
import { APP_VERSION } from './lib/constants.js';
import Dashboard from './screens/Dashboard.jsx';
import Inventory from './screens/Inventory.jsx';
import Orders from './screens/Orders.jsx';
import Deliveries from './screens/Deliveries.jsx';
import Customers, { CustomerDetail } from './screens/Customers.jsx';
import Settings from './screens/Settings.jsx';
import { NewDeliveryModal } from './screens/delivery/NewDelivery.jsx';

// ── AUTH GATE ──
export function Root({ backend }) {
  const [state, setState] = useState({ loading: !!backend, user: null, profile: null, denied: false, error: null });
  const check = useCallback(async () => {
    if (!backend) { setState({ loading: false, user: null, profile: null }); return; }
    try {
      const user = await backend.getUser();
      if (!user) { localStorage.removeItem('qat_user'); setState({ loading: false, user: null }); return; }
      let profile = null;
      try { profile = await backend.whoami(); } catch (e) { console.warn('whoami failed', e); }
      if (profile && profile.is_editor === false) { setState({ loading: false, user, profile, denied: true }); return; }
      localStorage.setItem('qat_user', JSON.stringify({ user, profile }));
      setState({ loading: false, user, profile });
    } catch (e) {
      // No connection (shop, field, truck): open from this device's saved copy; changes
      // queue up and sync when the signal comes back.
      const cached = JSON.parse(localStorage.getItem('qat_user') || 'null');
      if (cached?.user) setState({ loading: false, ...cached, offline: true });
      else setState({ loading: false, user: null, error: 'Can\'t reach the server — check your connection.' });
    }
  }, [backend]);
  useEffect(() => { check(); }, [check]);

  if (state.loading) return <Splash text="Loading…" />;
  if (backend && !state.user) return <Login backend={backend} onDone={check} initialError={state.error} />;
  if (state.denied) return <Splash><div style={{ maxWidth: 360, textAlign: 'center' }}>
    <h2 style={{ fontSize: 18, marginBottom: 8 }}>Not approved yet</h2>
    <p style={{ opacity: .8, fontSize: 14 }}>{state.user.email} signed in, but isn't on the editor list. Ask Nick to add you.</p>
    <div className="row" style={{ justifyContent: 'center', marginTop: 16 }}>
      <button className="btn btn-primary" onClick={() => { setState(s => ({ ...s, loading: true })); check(); }}>Check again</button>
      <button className="btn btn-secondary" onClick={async () => { await backend.signOut(); check(); }}>Use a different email</button>
    </div>
    {/* What the database saw — lets Claude diagnose a mismatch from a screenshot. */}
    <p style={{ opacity: .45, fontSize: 11, marginTop: 18, wordBreak: 'break-all' }}>db: {JSON.stringify(state.profile)}</p>
  </div></Splash>;
  return <AppProvider backend={backend} user={state.user} profile={state.profile}><Shell onSignOut={backend ? async () => { await backend.signOut(); location.reload(); } : null} /></AppProvider>;
}

function Splash({ text, children }) {
  return <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(135deg,#0f172a,#1e3a5f)', color: '#fff', padding: 20 }}>
    {children || <div style={{ textAlign: 'center' }}><div className="spinner" style={{ margin: '0 auto 14px' }} /><p style={{ opacity: .8 }}>{text}</p></div>}
  </div>;
}

function Login({ backend, onDone, initialError }) {
  const [email, setEmail] = useState(() => localStorage.getItem('qat_last_email') || '');
  const [code, setCode] = useState('');
  const [step, setStep] = useState('email');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(initialError || null);
  const send = async e => {
    e.preventDefault(); if (!email.trim()) return;
    setBusy(true); setErr(null);
    try { await backend.sendCode(email.trim().toLowerCase()); localStorage.setItem('qat_last_email', email.trim().toLowerCase()); setStep('code'); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const verify = async e => {
    e?.preventDefault(); if (code.length < 6) return;
    setBusy(true); setErr(null);
    try { await backend.verifyCode(email.trim().toLowerCase(), code.trim()); onDone(); }
    catch (x) { setErr(x.message); setBusy(false); }
  };
  useEffect(() => { if (code.length === 6 && step === 'code' && !busy) verify(); }, [code]);
  return <Splash><div style={{ background: '#fff', color: 'var(--text)', borderRadius: 16, padding: '32px 28px', width: '100%', maxWidth: 380, boxShadow: '0 25px 50px rgba(0,0,0,.3)' }}>
    <div style={{ textAlign: 'center', marginBottom: 24 }}>
      <span className="logo" style={{ width: 52, height: 52, borderRadius: 12 }}><Logo size={26} /></span>
      <h1 style={{ fontSize: 22, marginTop: 12 }}>Quantum Ag</h1>
      <p className="muted small">Inventory & Delivery Tracker</p>
    </div>
    {step === 'email' ? <form onSubmit={send}>
      <div className="form-group"><label htmlFor="em">Email</label>
        <input id="em" type="email" autoComplete="email" inputMode="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" autoFocus /></div>
      {err && <p className="small" style={{ color: 'var(--danger)', marginBottom: 10 }}>{err}</p>}
      <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Sending…' : 'Email me a sign-in code'}</button>
    </form> : <form onSubmit={verify}>
      <p className="small muted" style={{ marginBottom: 12 }}>We sent a 6-digit code to <b>{email}</b>.</p>
      <div className="form-group"><label htmlFor="otp">Code</label>
        <input id="otp" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="123456" autoFocus
          style={{ fontSize: 24, letterSpacing: 8, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }} /></div>
      {err && <p className="small" style={{ color: 'var(--danger)', marginBottom: 10 }}>{err}</p>}
      <button className="btn btn-primary btn-block" disabled={busy || code.length < 6}>{busy ? 'Checking…' : 'Sign in'}</button>
      <div className="row" style={{ justifyContent: 'space-between', marginTop: 12 }}>
        <button type="button" className="btn-link small" onClick={() => { setStep('email'); setCode(''); setErr(null); }}>Change email</button>
        <button type="button" className="btn-link small" onClick={send} disabled={busy}>Resend code</button>
      </div>
    </form>}
    <p className="tiny faint center" style={{ marginTop: 22 }}>v{APP_VERSION}</p>
  </div></Splash>;
}

export const Logo = ({ size = 18 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2"><path d="M12 2L2 7l10 5 10-5-10-5z" /><path d="M2 17l10 5 10-5" /><path d="M2 12l10 5 10-5" /></svg>;

// ── SHELL ──
const PAGES = ['dashboard', 'orders', 'deliveries', 'inventory', 'customers', 'settings', 'customer'];
const parseHash = () => { const [p, ...rest] = (location.hash.replace(/^#\/?/, '') || 'dashboard').split('/'); return { page: PAGES.includes(p) ? p : 'dashboard', arg: rest.length ? decodeURIComponent(rest.join('/')) : null }; };

function Shell({ onSignOut }) {
  const app = useApp();
  const { toast, setToast, activeYear, setActiveYear, visibleYears, sync, mode, user, ledger, data } = app;
  const phone = usePhone();
  const [route, setRoute] = useState(parseHash);
  const [navArg, setNavArg] = useState(null);         // in-memory extras (e.g. focus an order)
  const [quickDeliver, setQuickDeliver] = useState(false);
  useEffect(() => { const f = () => setRoute(parseHash()); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  // Hash routing → the phone's Back button moves between screens instead of leaving the app.
  const navigate = useCallback((page, arg, extra) => {
    setNavArg(extra || null);
    const h = '#/' + page + (arg ? '/' + encodeURIComponent(arg) : '');
    if (location.hash !== h) location.hash = h; else setRoute(parseHash());
    window.scrollTo(0, 0);
  }, []);

  const openCount = useMemo(() => data.orders.filter(o => !ledger.isFullyDelivered(o.id) && Object.keys(o.products || {}).length).length, [data.orders, ledger]);
  const alerts = ledger.exceptions.filter(e => !e.resolved).length;

  const nav = [
    { id: 'dashboard', label: 'Home', long: 'Dashboard', icon: 'dashboard', badge: alerts || null },
    { id: 'orders', label: 'Orders', long: 'Orders', icon: 'orders', badge: openCount || null },
    { id: 'deliveries', label: 'Deliveries', long: 'Deliveries', icon: 'truck' },
    { id: 'inventory', label: 'Stock', long: 'Inventory', icon: 'inventory' },
    { id: 'customers', label: 'Customers', long: 'Customers', icon: 'users' },
    { id: 'settings', label: 'Settings', long: 'Settings', icon: 'settings' }
  ];
  const page = route.page;
  const props = { onNavigate: navigate, navArg };
  const screen = page === 'orders' ? <Orders {...props} /> : page === 'deliveries' ? <Deliveries {...props} /> : page === 'inventory' ? <Inventory {...props} />
    : page === 'customers' ? <Customers {...props} /> : page === 'customer' ? <CustomerDetail name={route.arg} {...props} />
    : page === 'settings' ? <Settings onSignOut={onSignOut} /> : <Dashboard {...props} />;
  const title = (nav.find(n => n.id === page) || { long: page === 'customer' ? 'Customer' : 'Dashboard' }).long;
  const yearSelect = <select value={activeYear} onChange={e => setActiveYear(e.target.value)} aria-label="Fiscal year">
    {visibleYears.map(y => <option key={y} value={y}>FY {y}</option>)}<option value="all">All years</option></select>;

  return <>
    {/* desktop sidebar */}
    <aside className="sidebar">
      <div className="sidebar-header"><span className="logo"><Logo /></span><div><h1>Quantum Ag</h1><p>Inventory & Delivery</p></div></div>
      <nav className="nav-items">
        {nav.map(n => <button key={n.id} className={'nav-item' + (page === n.id || (n.id === 'customers' && page === 'customer') ? ' active' : '')} onClick={() => navigate(n.id)}>
          <Icon name={n.icon} />{n.long}{n.badge ? <span className="badge">{n.badge}</span> : null}</button>)}
      </nav>
      <div className="sidebar-foot">
        <div className="row" style={{ marginBottom: 8 }}><span>Year</span><div className="grow">{React.cloneElement(yearSelect, { style: { background: '#0f172a', color: '#fff', borderColor: '#334155', minHeight: 30, padding: '3px 6px', fontSize: 12 } })}</div></div>
        {user && <div className="ellipsis" title={user.email} style={{ marginBottom: 6 }}>{user.email}</div>}
        <div className="row" style={{ justifyContent: 'space-between' }}><span>v{APP_VERSION}</span><SyncPill sync={sync} mode={mode} onClick={() => navigate('settings')} /></div>
      </div>
    </aside>

    {/* phone top bar */}
    <header className="topbar">
      <span className="logo" style={{ width: 28, height: 28 }}><Logo size={15} /></span>
      <h1 className="ellipsis">{title}</h1>
      {yearSelect}
      <SyncPill sync={sync} mode={mode} onClick={() => navigate('settings')} compact />
      <button className="btn-icon" onClick={() => navigate('settings')} aria-label="Settings"><Icon name="settings" size={18} /></button>
    </header>

    <main className="main" key={page + (route.arg || '')}>{screen}</main>

    {/* phone tab bar — Deliver is the centre action because it's the job done in the field */}
    <nav className="tabbar" aria-label="Main">
      {[nav[0], nav[1]].map(n => <TabBtn key={n.id} n={n} on={page === n.id} onClick={() => navigate(n.id)} />)}
      <button onClick={() => setQuickDeliver(true)} aria-label="New delivery"><span className="fab"><Icon name="truck" size={22} /></span><span>Deliver</span></button>
      {[nav[3], nav[4]].map(n => <TabBtn key={n.id} n={n} on={page === n.id || (n.id === 'customers' && page === 'customer')} onClick={() => navigate(n.id)} />)}
    </nav>

    {quickDeliver && <NewDeliveryModal onClose={() => setQuickDeliver(false)} />}
    {toast && <div className="toast" role="status" key={toast.key}><span className="grow">{toast.msg}</span>
      {toast.undo && <button onClick={() => { toast.undo(); setToast(null); }}>Undo</button>}
      <button onClick={() => setToast(null)} aria-label="Dismiss" style={{ color: '#94a3b8' }}>✕</button></div>}
  </>;
}
const TabBtn = ({ n, on, onClick }) => <button className={on ? 'on' : ''} onClick={onClick}><Icon name={n.icon} size={22} />{n.badge ? <span className="pip">{n.badge}</span> : null}<span>{n.label}</span></button>;

export function SyncPill({ sync, mode, onClick, compact, light }) {
  if (mode !== 'neon') return <button className={'sync' + (light ? ' light' : '')} onClick={onClick} title="Data is stored on this device only"><span className="dot" />{compact ? 'Local' : 'This device only'}</button>;
  const label = sync.status === 'ok' ? (sync.pending ? 'Saving…' : 'Synced') : sync.status === 'syncing' ? 'Syncing…' : sync.status === 'offline' ? `Offline${sync.pending ? ' · ' + sync.pending : ''}` : sync.status === 'error' ? 'Sync error' : '…';
  const cls = sync.status === 'ok' && sync.pending ? 'syncing' : sync.status;
  return <button className={'sync ' + cls + (light ? ' light' : '')} onClick={onClick} title={sync.error || (sync.lastSync ? 'Last synced ' + new Date(sync.lastSync).toLocaleTimeString() : '')}><span className="dot" />{label}</button>;
}
