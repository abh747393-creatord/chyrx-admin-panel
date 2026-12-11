# Chyrx Admin Panel — VPS services

Server-side pieces that run **on the VPS (Rocky, 80.225.200.239)** and feed
the admin panel. They read the live Purpur 26.3 server at `/opt/minecraft`
and (once keys exist) push to Supabase.

## Files

| File | What it does |
| --- | --- |
| `sync-to-supabase.py` | Reads **real** player/server data (NBT playerdata, Essentials userdata, stats JSON, Quests, SimpleClans, LuckPerms export, live `list`/`tps` from the console, plugin list) and builds a snapshot. |
| `console-relay.py` | Executes console commands and admin actions on the live server. |
| `chyrx-sync.service` / `chyrx-sync.timer` | systemd alternative to cron for the sync (not enabled by default). |
| `chyrx-console-relay.service` | systemd service for the live relay (not enabled until Supabase keys exist). |

## Live Supabase push: OFF

The sync currently runs in **DRY-RUN mode**: it writes
`/opt/minecraft/admin-panel/snapshot.json` every 5 minutes and pushes
nothing anywhere. Live push needs Rocky to provide:

```
SUPABASE_URL=https://<project>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<service-role key>
```

Until then, do **not** set those variables in the cron/systemd environment.

## Install (on the VPS)

```bash
sudo mkdir -p /opt/minecraft/admin-panel
sudo cp sync-to-supabase.py console-relay.py /opt/minecraft/admin-panel/
sudo chmod +x /opt/minecraft/admin-panel/*.py
```

### Sync — cron (installed, dry-run)

Root crontab, every 5 minutes:

```
*/5 * * * * PYTHONPATH=/home/ubuntu/.local/lib/python3.10/site-packages /usr/bin/python3 /opt/minecraft/admin-panel/sync-to-supabase.py >> /opt/minecraft/admin-panel/sync.log 2>&1
```

Runs as root because player `.dat` files are `0600 minecraft:minecraft`.
`PYTHONPATH` is needed so root's python finds `nbtlib`/`yaml` from the
ubuntu user site-packages.

To enable the live push later, add the two env vars to the cron line:

```
*/5 * * * * SUPABASE_URL=https://<project>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<key> PYTHONPATH=/home/ubuntu/.local/lib/python3.10/site-packages /usr/bin/python3 /opt/minecraft/admin-panel/sync-to-supabase.py >> /opt/minecraft/admin-panel/sync.log 2>&1
```

### Sync — systemd (alternative, not enabled)

```bash
sudo cp chyrx-sync.service chyrx-sync.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now chyrx-sync.timer   # every 5 min
```

Do **not** enable both cron and the timer — pick one.

### Console relay — local test

```bash
python3 /opt/minecraft/admin-panel/console-relay.py --local "list"
python3 /opt/minecraft/admin-panel/console-relay.py --local "tps"
```

Local mode refuses state-changing commands unless `--force` is passed.
It sends the command to the `minecraft` screen session and prints the new
lines from `logs/latest.log`.

### Console relay — live (needs Supabase keys)

```bash
sudo cp chyrx-console-relay.service /etc/systemd/system/
sudo systemctl daemon-reload
# add SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY to the service Environment=
sudo systemctl enable --now chyrx-console-relay.service
```

It polls every 10s:

- `console_commands` (`status='queued'`) → runs the command, stores the
  log output, marks `done`/`failed`.
- `admin_actions` (`status='queued'`) → maps the action to a real command
  (`eco set/give`, `lp user … parent set`, `op`/`deop`, `kick`, `ban`,
  `pardon`, `essentials:mute`/`unmute`, `give`) and stores the result.

## Supabase tables expected

```sql
players(uuid text primary key, name text, online boolean, rank text,
  group_name text, balance numeric, playtime_ticks bigint, kills int,
  deaths int, quest_points int, clan text, op boolean, banned boolean,
  muted boolean, last_seen timestamptz, location jsonb, inventory jsonb,
  armor jsonb, ender_chest jsonb, updated_at timestamptz);

server_status(id int primary key, online boolean, tps jsonb,
  players_online int, max_players int, uptime text, version text,
  motd text, plugins jsonb, updated_at timestamptz);

console_commands(id bigint generated always as identity primary key,
  command text, issued_by text, issued_by_name text, status text,
  output text, created_at timestamptz default now(),
  completed_at timestamptz);

admin_actions(id bigint generated always as identity primary key,
  target_uuid text, target_name text, action text, details jsonb,
  issued_by text, status text, result text,
  created_at timestamptz default now());
```

## Safety

- Never reboots the VPS, never stops the Minecraft server, never deletes
  player/server data. The sync only **reads** files and sends read-only
  console commands (`list`, `tps`, `lp export`).
- The relay only runs commands that arrive via the Supabase queues (or an
  explicit local `--local` invocation). Local test mode blocks
  state-changing commands by default.
