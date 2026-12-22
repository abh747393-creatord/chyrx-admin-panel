-- Chyrx Admin Panel — Supabase schema
-- Run this in the Supabase SQL editor (Dashboard → SQL Editor → New query).
-- It creates the tables the panel reads/writes plus Row Level Security.
--
-- SECURITY MODEL
-- * `profiles.role = 'owner'` is RockyXreal, the Owner. Only the Owner can
--   grant/revoke admin panel access (see the role-guard trigger below);
--   `profiles.role = 'admin'` marks admins. Only admins (and the Owner)
--   can read the full players table, insert admin_actions /
--   console_commands, and read the audit log.
-- * A normal user can read ONLY their own `players` row, matched through
--   `profiles.minecraft_uuid`. The panel ALSO enforces this in the UI
--   (routing + hidden nav), but RLS is the real enforcement — the UI alone
--   is not security.
-- * The VPS sync/relay (see vps/ in the sibling repo task) uses the
--   SERVICE ROLE key, which bypasses RLS, to upsert players/server_status
--   and to consume queued console_commands / admin_actions.
-- * The browser app only ever uses the ANON key. Never put the service
--   role key in a NEXT_PUBLIC_* variable.

-- ---------------------------------------------------------------- profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  minecraft_uuid text,
  minecraft_name text,
  role text not null default 'player' check (role in ('owner', 'admin', 'player')),
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------------ players
-- One row per Minecraft player, upserted by the VPS sync relay.
create table if not exists public.players (
  uuid text primary key,
  name text not null,
  online boolean not null default false,
  rank text not null default 'Default',
  group_name text not null default 'default',
  balance numeric not null default 0,
  playtime_ticks bigint not null default 0,
  playtime_formatted text not null default '',
  kills int not null default 0,
  deaths int not null default 0,
  quest_points int not null default 0,
  quests_completed text[] not null default '{}',
  clan text,
  op boolean not null default false,
  banned boolean not null default false,
  muted boolean not null default false,
  last_seen timestamptz,
  location jsonb not null default '{"world":"world","x":0,"y":0,"z":0}'::jsonb,
  inventory jsonb not null default '[]'::jsonb,
  armor jsonb not null default '[]'::jsonb,
  ender_chest jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists players_name_idx on public.players (name);
create index if not exists players_online_idx on public.players (online);

-- ------------------------------------------------------------ server_status
-- Single row (id = 1), upserted by the VPS sync relay.
create table if not exists public.server_status (
  id int primary key,
  online boolean not null default false,
  tps jsonb not null default '[20, 20, 20]'::jsonb,
  players_online int not null default 0,
  max_players int not null default 100,
  uptime text not null default '',
  version text not null default 'Purpur 26.3',
  motd text not null default '',
  plugins jsonb not null default '[]'::jsonb,
  -- World seed (from level.dat, read by the VPS sync). Added 2026-12-11
  -- so the Server Details page can show it; the panel falls back to the
  -- verified constant in lib/store.tsx until a sync has populated it.
  seed text not null default '',
  updated_at timestamptz not null default now()
);
-- The seed column was added after the first deploy — add it to existing
-- databases too (safe to re-run).
alter table public.server_status add column if not exists seed text not null default '';

-- -------------------------------------------------------------- server_logs
-- Single row (id = 1), upserted by the VPS sync relay every minute:
-- the last 300 lines of /opt/minecraft/logs/latest.log. Added 2026-12-11
-- for the /logs page (Admin/Owner only). The panel never writes here —
-- only the sync (service role) does. If the sync runs before this SQL
-- is applied on the live DB, its server_logs upsert 400s and it logs a
-- warning and carries on (same pattern as the seed-column fallback).
create table if not exists public.server_logs (
  id int primary key,
  lines text not null default '',
  line_count int not null default 0,
  updated_at timestamptz not null default now()
);

-- --------------------------------------------------------- console_commands
-- Panel inserts rows (status 'queued'); the VPS relay executes them on the
-- server console and writes back status 'done'/'failed' + output.
create table if not exists public.console_commands (
  id uuid primary key default gen_random_uuid(),
  command text not null,
  issued_by uuid references auth.users (id),
  issued_by_name text,
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  output text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists console_commands_status_idx on public.console_commands (status, created_at);

-- ------------------------------------------------------------ admin_actions
-- Panel inserts rows (status 'queued'); the VPS relay applies them in-game
-- (balance/rank/kick/ban/…) and writes back status 'done'/'failed' + result.
create table if not exists public.admin_actions (
  id uuid primary key default gen_random_uuid(),
  target_uuid text not null,
  target_name text,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  issued_by uuid references auth.users (id),
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  result text,
  created_at timestamptz not null default now()
);
create index if not exists admin_actions_target_idx on public.admin_actions (target_uuid, created_at);

-- ----------------------------------------------------------------- audit_log
-- Also carries Staff Logs: the ChyrxStaffLog plugin records in-game
-- staff actions (creative takes, eco/pay/give, punishments, …) to a
-- JSONL file on the VPS; the sync inserts them here with
-- action='staff_log' and details={actor, rank, action, target,
-- message, detail, world, x, y, z}. The /staff-logs page reads them
-- (admin-only via the audit policies below) merged with admin_actions
-- and console_commands. No extra table needed.
create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor uuid references auth.users (id),
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- =====================================================================
-- ROW LEVEL SECURITY
-- =====================================================================
alter table public.profiles enable row level security;
alter table public.players enable row level security;
alter table public.server_status enable row level security;
alter table public.server_logs enable row level security;
alter table public.console_commands enable row level security;
alter table public.admin_actions enable row level security;
alter table public.audit_log enable row level security;

-- Helper: is the calling user an admin (or the Owner, who can do
-- everything an admin can, plus grant/revoke admin access)?
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('owner', 'admin')
  );
$$;

-- Helper: is the calling user the Owner?
create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'owner'
  );
