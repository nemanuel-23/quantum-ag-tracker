# Quantum Ag Tracker — Work Log

Running log of changes, newest first. One entry per working session.
Claude reads the top entry at the start of each session to catch up.

> **How this stays current:** at the end of every session, Claude appends a new
> entry to the top of this file. The deploy/publish scripts commit `docs/` along
> with code, so the log travels with the project on GitHub.

---

## Session 4f — 2026-12-18 · Order planner (v7.2), Boron PO line removed

**Data (done in the live app, Inventory → Purchase orders)**
- PO-2027-001: removed the Boron 7% Tote line (1,590 gal) — it was never actually ordered from BW. Remaining lines unchanged:
  BioCast Max Tote 2,120, Amino Tote 1,590, HF12 Tote 1,060, Relax Rx 2.5 Gal 180 (received).

**App v7.2 (preview build — NOT live yet)**
- New Inventory tab **Order planner** (`src/screens/OrderPlanner.jsx`, logic in `src/lib/planner.js`).
  Owed on open orders (ledger `orderOwed`, any year, closed orders ignored) − on hand − on PO → what to buy.
  Totes: customers in a group (Webster Ag, Mensik — from Customers → groups) are combined; each piece becomes
  full totes (265) + remainder. Remainder ≥ 100 gal = partial tote (arrives weighed out); < 100 gal = weighed in
  house from leftover stock, pooled into one ≥100 gal partial if gallons must be bought. Jugs/units shown as shortages
  (2.5-gal jugs also as a jug count). Settings: tote size, min partial, "top off partials from leftover stock"
  (stored on the device). Buttons: **Copy list**, **Create PO from plan** (opens the normal PO form pre-filled).
- Tote breakdowns: on Inventory → Stock and the Order planner, every tote product's numbers carry the totes underneath
  (On hand 405 → "1 full + 140"; Cust. orders 1,070 → "3 full + 250 + 25 in-house" using the real per-customer/group pieces;
  On PO 1,590 → "6 full"; negative Available → "short …"). Planner Order column explains itself ("2 full + 250").
- Planner Jugs & units rows now open a customer breakdown (qty + jugs per customer/group), like the Totes rows.
- Renamed: **Owed → Cust. orders** (what customers ordered and you still owe them) and **On order → On PO** (ordered from BW,
  not received) on Inventory, the product detail, Dashboard "Products short" and the PO screens; PO status "On order" → "Ordered".
- `POModal` exported and takes an optional `prefill`; `AppContext` exported (tests).
- Tests: `npm run test:planner` — planner math 19, planner + Stock/Planner screen render on the Dec 18 scenario 25. Existing
  sync/ledger suites need `fixtures/data.json`, which isn't on this machine, so they were not re-run.

**Open items**
- Nick: run `7 - Deploy v7 Preview.command`, check Inventory → Order planner at /preview/, then `8 - Go Live v7.command`.
- New PO still to be created for the shortfalls (Dec 18 numbers: Boron 780, BioCast Max 917.5, Relax Rx 836, Zinc 9% 365,
  Moly 10% 178, HF12 100 gal; jugs 401 45, BioCast Max 2.5 26, Amino 2.5 10; Defend FC 8, FS 9).
- Amino Tote PO (1,590) exceeds the net need by ~844 gal — Nick to decide whether to keep.

---

## Session 4e — 2026-12-11 · BW early-order invoicing, BioCast archived

**Data (Neon; changes logged in `record_history`)**
- Orders marked invoiced (`invoiced: true`, `invoicedAt`, new `qboInvoice` field):
  Tyler Mensik 12/7 → QBO #1377, Dan Mensik 12/7 → #1378 (both 12% early order discount);
  DJ Mottl 12/10 → #1379 (12% discount); Nick Emanuel 12/10 → #1380 (billed to Charles Emanuel & Sons
  at 2027 dealer cost, 0% financing); Tom Sobota 12/11 → #1381 (0% financing).
- Tom Sobota order: line corrected from `biocast-25` (old BioCast, $52) to `biocast-max-25` (BioCast Max 2.5 Gal, $94.50).
- Archived `biocast-25` and `biocast-tote` (old non-Max BioCast, not on the 2027 list; no orders, stock or POs used them).
  They no longer appear in product pickers. Restore via Settings → Products → Show archived.

---

## Session 4d — 2026-12-07 · Archive 13 old products, go-live script

**Data (Neon; backup table `records_backup_20261207_archive`)**
- Archived 13 unpackaged pre-2027 products (Sweet, NForce, Ntrust, CornWorX, SoyWorX, Advance,
  CaBoom, SeaAmino, Respite, Fixate, Synergy, Melted Manure, PiKSi Dust): `archived: true`,
  `archivedAt: 2026-12-07`. None had orders, deliveries or stock. 59 active products remain.

