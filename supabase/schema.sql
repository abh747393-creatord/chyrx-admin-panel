-- Chyrx Admin Panel — Supabase schema
-- Run this in the Supabase SQL editor (Dashboard → SQL Editor → New query).
-- It creates the tables the panel reads/writes plus Row Level Security.
--
-- SECURITY MODEL
-- * `profiles.role = 'admin'` marks admins. Only admins can read the full
--   players table, insert admin_actions / console_commands, and read the
--   audit log.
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
  role text not null default 'player' check (role in ('admin', 'player')),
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
alter table public.console_commands enable row level security;
alter table public.admin_actions enable row level security;
alter table public.audit_log enable row level security;

-- Helper: is the calling user an admin?
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

-- profiles: users read/update their own row; admins read all.
drop policy if exists "profiles self read" on public.profiles;
create policy "profiles self read" on public.profiles
  for select using (id = auth.uid() or public.is_admin());
drop policy if exists "profiles self update" on public.profiles;
create policy "profiles self update" on public.profiles
  for update using (id = auth.uid());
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
grant select, insert on public.profiles to authenticated;
grant select on public.players to authenticated;
grant select on public.server_status to authenticated;
grant select, insert on public.console_commands to authenticated;
grant select, insert on public.admin_actions to authenticated;
grant select, insert on public.audit_log to authenticated;

-- Seed the single server_status row so the dashboard never reads null.
insert into public.server_status (id, online, version, motd)
values (1, false, 'Purpur 26.3', 'Welcome to Chyrx — Java + Bedrock crossplay SMP')
on conflict (id) do nothing;
