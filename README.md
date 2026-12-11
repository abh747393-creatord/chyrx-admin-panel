# Chyrx Admin Panel

Admin panel for the **Chyrx** Minecraft server (Purpur 26.3, Java + Bedrock crossplay on VPS Rocky).
Built with Next.js 14 (App Router, TypeScript), styled in the Chyrx brand — aqua `#55FFFF` on dark.

## What it does

| Page | Who | What |
| --- | --- | --- |
| `/` Dashboard | everyone | Server status (TPS, players, uptime), totals, recent activity |
| `/players` | admin only | Searchable/sortable table of all players |
| `/players/[uuid]` | admin, or own profile | Full player detail: stats, inventory (36 + armor + offhand), ender chest, admin edit controls |
| `/console` | admin only | Send server commands (queued in Supabase, executed by the VPS relay) |
| `/server` | everyone | Server details: MOTD, version, IPs, TPS, seed, plugins |
| `/economy` | everyone | Total balance, richest top 10, shop info |
| `/social` | everyone | Discord, YouTube, Instagram, Kick cards |
| `/login` | — | Supabase Auth, or clearly-labelled demo login |

## Demo mode vs live mode

- **No Supabase env vars → DEMO MODE.** Sample data from `public/demo-data.json`
  (inline fallback in `lib/sample-data.ts`) and a demo login with two buttons:
  *Login as Admin (Demo — Rocky)* / *Login as Player (Demo)*. A banner says
  DEMO MODE on every page. Edits apply to local demo state and show a toast
  **“Queued — will apply when the VPS relay is connected”** — they never pretend to be live.
- **Supabase configured → LIVE MODE.** Players + server status are read from
  Supabase; edits insert rows into `admin_actions` and console commands into
  `console_commands` (both `status: 'queued'`) for the VPS relay to apply.
  Live data requires the relay in `vps/` (built by a parallel task) to be running.

## Roles

- **Admin** — sees everything, including the players list, console, and all edit controls.
- **Player** — sees the dashboard, their **own** player detail only, server details,
  economy, and social. The players list and console redirect them away.
- Enforcement is in the UI routing **and** in Supabase RLS (`supabase/schema.sql`).
  RLS is the real enforcement; the UI is a convenience layer.

## Quick start

```bash
cp .env.example .env.local   # fill in Supabase values, or leave empty for demo mode
npm install
npm run dev                  # http://localhost:3000
npm run build                # production build check
```

Demo login (no keys needed): open `/login` → **Login as Admin (Demo — Rocky)**.

## Env vars

| Var | Where | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | browser + server | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | browser | Supabase anon key (safe to expose) |
| `SUPABASE_SERVICE_ROLE_KEY` | server only | Service role key for server-side reads. **Never** expose to the browser. |

See `.env.example` and `DEPLOY.md` for the full Vercel + Supabase setup.

## Project layout

```
app/                  Next.js App Router pages (dashboard, login, players, console, server, economy, social)
components/ui.tsx     Avatar, badges, sidebar shell, route guards, toasts
lib/
  types.ts            Shared types + rank groups + helpers
  sample-data.ts      Inline fallback sample data
  supabase.ts         Browser Supabase client (null in demo mode)
  supabase-server.ts  Server-side client (service role, server only)
  auth.tsx            Auth provider: Supabase Auth live, demo login in demo mode
  store.tsx           Data loading (Supabase → demo-data.json → inline), admin actions, console
  toast.ts            Toast events
public/
  logo.jpg            Chyrx logo (256px)
  demo-data.json      Runtime demo snapshot (same shape as the live schema)
supabase/schema.sql   Tables + RLS policies
```

## Security notes

- No real keys anywhere in this repo. `.env*.local` is git-ignored.
- The panel never talks to the Minecraft server directly. All writes go through
  Supabase queues; the VPS relay applies them. Dangerous console commands
  (`stop`, `restart`, `op`, `ban`, …) are blocked client-side in the panel.

## Deployment

Deployed on Vercel: `chyrx-admin-panel` (auto-deploys from `main`).