**App (v7.1 build refreshed)**
- Archived products are hidden from every product picker (orders, deliveries, returns, receiving,
  POs) and from the Inventory list unless they still have stock, owed or on-order quantity.
- Settings → Products: "Show archived (n)" toggle, Archived tag, Archive/Restore button in the
  product editor. Saving a product now keeps any extra fields it already had.
- Tests: ledger 153, sync 19, flows 16 desktop / 15 phone, PO flow — all pass.

**Go-live**
- New `8 - Go Live v7.command`: checks the build (v7, size, no secrets), fast-forward sync, CNAME
  guard, tags current live as `v6.0-final` (rollback point), copies `preview/index.html` →
  `index.html`, commits, pushes (no force). Preview URL keeps working.
- After go-live: Supabase project for this app can be deleted once Nick confirms v7 is good.

---

## Session 4c — 2026-12-07 (11:40) · v7.1: purchase orders, 2027 prices, sync race fix

**Data (Neon; backup table `records_backup_20261207_prices`)**
- Every order got a `prices` snapshot at its 2026 prices, so the new list doesn't re-price history.
- 2027 BW Fusion price list loaded: 29 existing products re-priced, 24 new (Bulk sizes, BLG/401 tote,
  Environoc 501, Seed Treatment ×3, Ntrust tote/2.5, Manure Unlocked, Moly 10%, K ACE bulk,
  Neutral Balance, RepleNish tote). 72 products total. Not on the 2027 list (prices left alone):
  BioCast (non-Max), Defend PC/PS, ZincNine tote/2.5, and old unpackaged items (Sweet, NForce,
  Ntrust, CornWorX, SoyWorX, Advance, CaBoom, SeaAmino, Respite, Fixate, Synergy, Melted Manure, PiKSi).
- Pumps/totes zeroed: the 3 deliveries still holding equipment were marked fully returned 12/7
  (`equipmentClosedOut: FY2026 season close-out`).
- Marked invoiced (12/7): Ross Janak 4/6, Brad Ferguson 7/15, Brian Vech 7/27.

**App v7.1**
- **Purchase orders** (Inventory → Purchase orders): PO-2027-### numbering, supplier, expected date,
  optional cost/unit. "On order" column; receive all or part, and receipts are tagged with the PO and
  move into On hand / Available. Dashboard "Products short" shows On order and Still to order.
- Fix: Dashboard "Not invoiced" counted earlier-year orders, but the Orders page hid them. Earlier-year
  orders that are delivered and not invoiced now carry into the current year's list.
- Fix (sync race): after a pull, the app could re-upload pre-pull values for ~0.2 s (seen at 16:51
  when the season-reset rows bounced). Data ref is now updated eagerly. Regression test added (19 sync tests).
- Order prices captured on save; Packaging adds Bulk and 15 Gal.
- Tests: sync 19, ledger 153, flows 16/15, PO flow 6. All pass.

---

## Session 4b — 2026-12-07 (10:40) · FY2027 season reset

**Done in Neon** (backup first: table `records_backup_20261207_preseason`, 240 rows)
- Closed the 7 still-open FY2026 orders (`closed: true`, reason "FY2026 season close-out"):
  Nick Emanuel 12/18, Brad Ferguson 5/19, Mitch Novacek 6/5, Jonathan Muehlich 7/15,
  Lloyd Cuda 7/27, Joe Knobbe 5/1, Kreikemeier Ag 5/1. Nothing was deleted; they owe nothing now.
- Ross Janak's undated order (o18) was dated 2026-04-06 (its delivery date) so it stays in FY2026.
- FY2026 archived in the year picker (still under "All years" / Settings).
- Stock set to Nick's count with one "Physical count correction — FY2027 season-start count"
  adjustment per product (25 products); everything not counted → 0. Boron tote noted "265 + 140".
  Script: `db/season-close-fy2026.mjs`.
- Assumed "BW Zinc 9% 2.5 gal" = **Zinc 9% - 2.5 Gal** (`zinc9-25`, the one on past orders);
  `ZincNine - 2.5 Gal` (zincnine-25, 95 on hand, never used) → 0.

**App** (preview rebuilt): closed orders (label, close/reopen checkbox on the order),
Not Invoiced ignores closed orders with nothing delivered, count adjustments no longer show as
"Received", Inventory "Active" = in stock / owed / moved this year, archived years skipped when
picking the opening year.

