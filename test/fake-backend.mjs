// In-memory stand-in for the Neon Data API `records` table (same semantics as the SQL).
export function makeServer() {
  const rows = new Map(); let clock = 0; const history = [];
  const ts = () => new Date(Date.UTC(2026, 11, 7, 12, 0, 0, ++clock)).toISOString();
  return {
    rows, history,
    backend(user = 'u1') {
      return {
        scope: 'test',
        async pull(since) { return [...rows.values()].filter(r => !since || r.updated_at >= since).sort((a, b) => a.updated_at.localeCompare(b.updated_at)).map(r => ({ ...r, data: JSON.parse(JSON.stringify(r.data)) })); },
        async push(recs) { recs.forEach(r => { const k = r.kind + ':' + r.id; if (rows.has(k)) history.push(rows.get(k)); rows.set(k, { ...r, data: JSON.parse(JSON.stringify(r.data)), updated_at: ts(), updated_by: user }); }); return recs.length; }
      };
    }
  };
}
export const memStorage = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
