// Pure helpers shared by every screen. No React in here so they can be unit-tested in Node.

export const uid = () => 'id_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36);

// Coerce anything to a finite number. One bad value from a hand-edited import or a
// legacy string qty used to turn a whole inventory column into NaN.
export const num = v => { const n = typeof v === 'number' ? v : parseFloat(v); return Number.isFinite(n) ? n : 0; };

// Round away float noise (88.48 + 81.95 etc.) before display or comparison.
export const round = (n, dp = 2) => { const f = 10 ** dp; return Math.round(num(n) * f) / f; };

export const fmt = n => n == null ? '—' : typeof n === 'number'
  ? round(n, 2).toLocaleString('en-US', { maximumFractionDigits: 2 }) : n;

export const money = n => '$' + round(n, 2).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const moneyShort = n => {
  const v = round(n, 0);
  return Math.abs(v) >= 10000 ? '$' + (v / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 }) + 'k' : '$' + v.toLocaleString('en-US');
};

export const fmtDate = d => {
  if (!d) return '—';
  const dt = new Date(d + 'T00:00:00');
  return isNaN(dt) ? '—' : dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};
export const fmtDateShort = d => {
  if (!d) return '—';
  const dt = new Date(d + 'T00:00:00');
  return isNaN(dt) ? '—' : dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

// Local calendar date, NOT UTC. `toISOString()` rolled the date forward every evening
// after 6pm Central, so late deliveries were stamped with tomorrow's date.
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const productDisplayName = p => !p ? '' : (p.packaging ? `${p.name} - ${p.packaging}` : p.name);

export const sumValues = obj => Object.values(obj || {}).reduce((s, v) => s + num(v), 0);

// Positive product lines only, as [pid, qty] pairs.
export const lines = obj => Object.entries(obj || {}).filter(([, q]) => num(q) > 0).map(([p, q]) => [p, num(q)]);

export function getFiscalYear(dateStr, fyStart, fyLabel) {
  if (!dateStr) return 'Undated';
  const d = new Date(dateStr + 'T00:00:00');
  if (isNaN(d)) return 'Undated';
  const year = d.getFullYear(), month = d.getMonth() + 1, day = d.getDate();
  const sm = fyStart?.month || 1, sd = fyStart?.day || 1;
  if (sm === 1 && sd === 1) return String(year);
  const startYear = (month > sm || (month === sm && day >= sd)) ? year : year - 1;
  const lbl = fyLabel || 'range';
  if (lbl === 'end') return String(startYear + 1);
  if (lbl === 'start') return String(startYear);
  return startYear + '-' + (startYear + 1);
}

export function getAvailableYears(orders, fyStart, fyLabel) {
  const years = new Set();
  orders.forEach(o => years.add(getFiscalYear(o.date, fyStart, fyLabel)));
  years.delete('Undated');
  years.add(getFiscalYear(today(), fyStart, fyLabel));
  return [...years].sort().reverse();
}

export const byName = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });

export const telHref = phone => 'tel:' + String(phone || '').replace(/[^0-9+]/g, '');
export const smsHref = phone => 'sms:' + String(phone || '').replace(/[^0-9+]/g, '');

// Format whatever the user typed into (402) 555-0123 when it is a plain 10-digit US number.
export const formatPhone = raw => {
  const d = String(raw || '').replace(/\D/g, '');
  if (d.length === 10) return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
  if (d.length === 11 && d[0] === '1') return `(${d.slice(1, 4)}) ${d.slice(4, 7)}-${d.slice(7)}`;
  return String(raw || '').trim();
};

export const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Simple fuzzy match: every whitespace-separated token must appear somewhere.
// "bc tote" finds "BioCast Max - Tote"; "bmt" finds it via word initials.
export function matches(text, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  const t = String(text || '').toLowerCase();
  const initials = t.split(/[^a-z0-9]+/).filter(Boolean).map(w => w[0]).join('');
  return q.split(/\s+/).every(tok => t.includes(tok) || initials.startsWith(tok));
}