**Still on the Dashboard (FY2026 money items, left for Nick):** delivered but not invoiced —
Ross Janak 4/6 (265 BioCast Max tote), Brad Ferguson 7/15 (20 Amino 2.5), Brian Vech 7/27
(152.5 Boron 2.5); over-deliveries — Tate Emanuel Defend FS +1, Dan Mensik BioCast Max 2.5 +12.5.
Pumps/totes still out (5 pumps, 13 totes) carry over — equipment doesn't reset.

**Fix (11:15):** Inventory showed "12.5 over-delivered" on BioCast Max 2.5 after the reset. The
flag counted every historical over-delivery and ignored "Settled" and later counts. Now it only
flags over-deliveries that are unresolved and dated after the product's last count adjustment.
The billing item stays on the Dashboard until it's settled. 4 new ledger tests (153 total).

---

## Session 4 — 2026-12-07 · v7.0: Neon, inventory ledger, mobile rebuild

**Context:** Supabase was paused Nov 3 (export saved). Nick asked for a full review, the
14 feature requests (all of which had already shipped in v6.0), mobile optimization, and
a move to Neon.

**Backend: Supabase → Neon** (project `dark-fog-21338904`, branch `production`)
- Provisioned Neon Auth (email OTP; trusted origin orders.quantumag.farm) and Data API
  (CORS orders.quantumag.farm). Tables: `records` (one row per order/delivery/product/…),
  `record_history` (trigger-logged every change), `attachments` (photos), `app_editors`
  (who may sign in). RLS: editors only, with no hard deletes from the app. SQL in `db/neon-setup.sql`.
- Loaded the Nov 3 export: 240 records (38 orders, 34 deliveries, 29 tickets, 4 returns,
  48 products, 56 customers, 28 inventory rows). Counts verified against the export.
- Connection strings are in the gitignored `.env`. The app ships only the public Auth and Data URLs.

**Architecture**
- `src/` + esbuild → one 349 KB `index.html` (v6: 228 KB + 2.7 MB in-browser Babel + CDN React/Supabase).
- Sync: record-level diff + push (debounced) and incremental pull (30 s while visible, on
  focus, on reconnect). Offline edits are queued in localStorage. Same-record conflicts:
  local wins and the user gets a notice. 16 two-device tests in `test/sync.test.mjs`.
- Own ~80-line Better Auth client instead of `@neon/auth` (the SDK added 600 KB of zod etc.).

**Inventory (the "Defend totals" complaint)**
- Root causes found in data: Defend FC/FS each had **8 (4/13) + 6 "Bulk addition" (4/17)**
  received. The same +6 on 4/17 also hit Defend PC/PS and BioBoost Corn/Soy, which looks
  like one mistaken bulk entry. Defend FS also had 1 delivered on Tate's order after it was
  removed from that order, **and** 1 on the Webster Ag order.
- v6's Available was year-scoped and mixed "sold" with "on the shelf". After the Oct 1 rollover
  it opened on an empty FY2027. v7 uses an all-time physical ledger: On hand / Owed /
  Available, plus a per-product audit trail with a running balance, a flag on suspicious
  bulk entries, and count corrections. 149 assertions in `test/ledger.test.mjs`.
- Data issues now visible in-app: BioCast Max 2.5 (−107.5 on hand) and Boron 7% 2.5 (−102.5)
  have more delivered than ever received (missing receipts). Dan Mensik BioCast Max 2.5
  is +12.5 over-delivered.

**Features / fixes (the 14 requests, re-verified in a real browser)**
- Frozen col 1 was freezing the **checkbox** column on Orders. Now customer + checkbox; verified by scroll test.
- Deliver: one customer/group flow that lists every open order (pre-checked). Over-delivery
  can be flagged *or* added to the order to invoice. Extras are written onto the order. Notes. **Drawn
  signatures** (finger/mouse) + delivered-by defaulting to the signed-in user. Photos compressed
  and synced. Ticket shown immediately with print + share/text.
- Deliveries can now be **edited/deleted** (with undo); v6 had no way to fix a bad delivery.
- Returns: link to order (clears over-delivery), one-tap fill from the Dashboard, printable ticket.
- Bulk invoice records the invoice date. "Deliver together" from a bulk selection.
- Type-ahead product picker everywhere (orders, deliveries, returns, receiving).
- Customers: phone/2nd phone/email/address/notes, tap-to-call/text, open orders, pumps/totes,
  $ not invoiced. Groups at the bottom with totals.
- Dashboard: actionable *Needs attention* panel (over-deliveries, negative stock, overdue pumps),
  sales by product, status rows link to filtered Orders. Open orders from earlier fiscal years stay visible.
