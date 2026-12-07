// FY2026 → FY2027 season reset (Dec 7, 2026). Prints the SQL statements as JSON.
//  • closes every still-open order (kept as history, owes nothing, archived with FY2026)
//  • dates the one undated order (Ross Janak) to its delivery date so it stays in FY2026
//  • archives FY2026 in the year picker
//  • brings every product's On Hand to the physical count with one "count" adjustment each
import fs from 'fs';
import { migrate } from '../src/lib/migrate.js';
import { buildLedger } from '../src/lib/ledger.js';
import { lines, round } from '../src/lib/util.js';

const DATE = '2026-12-07';
export const COUNT = { // Nick's season-start count; everything else → 0
  'boron7-tote': 405, 'amino-tote': 155, 'humical': 225,
  'amino-25': 180, 'blg': 60, 'zinc9-25': 120, 'boron7-25': 100, 'bioboost-soy': 1,
  'biocast-max-25': 35, 'relaxrx-25': 12.5, 'humical-25': 25
};
const NOTES = { 'boron7-tote': 'counted 265 + 140' };

export function seasonClose(data) {
  const L = buildLedger(data, { activeYear: '2026', fyStart: data.settings.fiscalYearStart, fyLabel: data.settings.fiscalYearLabel });
  const changed = [];
  const orders = data.orders.map(o => {
    if (!o.date && o.id === 'o18') { const d = L.deliveriesByOrder[o.id]?.[0]?.date || '2026-04-06'; changed.push(['order', o.id]); return { ...o, date: d, notes: [o.notes, 'Date set to delivery date at FY2026 close'].filter(Boolean).join(' · ') }; }
    if (lines(o.products).length && !L.isFullyDelivered(o.id) && !o.closed) { changed.push(['order', o.id]); return { ...o, closed: true, closedAt: DATE, closedReason: 'FY2026 season close-out' }; }
    return o;
  });
  const inventory = { ...data.inventory };
  const pids = new Set([...Object.keys(L.byProduct), ...Object.keys(COUNT)]);
  const adj = [];
  pids.forEach(pid => {
    const cur = L.byProduct[pid]?.onHand || 0;
    const delta = round((COUNT[pid] || 0) - cur);
    if (!delta) return;
    const inv = inventory[pid] || { starting: 0, additions: [] };
    inventory[pid] = { ...inv, additions: [...(inv.additions || []), { id: 'count-fy27-' + pid, date: DATE, qty: delta, type: 'adjustment', note: 'Physical count correction — FY2027 season-start count' + (NOTES[pid] ? ' (' + NOTES[pid] + ')' : ''), by: 'Nick Emanuel' }] };
    changed.push(['inventory', pid]); adj.push([pid, cur, COUNT[pid] || 0, delta]);
  });
  const settings = { ...data.settings, archivedYears: [...new Set([...(data.settings.archivedYears || []), '2026'])] };
  changed.push(['meta', 'settings']);
  return { data: { ...data, orders, inventory, settings }, changed, adj };
}

if (process.argv[2]) {
  const raw = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const data = migrate(raw?.app_data_row?.data || raw);
  const { data: next, changed, adj } = seasonClose(data);
  const val = (kind, id) => kind === 'order' ? next.orders.find(o => o.id === id) : kind === 'inventory' ? next.inventory[id] : next.settings;
  const q = s => "'" + String(s).replace(/'/g, "''") + "'";
  const stmts = changed.map(([k, id]) => `insert into public.records (kind,id,data) values (${q(k)},${q(id)},$v$${JSON.stringify(val(k, id))}$v$::jsonb) on conflict (kind,id) do update set data = excluded.data, deleted = false`);
  console.error(adj.map(a => a.join(' → ')).join('\n'));
  console.error(changed.length + ' records');
  process.stdout.write(JSON.stringify(stmts));
}