$$;

-- Role guard: a `profiles.role` change is only legal when the caller is
-- the Owner, and the Owner's own role can never be changed. This is a
-- TRIGGER (not just a policy) because an RLS policy cannot compare the
-- old and new role — a subquery in a policy sees the row being written,
-- so it cannot tell a role change from any other update. The policy
-- below gates WHO may update which rows; this trigger gates the `role`
-- field itself. Service-role / direct SQL (no JWT user, auth.uid() is
-- null) is exempt — that is how the one-off Owner promotion is applied.
create or replace function public.profiles_role_guard()
returns trigger
language plpgsql
as $$
begin
  if old.role is distinct from new.role then
    if auth.uid() is not null and not public.is_owner() then
      raise exception 'only the owner can change panel roles';
    end if;
    if old.role = 'owner' then
      raise exception 'the owner role cannot be changed';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_role_guard on public.profiles;
create trigger profiles_role_guard
  before update on public.profiles
  for each row execute function public.profiles_role_guard();

-- profiles: users read/update their own row; admins read all.
drop policy if exists "profiles self read" on public.profiles;
create policy "profiles self read" on public.profiles
  for select using (id = auth.uid() or public.is_admin());
-- profiles update: a user may update their own row, and the Owner may
-- update any row (to grant/revoke admin). The trigger above additionally
-- forbids non-owners from changing `role` at all, and forbids changing
-- the Owner's role. One policy (not two) on purpose: multiple UPDATE
-- policies AND their WITH CHECKs together, so a separate "owner may
-- change roles" policy would still be blocked by the self-update
-- policy's check.
drop policy if exists "profiles self update" on public.profiles;
drop policy if exists "profiles update" on public.profiles;
create policy "profiles update" on public.profiles
  for update using (id = auth.uid() or public.is_owner())
  with check (id = auth.uid() or public.is_owner());
-- profiles: a newly signed-up user may create ONLY their own row, and only
-- as a normal player. The role check is the security: nobody can grant
-- themselves admin through signup — admins are set by SQL (see DEPLOY.md).
-- The panel also auto-creates this row on first login when it is missing.
drop policy if exists "profiles self insert" on public.profiles;
create policy "profiles self insert" on public.profiles
  for insert with check (id = auth.uid() and role = 'player');

-- players: admins see all rows; a normal user sees only their own row
-- (matched via profiles.minecraft_uuid, or by minecraft_name as a
-- fallback — users often type their name in a different case at signup
-- than their in-game name, and a null uuid would otherwise hide their
-- own row entirely).
drop policy if exists "players admin all" on public.players;
create policy "players admin all" on public.players
  for select using (public.is_admin());
drop policy if exists "players own row" on public.players;
create policy "players own row" on public.players
  for select using (
    uuid = (select minecraft_uuid from public.profiles where id = auth.uid())
    or lower(name) = (select lower(minecraft_name) from public.profiles where id = auth.uid())
  );

-- server_status: readable by any signed-in user (public server info).
drop policy if exists "server_status read" on public.server_status;
create policy "server_status read" on public.server_status
  for select using (auth.uid() is not null);

-- server_logs: Admins (and the Owner) only — the log can contain
-- player IPs, command details and plugin internals. The VPS sync
-- writes with the service role key (bypasses RLS); the panel client
-- never inserts/updates this table.
drop policy if exists "server_logs admin read" on public.server_logs;
create policy "server_logs admin read" on public.server_logs
  for select using (public.is_admin());

-- console_commands: admins insert + read; relay (service role) bypasses RLS.
drop policy if exists "console admin insert" on public.console_commands;
create policy "console admin insert" on public.console_commands
  for insert with check (public.is_admin());
