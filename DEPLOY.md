# Deploying the Chyrx Admin Panel to Vercel

Rocky deploys this himself. Two paths: **GitHub + Vercel dashboard** (recommended)
or the **Vercel CLI**. Both end at the same place.

## 0. Prerequisites

- A GitHub account and the Vercel account (sign in with GitHub).
- A Supabase project (for live mode). Demo mode works with no accounts at all —
  you can deploy first and add Supabase later.

## 1. Push the code to GitHub

```bash
cd ~/workspace/chyrx-admin-panel
git init
git add .
git commit -m "Chyrx admin panel v1"
git branch -M main
git remote add origin https://github.com/<your-username>/chyrx-admin-panel.git
git push -u origin main
```

> `.env*.local` is git-ignored — no keys ever leave your machine this way.
> Double-check with `git status` before pushing.

## 2. Create the Vercel project (dashboard path)

1. Go to https://vercel.com/new and **Import** the `chyrx-admin-panel` repo.
2. Framework preset: **Next.js** (auto-detected).
3. Build command: `npm run build` (default). Output directory: default (`.next`).
   Install command: `npm install`.
4. **Environment variables** — add these in Project Settings → Environment Variables
   (leave them out entirely for a demo-mode deploy):
   - `NEXT_PUBLIC_SUPABASE_URL` = `https://<your-project-ref>.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = the anon/public key from Supabase Settings → API
   - `SUPABASE_SERVICE_ROLE_KEY` = the service_role key (server-only, never public)
5. Click **Deploy**. First build takes ~1–2 minutes.

### CLI path (alternative)

```bash
npm i -g vercel
vercel login
vercel            # link the project, accept defaults (Next.js, npm run build)
vercel --prod     # production deploy
# Add env vars:
vercel env add NEXT_PUBLIC_SUPABASE_URL production
vercel env add NEXT_PUBLIC_SUPABASE_ANON_KEY production
vercel env add SUPABASE_SERVICE_ROLE_KEY production
vercel --prod     # redeploy with env vars
```

## 3. Set up Supabase (live mode only)

1. Create a project at https://supabase.com/dashboard (free tier is fine).
2. **Run the schema:** Dashboard → SQL Editor → New query → paste the whole
   `supabase/schema.sql` from this repo → Run. This creates `profiles`,
   `players`, `server_status`, `console_commands`, `admin_actions`, `audit_log`
   plus the RLS policies.
3. **Create the Owner account** — login uses **Minecraft username + password**
   (no email). Behind the scenes the panel maps a username to a synthetic
   Supabase Auth email, e.g. `RockyXreal` → `rockyxreal@chyrx.local`; the
   password is the Supabase Auth password. That address can never receive
   mail, so first **turn OFF email confirmation**: Auth → Providers → Email →
   disable "Confirm email".
   Create the Owner in the Supabase dashboard: Authentication → Users → **Add
   user** → email `rockyxreal@chyrx.local` + password (email_confirm on), then
   in the SQL editor run:
   ```sql
   insert into public.profiles (id, minecraft_uuid, minecraft_name, role)
   values ('<user-uuid>', '<rockyxreal-minecraft-uuid>', 'RockyXreal', 'owner');
   ```
   (RockyXreal's in-game UUID is `bf9ea884-30cf-3777-8794-2573a5aea18a`.)
   Or promote an existing row:
   ```sql
   update public.profiles
   set role = 'owner', minecraft_uuid = '<rockyxreal-minecraft-uuid>'
   where minecraft_name = 'RockyXreal';
   ```
   **AUTH MODEL (2026-12-11) — admin-only login, NO public signup.** The
   login page has no "Create account" option and nobody can sign up
   themselves. Only the Owner creates admin accounts, from the panel itself:
   sidebar → **Admins** → **Add Admin** → Minecraft username + password.
   That calls `POST /api/admin/create-admin`, a server route that verifies
   the caller is the Owner and uses the **service-role key** to create the
   Auth user + a `profiles` row with `role = 'admin'`. The Owner shares the
   password with the new admin securely, outside the panel. A normal player
   cannot log in at all — they only see the public landing page.
   **Granting/revoking admin access (Owner only):** Admins page → **Remove
   Admin** sets the account's role to `'player'`, which blocks their login
   immediately (the login flow signs out any non-admin role, even a live
   session). **Make Admin** restores it. The Owner's own role can never be
   changed through the panel. Admins cannot promote anyone: the
   `profiles_role_guard` trigger + RLS enforce owner-only role changes.
   The `SUPABASE_SERVICE_ROLE_KEY` Vercel env var (step 2) is REQUIRED for
   the Add Admin route — without it the route returns a clear 500 error in
   the panel. The RLS self-insert policy (`role = 'player'` only) stays as
   a safety net; with signup removed, nobody can self-create an account
   through the panel at all.
4. **Live data:** the VPS sync/relay (in the `vps/` directory, built by a parallel
   task) must be running on the VPS with the **service role key** so it can upsert
   `players`/`server_status` and consume the `console_commands` / `admin_actions`
   queues. Without it, the panel shows the last synced data (or demo data if
   Supabase is empty) and actions stay `queued`.
5. Redeploy (or just reload) — the panel now reads live data from Supabase.

## 4. Verify the deploy

- Open the Vercel URL → you should land on `/login`.
- **Demo mode:** two demo login buttons, DEMO MODE banner on every page.
- **Live mode:** Minecraft username/password sign-in, plus a **Create account**
  link (username + password, 3–16 chars, letters/numbers/underscore). Admin
  sees Players + Console in the sidebar.
- Check as admin: `/players` lists players, `/console` sends `list` (queued → done
  once the relay runs).
- Check as player: no Players/Console links; `/players` and `/console` redirect
  to the dashboard; own profile at `/players/<own-uuid>` works once their
  `minecraft_uuid` is linked (see step 3).

## 5. Updating later

```bash
git add . && git commit -m "…" && git push   # Vercel auto-deploys on push to main
```

## Troubleshooting

- **Build fails on Vercel but works locally:** check the build log — usually a
  missing env var. Demo mode needs none, so a bare deploy should always pass.
- **Login says "Supabase is not configured":** the two `NEXT_PUBLIC_*` vars are
  missing in Vercel → add them and redeploy.
- **Login says "Access denied — only admins can log in":** the account's
  `profiles.role` is not `admin`/`owner` (or the row is missing) — only the
  Owner can grant access (Admins page → Add Admin / Make Admin).
- **Add Admin fails with "SUPABASE_SERVICE_ROLE_KEY is not configured":**
  the service-role key env var is missing in Vercel → add it in Project
  Settings → Environment Variables and redeploy.
- **New admin's Auth user was created but they can't sign in / email
  confirmation required:** email confirmation is ON in Supabase → turn it
  OFF (Auth → Providers → Email). The synthetic login addresses
  (`<username>@chyrx.local`) can never receive mail.
- **Login says "Wrong Minecraft username or password":** the username is mapped
  to `<username>@chyrx.local` (lowercased) for Supabase Auth — check the
  spelling and that the account was created with the same username.
- **Admin sees no players / empty dashboard:** the relay isn't syncing yet, or
  the `players` table is empty. Check Supabase Table Editor → `players`.
- **Actions stuck at `queued`:** the VPS relay isn't running or can't reach
  Supabase — check the relay logs on the VPS.
