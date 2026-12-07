// Builds ONE SQL statement that loads a v6/Supabase JSON export into the v7 `records` table.
// Usage: node db/build-seed.mjs <export.json> > seed.sql   (seed.sql holds customer data — never commit it)
import fs from 'fs';
import { migrate } from '../src/lib/migrate.js';
import { toRecordMap, splitKey } from '../src/lib/records.js';
const raw = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const data = migrate(raw?.app_data_row?.data || raw);
const rows = [...toRecordMap(data)].map(([k, json]) => { const [kind, id] = splitKey(k); return [kind, id, JSON.parse(json)]; });
const body = JSON.stringify(rows);
if (body.includes('$seed$')) throw new Error('delimiter collision');
process.stdout.write(`insert into public.records (kind,id,data) select r->>0, r->>1, r->2 from jsonb_array_elements($seed$${body}$seed$::jsonb) r on conflict (kind,id) do nothing`);
console.error(rows.length + ' records, ' + body.length + ' bytes');