drop policy if exists "console admin read" on public.console_commands;
create policy "console admin read" on public.console_commands
  for select using (public.is_admin());

-- admin_actions: admins insert + read.
drop policy if exists "admin_actions admin insert" on public.admin_actions;
create policy "admin_actions admin insert" on public.admin_actions
  for insert with check (public.is_admin());
drop policy if exists "admin_actions admin read" on public.admin_actions;
create policy "admin_actions admin read" on public.admin_actions
  for select using (public.is_admin());

-- audit_log: admins read; anyone signed in may insert (panel logs actions).
drop policy if exists "audit admin read" on public.audit_log;
create policy "audit admin read" on public.audit_log
  for select using (public.is_admin());
drop policy if exists "audit insert" on public.audit_log;
create policy "audit insert" on public.audit_log
  for insert with check (auth.uid() is not null);

-- Table-level grants for the `authenticated` role (signed-in panel users).
-- RLS policies above still enforce WHO can see/change WHICH rows; but
-- without these grants PostgREST returns 403 "permission denied for table
-- ..." for every app query — even for admins — and the panel shows an
-- error toast with an empty list. The `anon` role intentionally gets no
-- grants: the panel must not query Supabase before sign-in.
-- (service_role already has ALL via the separate GRANT run in the dashboard.)
grant select, insert, update on public.profiles to authenticated;
grant select on public.players to authenticated;
grant select on public.server_status to authenticated;
grant select on public.server_logs to authenticated;
grant select, insert on public.console_commands to authenticated;
grant select, insert on public.admin_actions to authenticated;
grant select, insert on public.audit_log to authenticated;

-- Seed the single server_status row so the dashboard never reads null.
insert into public.server_status (id, online, version, motd)
values (1, false, 'Purpur 26.3', 'Welcome to Chyrx — Java + Bedrock crossplay SMP')
on conflict (id) do nothing;

-- Seed the single server_logs row so the /logs page never reads null
-- (it shows an honest "no log data yet" state until the sync writes).
insert into public.server_logs (id, lines, line_count)
values (1, '', 0)
on conflict (id) do nothing;

-- Supabase Realtime: the panel subscribes to postgres_changes on every
-- table it reads, so the UI updates the moment the VPS sync / relay /
-- panel writes new data (no manual refresh). These lines MUST be run on
-- the LIVE Supabase DB (SQL Editor) — until then the channel receives no
-- events and the panel falls back to the initial fetch + Refresh button.
-- Safe to re-run: `alter publication ... add table` is idempotent for
-- tables already in the publication.
alter publication supabase_realtime add table public.players;
alter publication supabase_realtime add table public.server_status;
alter publication supabase_realtime add table public.server_logs;
alter publication supabase_realtime add table public.console_commands;
alter publication supabase_realtime add table public.admin_actions;
alter publication supabase_realtime add table public.audit_log;

-- Shop Prices page (2026-12-22): live catalog + transaction stats synced
-- from the VPS (EconomyShopGUI shops/*.yml + transactions.db), and a
-- queue of admin stock/sell toggles the VPS relay applies to the real
-- in-game shop (buy:-1 = out of stock, sell:-1 = selling disabled).
create table if not exists public.shop_items (
  id text primary key,              -- '<file>|<item key>'
  file text not null,
  item_key text not null,
  material text,
  buy_price double precision,       -- -1 = out of stock
  sell_price double precision,      -- -1 = sell disabled
  bought_count bigint not null default 0,
  sold_count bigint not null default 0,
  updated_at timestamptz not null default now()
);
create table if not exists public.shop_meta (
  id int primary key,
  tx_count bigint not null default 0,
  tx_from timestamptz,
  tx_to timestamptz,
  synced_at timestamptz
);
create table if not exists public.shop_actions (
  id bigint generated always as identity primary key,
  item_id text not null,
  action text not null check (action in ('out_of_stock','in_stock','sell_off','sell_on')),
  status text not null default 'queued' check (status in ('queued','done','failed')),
  result text,
  created_by text,
  created_at timestamptz not null default now()
);
alter table public.shop_items enable row level security;
alter table public.shop_meta enable row level security;
alter table public.shop_actions enable row level security;
create policy "shop read" on public.shop_items for select to authenticated using (true);
create policy "shop meta read" on public.shop_meta for select to authenticated using (true);
create policy "shop actions read" on public.shop_actions for select to authenticated using (true);
create policy "shop actions insert" on public.shop_actions for insert to authenticated with check (true);
grant select on public.shop_items to authenticated;
grant select on public.shop_meta to authenticated;
grant select, insert on public.shop_actions to authenticated;
insert into public.shop_meta (id) values (1) on conflict (id) do nothing;
