import React from 'react';
import { createRoot } from 'react-dom/client';
import { Root } from './App.jsx';
import { NEON } from './config.js';
import { createNeonBackend } from './lib/backend-neon.js';

// `?local` (or blank config) runs without a server: data stays in this browser only.
const local = new URLSearchParams(location.search).has('local') || !NEON.authUrl || !NEON.dataUrl;
const backend = local ? null : createNeonBackend(NEON);

class Boundary extends React.Component {
  constructor(p) { super(p); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  componentDidCatch(err, info) { console.error(err, info); }
  render() {
    if (!this.state.err) return this.props.children;
    return <div style={{ padding: 32, fontFamily: 'system-ui', maxWidth: 560, margin: '40px auto' }}>
      <h2>Something went wrong</h2>
      <p style={{ color: '#475569', margin: '8px 0 16px' }}>Your data is safe — it's saved on this device and on the server. Reload to continue.</p>
      <pre style={{ background: '#f1f5f9', padding: 12, borderRadius: 8, whiteSpace: 'pre-wrap', fontSize: 12 }}>{String(this.state.err?.message || this.state.err)}</pre>
      <button onClick={() => location.reload()} style={{ marginTop: 16, padding: '10px 18px', borderRadius: 8, border: 0, background: '#1e40af', color: '#fff', fontWeight: 600 }}>Reload</button>
    </div>;
  }
}
createRoot(document.getElementById('root')).render(<Boundary><Root backend={backend} /></Boundary>);
