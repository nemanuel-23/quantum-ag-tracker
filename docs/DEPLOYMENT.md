# Quantum Ag Tracker — How It's Built & Deployed

Read this before touching the deploy flow. Newest changes are in `WORKLOG.md`.

---

## The app in one paragraph (v7)

A React app written in `src/` and **compiled** into one self-contained HTML file with
esbuild. There's no CDN script and no in-browser Babel any more (v6 sent 2.7 MB of Babel to
every phone). Data lives in **Neon Postgres**, one row per record (each order, delivery,
product, customer…) in the `records` table. The app reaches it from the browser through
the **Neon Data API**, and **Neon Auth** signs people in with emailed 6-digit codes.
Row-level security means only emails in `app_editors` can read or write. Every write is
logged in `record_history`. Each device also keeps a full local copy, so the app opens
and works offline and syncs when the signal returns.

- **Repo:** `https://github.com/nemanuel-23/quantum-ag-tracker` (GitHub Pages)
- **Live:** `https://orders.quantumag.farm/` → root `index.html` (still **v6.0 on Supabase** until promoted)
- **Preview:** `https://orders.quantumag.farm/preview/` → `preview/index.html` (**v7.0 on Neon**)
- **Custom domain:** the `CNAME` file. **Never delete it.**

## Repo layout

```
index.html              ← LIVE app (v6.0 until v7 is promoted)
preview/index.html      ← PREVIEW app (built output — don't edit by hand)
CNAME                   ← custom domain
src/                    ← v7 source (React). Edit here, then build.
  App.jsx  state.jsx  main.jsx  config.js  styles.css
  lib/      ledger.js (inventory math) · sync.js (Neon sync) · records.js · migrate.js · backend-neon.js
  screens/  Dashboard · Orders · OrderModal · Deliveries · Inventory · Customers · Settings · delivery/*
  ui/kit.jsx  shared components (modal, type-ahead picker, signature pad…)
build/build.mjs         ← bundles src/ → dist/index.html
db/neon-setup.sql       ← database schema + security (already applied)
db/build-seed.mjs       ← turns a JSON backup into a one-shot SQL load
test/                   ← sync.test.mjs, ledger.test.mjs (node), smoke.py / flows.py (browser)
docs/                   ← this file + WORKLOG.md
```
Local-only (gitignored): `.env` (database password), `*.command`, `*-export-*.json`,
`fixtures/`, `dist/`, `node_modules/`.

## Building

```bash
npm install                      # once
node build/build.mjs             # → dist/index.html (talks to Neon)
node build/build.mjs --local     # → dist/index.local.html (no server; data stays in the browser)
cp dist/index.html preview/index.html
node test/sync.test.mjs && node test/ledger.test.mjs
```
Claude normally does this and leaves the result in `preview/index.html`.

## Deploying (double-click scripts, no terminal)

| Script | Purpose | Changes GitHub? |
|---|---|---|
| `1 - Check GitHub First.command` | Read-only status | No |
| `7 - Deploy v7 Preview.command` | Publish `preview/` + `src/` + `docs/` | Yes (preview only) |
| `8 - Go Live v7.command` | Tag old live `v6.0-final`, copy `preview/index.html` → `index.html`, push | Yes (live) |
| `2 - Publish Update.command` | Push root `index.html` to live | Yes (live) |
| `4`, `5`, `6` | **Retired** (v6-era). They now just print a notice. | — |

Script 7 refuses to run if GitHub has commits you don't, if `CNAME` is missing, or if
anything that looks like a database password is about to be committed. **None of the
scripts force-push.**

Promoting v7 to live: run `8`. It saves the current live page as git tag `v6.0-final`
first, so rollback is `git checkout v6.0-final -- index.html` + commit + push.
After go-live, the routine is: Claude rebuilds → `7` publishes preview → check it →
`8` copies preview to live.

## Neon

| | |
|---|---|
| Project | `dark-fog-21338904` (org `org-wild-band-26785814`, region us-east-2) |
| Branch | `production` (`br-falling-fog-be1mcag8`), database `neondb` |
| Auth URL | `https://ep-royal-poetry-bet61jvd.neonauth.c-9.us-east-2.aws.neon.tech/neondb/auth` |
| Data API | `https://ep-royal-poetry-bet61jvd.apirest.c-9.us-east-2.aws.neon.tech/neondb/rest/v1` |
| Secrets | `.env`. `DATABASE_URL` has the owner password: **never** put it in `src/` or any HTML. |

- **Who can sign in:** rows in `app_editors` (email + display name). Anyone else who
  signs in sees "Not approved yet". Add someone with SQL in the Neon console:
  `insert into app_editors (email, display_name) values ('x@y.com','Name');`
- **Trusted origin:** `https://orders.quantumag.farm` (Auth) and CORS on the Data API.
  Opening the app from another address (e.g. a `file://` copy) can't sign in. Use `?local`
  for an offline sandbox instead.
- **History / undo:** every insert/update is copied into `record_history` with who and when.
  Deletes are tombstones (`deleted = true`), never hard deletes.
- **Photos:** stored in the `attachments` table (compressed ~100 KB JPEGs) and loaded only
  when a ticket is opened. Videos stay on the device that recorded them.
- **Backups:** Settings → *Download backup (JSON)*. Neon also keeps point-in-time history
  (6 h on the free plan). Restore via Settings → *Restore from backup*.

## Auth — how sign-in works now

Enter email → Neon emails a 6-digit code → type it in. No magic link, so it works inside
a home-screen app on a phone and on `/preview/` directly. The v6 "sign in on live first"
dance is gone. Sessions last until you sign out.
If Safari ever refuses the sign-in cookie (cross-site), the app falls back to a stored
session token automatically.

## Data & safety

- Live (v6) still reads/writes the **paused Supabase** project. Preview (v7) uses **Neon**.
  The two are separate databases. Neon was loaded from the Nov 3, 2026 Supabase export.
- Every device keeps a local copy and a queue of unsent changes, so working offline is safe.
- Two people editing **different** records never collide. If both edit the **same** record
  at once, the later save wins and the other person gets a notice. The earlier version is
  still in `record_history`.

## Git recovery notes

- Local `main` is a true continuation of `origin/main`: normal `push`/`pull`.
- Stale `.git/*.lock` files from an interrupted run are cleared by the scripts.
- Push rejected (non-fast-forward)? Run `1 - Check GitHub First` and send Claude the output.
  **Do not force-push.**
