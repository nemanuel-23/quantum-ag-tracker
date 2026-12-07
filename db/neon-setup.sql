-- ═══════════════════════════════════════════════════════════════════════════
-- Quantum Ag Tracker v7 — Neon database setup
-- Run once on the project's main branch AFTER Neon Auth and the Data API are enabled
-- (the Data API installs pg_session_jwt, which provides auth.user_id()).
-- Safe to re-run: everything is IF NOT EXISTS / OR REPLACE.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── Who may edit ────────────────────────────────────────────────────────────
-- Signing in proves an email address; being on this list is what grants access.
create table if not exists public.app_editors (
  email        text primary key,
  display_name text,
  created_at   timestamptz not null default now()
);

-- ── All app data, one row per record ────────────────────────────────────────
-- kind = order | delivery | ticket | return | product | group | customer |
--        inventory | customerMeta | meta
create table if not exists public.records (
  kind       text        not null,
  id         text        not null,
  data       jsonb       not null default '{}'::jsonb,
  deleted    boolean     not null default false,      -- tombstone, so deletes sync
  updated_at timestamptz not null default clock_timestamp(),
  updated_by text,
  primary key (kind, id)
);
create index if not exists records_updated_at_idx on public.records (updated_at);

-- ── Every change, forever (undo / audit) ────────────────────────────────────
create table if not exists public.record_history (
  hist_id    bigint generated always as identity primary key,
  kind       text not null,
  id         text not null,
  op         text not null,                           -- insert | update | delete
  data       jsonb,                                   -- the NEW value (old value is the previous row)
  deleted    boolean,
  changed_at timestamptz not null default clock_timestamp(),
  changed_by text
);
create index if not exists record_history_key_idx on public.record_history (kind, id, changed_at desc);
create index if not exists record_history_time_idx on public.record_history (changed_at desc);

-- ── Delivery photos (kept out of `records` so syncing stays small) ──────────
create table if not exists public.attachments (
  id          text primary key,
  delivery_id text,
  type        text,
  mime        text,
  data        text not null,                          -- data: URL, ~60–150 KB per photo
  created_at  timestamptz not null default now(),
  created_by  text
);

-- ── Helpers ─────────────────────────────────────────────────────────────────
-- Email of the signed-in user, looked up from Neon Auth's own user table.
create or replace function public.current_email() returns text
language sql stable security definer set search_path = public, neon_auth as $$
  select lower(u.email) from neon_auth."user" u where u.id::text = auth.user_id()
$$;

create or replace function public.is_editor() returns boolean
language sql stable security definer set search_path = public, neon_auth as $$
  select exists (select 1 from public.app_editors e where lower(e.email) = public.current_email())
$$;

-- Called by the app right after sign-in.
create or replace function public.whoami() returns json
language sql stable security definer set search_path = public, neon_auth as $$
  select json_build_object(
    'email', public.current_email(),
    'is_editor', public.is_editor(),
    'display_name', (select display_name from public.app_editors where lower(email) = public.current_email()))
$$;

-- Stamp + log every write.
create or replace function public.records_stamp() returns trigger
language plpgsql security definer set search_path = public, neon_auth as $$
begin
  new.updated_at := clock_timestamp();
  new.updated_by := coalesce(public.current_email(), current_user);
  return new;
end $$;

create or replace function public.records_log() returns trigger
language plpgsql security definer set search_path = public, neon_auth as $$
begin
  insert into public.record_history (kind, id, op, data, deleted, changed_by)
  values (new.kind, new.id,
          case when tg_op = 'INSERT' then 'insert' when new.deleted and not coalesce(old.deleted,false) then 'delete' else 'update' end,
          new.data, new.deleted, new.updated_by);
  return null;
end $$;

drop trigger if exists records_stamp on public.records;
create trigger records_stamp before insert or update on public.records
  for each row execute function public.records_stamp();

drop trigger if exists records_log on public.records;
create trigger records_log after insert or update on public.records
  for each row execute function public.records_log();

create or replace function public.attachments_stamp() returns trigger
language plpgsql security definer set search_path = public, neon_auth as $$
begin new.created_by := coalesce(public.current_email(), current_user); return new; end $$;
drop trigger if exists attachments_stamp on public.attachments;
create trigger attachments_stamp before insert on public.attachments
  for each row execute function public.attachments_stamp();

-- ── Row-level security: editors only, everything else denied ────────────────
alter table public.records        enable row level security;
alter table public.record_history enable row level security;
alter table public.attachments    enable row level security;
alter table public.app_editors    enable row level security;

drop policy if exists records_editors on public.records;
create policy records_editors on public.records for all to authenticated
  using (public.is_editor()) with check (public.is_editor());

drop policy if exists history_editors_read on public.record_history;
create policy history_editors_read on public.record_history for select to authenticated
  using (public.is_editor());

drop policy if exists attachments_editors on public.attachments;
create policy attachments_editors on public.attachments for all to authenticated
  using (public.is_editor()) with check (public.is_editor());

drop policy if exists editors_read on public.app_editors;
create policy editors_read on public.app_editors for select to authenticated
  using (public.is_editor());

-- Least privilege for the Data API role: no hard deletes on data, history is read-only,
-- the editor list is read-only from the app (manage it in SQL).
revoke all on public.records, public.record_history, public.attachments, public.app_editors from authenticated;
grant select, insert, update on public.records     to authenticated;
grant select                 on public.record_history to authenticated;
grant select, insert, update on public.attachments to authenticated;
grant select                 on public.app_editors to authenticated;
grant execute on function public.whoami(), public.is_editor(), public.current_email() to authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anonymous') then
    revoke all on public.records, public.record_history, public.attachments, public.app_editors from anonymous;
  end if;
end $$;

-- ── Editors ──
-- Add each person who may sign in (kept out of the public repo):
--   insert into public.app_editors (email, display_name) values ('someone@example.com', 'Their Name');