- Mobile: bottom tab bar with a centre Deliver button, card lists, full-height sheets, 16px inputs
  (no iOS zoom), home-screen install, hash routing so the phone Back button works.
- Local-date fix: `today()` used UTC, so evening entries got tomorrow's date.

**Verification:** `node test/sync.test.mjs` (16), `node test/ledger.test.mjs` (149),
`python3 test/flows.py` (16 desktop / 15 phone end-to-end workflows on real data), smoke test of
every screen at both sizes with no JS errors. **Not yet verified:** live Neon sign-in and sync
(Claude's sandbox can't reach Neon). Needs Nick's first sign-in on preview, including iPhone Safari.

**State at end of session**
- Live: **v6.0** (Supabase, paused → live site currently can't sync). Preview: **v7.0** built in `preview/index.html`, not yet pushed.
- Deploy with `7 - Deploy v7 Preview.command`. Scripts 4/5/6 retired (4 would have rewritten `.gitignore`).

**Follow-up (10:15):** Nick's first sign-in worked, but the editor check said "not approved".
Cause: Neon didn't give the `authenticated` role access to the `auth` schema, so the identity
lookup returned nothing. Fix (applied to the DB, mirrored in `db/neon-setup.sql`): read the
user from the Data API's verified request claims, falling back to `auth.*` via definer wrappers.
Simulated: Nick → editor, sees 240 records; stranger → 0. The denied screen now has "Check again"
and shows what the DB saw.

**Open items**
- Nick: run script 7, sign in on preview (desktop + iPhone), confirm data looks right.
- Decide the 4/17 "+6 bulk addition" entries (real shipment or mistake). Fix with Inventory → product → History.
- Enter missing receipts for BioCast Max 2.5 / Boron 7% 2.5.
- Then: promote v7 to live, and retire the Supabase project.

---

## Session 3 — 2026-07-21 · Promote v6.0 to LIVE

**What changed**
- Nick reviewed v6.0 in preview (incl. the rebuilt New Delivery flow) — looked good.
- Live data backed up to JSON beforehand.
- Added `6 - Promote v6.0 to Live.command`: copies `preview/index.html` → root
  `index.html`, protects CNAME, pushes fast-forward. Requires typing `GO` to run.
- Ran the promote → **live site is now v6.0**.

**State at end of session**
- Live site: **v6.0** at `https://orders.quantumag.farm/`.
- Preview: **v6.0** at `/preview/` (now matches live; free to use as the next staging slot).
- Rollback: previous **v5.1** preserved in git history (commit `ac24bb1`) and in
  `_v5.1-local-base.html`.

**Clarified this session**
- Preview must be tested via the **deployed URL** (`/preview/`), never by opening
  the local `preview/index.html` file — a `file://` page can't share the login
  session and its magic link always redirects to live. (Recurring confusion; now
  documented here and in DEPLOYMENT.md.)

**Open items**
- Watch for any issues on live now that real users are on v6.0.
- Photo/video delivery attachments remain local-only (stripped before Supabase sync) —
  unchanged, pre-existing behavior.

---

## Session 2 — 2026-07-21 (later) · Documentation & process

**What changed**
- Added this work-log system (`docs/WORKLOG.md`) and a process guide
  (`docs/DEPLOYMENT.md`).
- Updated the deploy scripts so `docs/` is committed on every push — the log
  can't drift out of sync with the code.

**State at end of session**
- Live site: **v5.1** at `https://orders.quantumag.farm/` (unchanged).
- Preview: **v6.0** at `https://orders.quantumag.farm/preview/` — awaiting Nick's review.
- Local repo synced with GitHub (`origin/main`), histories reconciled.

**Open items**
- Nick to review v6.0 in preview, focusing on the **New Delivery** flow (rebuilt
  wholesale, never executed by Claude).
- Back up live data before heavy preview testing (Settings → Export Data JSON) —
  preview shares the same Supabase database.
- When approved: promote preview → live (a promote script will be provided).

---

## Session 1 — 2026-07-21 · v6.0 build (14 features + 10 defect fixes)

Built `index.html` from v5.1 (1,771 lines) → **v6.0** (2,964 lines). Deployed to
`/preview/` only; live left on v5.1.

### Production defects fixed (root causes)

1. **Delivery quantity hard-clamped.** Inputs had `max={remaining}` + `Math.min`,
   making over-delivery impossible; Inventory further hid it with
   `fmt(Math.max(0, snd))`. Both removed — negative "sold, not delivered" is now
   the weigh-back signal.
2. **Group delivery discarded typed quantities.** `save()`'s group branch
   recomputed each order's remaining and wrote *that*, ignoring the operator's
   entries, then marked the order paid. Every group delivery recorded as full.
   Replaced with one allocation path shared by all delivery modes.
3. **Delivery picker filter inverted** (`status!=='paid' || !fullyDelivered`).
   `||` short-circuited, so fully-delivered orders still appeared. Now purely
   quantity-driven.
4. **Inventory math mixed fiscal years.** Selectors summed *all* orders while the
   UI scoped to one year → last season's orders subtracted from this season's
   stock. Now year-scoped. A single non-numeric qty also NaN-poisoned (or
   string-concatenated) a whole column; every reduce now runs through `num()`.
5. **Supabase sync could drop a local write.** `isRemoteUpdate` was cleared in
   the push effect, but an identical remote payload made React bail out of the
   render, leaving the flag set — so the *next* real edit was swallowed. Flag is
   now cleared by the code that sets it; writes debounced 800 ms.
6. **Frozen first column** wasn't possible with `border-collapse:collapse`
   (borders drop off sticky cells). Switched affected tables to
   `border-collapse:separate` with box-shadow borders + opaque backgrounds.
7. **Matrix row click opened the wrong order.** Rows aggregate a customer's
   orders but `.find()` returned the first. Opens directly when unambiguous,
   else prompts.
8. **Pump returns were boolean** — "5 out, 3 back" was unrepresentable. Promoted
   to quantities, with a migration for existing records.
9. **Stale-closure effects** in the delivery modal intermittently rendered an
   empty product list.
10. **Undated orders vanished** (regression caught by the test harness). Seed row
    o18 (Ross Janak, 265 units) has a blank date → `'Undated'` pseudo-year, which
    year-scoping excluded from every year. Now folded into whichever year is viewed.

### Features (the 14 requested)

| # | Feature |
|---|---------|
| 1 | Frozen column 1 on all pages |
| 2 | Deliver from an order row, and from inside the order modal |
| 3 | Deliver multiple orders for one customer (not just defined groups); over-delivery allowed + flagged |
| 4 | Bulk status / mark-invoiced on Orders (visible-selection only) |
| 5 | Groups moved below All Customers; customer phone via `customerMeta` side-car map |
| 6 | Searchable, A–Z sorted product picker on order creation |
| 7 | Delivery notes, printed on the ticket |
| 8 | Add products to a delivery, written back onto the order |
| 9 | Typed electronic signatures + "Delivered By" user (managed in Settings) |
| 10 | Inventory product click → opens every order containing it |
| 11 | Year-scoped, NaN-hardened totals with footed columns |
| 12 | Bulk inventory search + A–Z sort |
| 13 | Per-customer pump totals + dashboard pump/tote tracker |
| 14 | Return tickets that credit inventory (incl. weigh-back) |

### Data-model changes (all backward-compatible via `migrate()`)
- New arrays: `returns` (return tickets), and `settings.users` (signature dropdown).
- New map: `customerMeta` keyed by customer name → `{phone, email, notes}`.
  Rename logic moves the key with the customer.
- Deliveries gained `pumpsReturnedQty` / `totesReturnedQty` (partial returns),
  `notes`, `deliveredBy`, `driverSig`, `customerSig`, `signedAt`, `overage`.
- Orders gained `hasOverage` flag.
- `migrate()` is the single schema-fix path (was duplicated in 3 places that had
  already drifted); spreads originals first so unknown fields survive.

### Verification
- 54-assertion Node harness over the **real** selector source: fiscal-year
  boundaries, over/under-delivery, returns crediting inventory, multi-order
  allocation, pump-return migration, NaN handling. All pass.
- JSX-aware structural scanner (validated against the known-good v5.1 as an
  oracle) — clean.
- Not executed in a live browser by Claude (no offline transpiler; sandbox can't
  reach the file). Nick confirmed the login screen renders and preview loads.

### Process changes this session
- Established that **local repo was a fresh `git init`**, unrelated to GitHub's
  16-commit history. Reconciled by re-anchoring local `main` to `origin/main`.
- Confirmed GitHub's live `index.html` was byte-identical to the v5.1 base
  (minus one stray leading blank line from web-editor pasting).
- Replaced the old copy-paste-into-GitHub workflow with double-click `.command`
  scripts (see `docs/DEPLOYMENT.md`).
- Adopted a **preview deploy** pattern: v6.0 at `/preview/`, live untouched.
- Documented the **magic-link auth quirk**: `emailRedirectTo` is hardcoded to the
  root domain, so preview login must piggyback on the shared same-origin session
  (sign in on live first, then open `/preview/`).
