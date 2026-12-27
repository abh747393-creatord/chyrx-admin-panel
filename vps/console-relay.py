#!/usr/bin/env python3
"""
Chyrx Minecraft console relay.

Two modes:

  1. LOCAL TEST MODE (no Supabase env vars):
         python3 console-relay.py --local "list"
     Sends the command to the live server console (screen session
     `minecraft`, user `minecraft`), waits ~3s, prints the new output
     lines from logs/latest.log. Read-only commands only in testing
     (list / tps / plugins) - never eco/op/ban from a test run.

  2. LIVE MODE (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY set):
     Polls Supabase every 2s for:
       - console_commands rows with status='queued'
           (id, command, issued_by, issued_by_name, status, output,
            created_at, completed_at)
         -> runs the command, captures log output, marks done/failed.
       - admin_actions rows with status='queued'
           (id, target_uuid, target_name, action, details, issued_by,
            status, result, created_at)
         -> maps the action to a real in-game command, runs it, stores
           the result.
     Plus a once-a-minute sweep that marks rows stuck 'queued' (or a
     console command stuck 'running' after a relay crash) for > 10
     minutes as 'failed', so no command sits "queued" forever.
     Runs as a long-lived process (systemd service) or one-shot poll
     with --once.

Action -> command mapping (the panel in lib/store.tsx `toRelayAction`
sends exactly these names — keep the two in sync):
  balance_set  -> eco set <name> <amount>        (details.amount)
  balance_give -> eco give <name> <amount>       (details.amount)
  balance_take -> eco take <name> <amount>       (details.amount)
  rank_set     -> lp user <name> parent set <group> (details.group)
  op           -> op <name>
  deop         -> deop <name>
  kick         -> kick <name> [reason]
  ban          -> ban <name> [reason]
  unban        -> pardon <name>
  mute         -> essentials:mute <name>
  unmute       -> essentials:unmute <name>
  give_item    -> give <name> <item> <count>     (details.item/count)
  remove_item  -> clear <name> <item> <count>    (details.item/count)
                  (main inventory only; player must be online)
  clear_inventory -> clear <name>                (main inventory only)
  heal         -> heal <name>                    (Essentials; online only)
  feed         -> feed <name>                    (Essentials; online only)
  set_quest_points -> questadmin points <name> <amount>
                  (Quests plugin: /questadmin points <player> <amount>)

Actions the panel offers but which have NO in-game command (the relay
marks them failed with a clear message instead of running anything):
  set_playtime, set_kills, set_clan
(playtime/kills live in player statistics JSON — no safe console command
sets them; clan membership lives in SimpleClans' live SQLite DB — no
admin command force-sets a player's clan. The panel disables these
controls instead of queueing them.)

Run as root or with passwordless sudo - the screen session belongs to
the `minecraft` user and latest.log is minecraft-owned.
"""
import sys
sys.path.insert(0, "/home/ubuntu/.local/lib/python3.10/site-packages")

import argparse
import json
import os
import re
import subprocess
import time
import urllib.parse
import urllib.request
import urllib.error
from datetime import datetime, timedelta, timezone
from pathlib import Path

MC = Path("/opt/minecraft")
LOG_PATH = MC / "logs" / "latest.log"

SUPABASE_URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
SUPABASE_KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")

# Commands that are always safe to run from the relay. Anything else is
# still executed in live mode (admins are trusted), but the local test
# path refuses state-changing commands unless --force is passed.
READ_ONLY = {"list", "tps", "plugins", "version", "help", "seed", "gc"}


def log(msg):
    print(f"[{datetime.now(timezone.utc).isoformat()}] {msg}", flush=True)


# ---------------------------------------------------------------- console

def send_to_console(command):
    """Stuff one command into the minecraft screen session."""
    subprocess.run(
        ["sudo", "-u", "minecraft", "screen", "-S", "minecraft",
         "-X", "stuff", command + "\r"],
        capture_output=True, check=True)


def read_log_tail_since(size):
    try:
        data = LOG_PATH.read_bytes()[size:]
    except PermissionError:
        data = subprocess.run(
            ["sudo", "tail", "-c", f"+{size + 1}", str(LOG_PATH)],
            capture_output=True).stdout
    return data.decode(errors="replace").splitlines()


def strip_log_prefix(line):
    m = re.match(r"^\[[^\]]+\] \[[^\]]+\]: (.*)$", line)
    return m.group(1) if m else line


def run_console_command(command, wait=3.0):
    """Send a command, wait for its log output, return the new log lines
    it produced. Returns as soon as output exists after a 1s minimum
    collection window (fast commands like /list land in ~1s instead of
    the old fixed 3s wait); slow commands still get the full `wait`."""
    try:
        before = LOG_PATH.stat().st_size
    except OSError:
        before = 0
    send_to_console(command)
    started = time.time()
    deadline = started + wait
    lines = []
    while True:
        time.sleep(0.25)
        lines = read_log_tail_since(before)
        if lines and time.time() - started >= 1.0:
            break
        if time.time() >= deadline:
            break
    # Drop the "CONSOLE issued server command" echo line itself; keep the
    # actual output. Keep everything else (some commands print many lines).
    out = []
    for line in lines:
        msg = strip_log_prefix(line)
        if "issued server command" in msg:
            continue
        out.append(msg)
    return "\n".join(out).strip()


# ---------------------------------------------------------------- Supabase

def sb_request(method, path, body=None, params=None):
    url = f"{SUPABASE_URL}/rest/v1/{path}"
    if params:
        # URL-encode values: a raw ISO timestamp's "+00:00" would be
        # decoded as a space and PostgREST rejects it (400), and the
        # in.(...) filter's parens/commas need encoding too.
        url += "?" + urllib.parse.urlencode(params)
    headers = {
        "apikey": SUPABASE_KEY,
        "Authorization": f"Bearer {SUPABASE_KEY}",
        "Content-Type": "application/json",
        "Prefer": "return=representation,resolution=merge-duplicates",
    }
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=30) as resp:
        text = resp.read().decode()
        return resp.status, json.loads(text) if text else None


def poll_table(table, status_col="status"):
    _s, rows = sb_request(
        "GET", table,
        params={f"{status_col}": "eq.queued",
                "order": "created_at.asc", "limit": "10"})
    return rows or []


def update_row(table, row_id, fields):
    sb_request("PATCH", table,
               body=fields, params={"id": f"eq.{row_id}"})


# Stale-row guard (2026-12-11 audit): a console command / admin action
# that sits 'queued' for more than STALE_MINUTES never completes on its
# own — and a console command stuck at 'running' (relay crashed between
# the 'running' update and the result) is invisible to the normal poll,
# which only fetches 'queued' rows. Mark such rows 'failed' with a clear
# timeout message so the panel never shows a command "queued" for hours.
# 10 minutes is far above any real relay latency (a `list` round-trip is
# ~4s; run_console_command itself waits at most 3s), so no live command
# is ever expired by mistake.
STALE_MINUTES = 10


def expire_stale_rows():
    """Mark console_commands / admin_actions rows stuck 'queued' (or a
    console command stuck 'running') for > STALE_MINUTES as failed."""
    cutoff = (datetime.now(timezone.utc) - timedelta(minutes=STALE_MINUTES)).isoformat().replace("+00:00", "Z")
    # Per-table columns: console_commands has `command`/`output` but no
    # `action`; admin_actions has `action`/`result` but no `command`.
    # Selecting a column the table lacks makes PostgREST return 400
    # (that is why the first version of this sweep failed every minute).
    specs = (
        ("console_commands", ("queued", "running"), "id,command", "output"),
        ("admin_actions", ("queued",), "id,action", "result"),
    )
    for table, statuses, select, result_field in specs:
        try:
            _s, rows = sb_request("GET", table, params={
                "select": select,
                "status": f"in.({','.join(statuses)})",
                "created_at": f"lt.{cutoff}",
                "limit": "50",
            })
            for row in rows or []:
                rid = row["id"]
                label = row.get("command") or row.get("action") or table
                fields = {
                    "status": "failed",
                    result_field: f"Expired — no result after {STALE_MINUTES} minutes "
                        f"(relay never picked it up or crashed mid-run). "
                        f"Re-issue the command if still needed.",
                }
                if table == "console_commands":
                    fields["completed_at"] = datetime.now(timezone.utc).isoformat()
                update_row(table, rid, fields)
                log(f"expired stale {table} #{rid}: {label!r}")
        except Exception as exc:  # noqa: BLE001
            log(f"stale-row sweep failed for {table}: {exc}")


# ---------------------------------------------------------------- actions

# Actions the panel offers but which have no in-game command to run.
# They are failed with a clear message rather than "unknown action".
# (set_quest_points IS supported now — Quests' /questadmin points.)
UNSUPPORTED_ACTIONS = {"set_playtime", "set_kills", "set_clan"}

# Actions that only make sense for an online player. The relay checks the
# target's synced online flag first and fails fast with a clear message
# instead of sending a command that silently does nothing.
ONLINE_REQUIRED_ACTIONS = {"remove_item", "clear_inventory", "heal", "feed",
                           "freeze", "unfreeze", "gamemode", "teleport",
                           "potion_effect", "clear_effects", "jail", "unjail"}


def target_online(target_uuid):
    """Online flag of a player from the Supabase players table.

    Returns True/False, or None when the row is missing or the lookup
    itself fails (caller treats None as "unknown" and proceeds — the
    command output then reveals the truth).
    """
    if not target_uuid:
        return None
    try:
        _s, rows = sb_request("GET", "players",
                              params={"uuid": f"eq.{target_uuid}",
                                      "select": "online"})
        if rows:
            return bool(rows[0].get("online"))
    except Exception as exc:  # noqa: BLE001
        log(f"online check failed for {target_uuid}: {exc}")
    return None


# Server power actions — NOT console commands. The panel's console
# blocklist forbids typed `stop`/`restart`, and these buttons use their
# own deliberate path: the relay runs systemctl directly (it runs as
# root — the systemd unit has no User=, so no sudo is needed). They are
# handled in process_admin_actions BEFORE action_to_command, and never
# reach the game console.
SERVER_ACTIONS = {"server_stop": "stop", "server_restart": "restart", "server_start": "start"}


def run_systemctl(subcommand):
    """systemctl <subcommand> minecraft, with a timeout. Returns the
    command output (or a short confirmation when it prints nothing)."""
    r = subprocess.run(["systemctl", subcommand, "minecraft"],
                       capture_output=True, text=True, timeout=120)
    if r.returncode != 0:
        raise RuntimeError(
            f"systemctl {subcommand} minecraft failed: "
            f"{(r.stderr or r.stdout).strip()}")
    return (r.stdout or "").strip() or f"minecraft {subcommand}ed"


def clean_text(text):
    """Free text (kick/ban reason, /tell message) that goes into a console
    command: strip newlines/CRs — a newline stuffed into the screen
    session acts as Enter and could inject a second console command —
    and collapse whitespace. Returns "" for empty input."""
    return " ".join(str(text or "").replace("\r", " ").replace("\n", " ").split())


def action_to_command(action, target_name, details):
    details = details or {}
    # Tolerate the panel's older detail keys as well as the relay's own.
    amount = details.get("amount", details.get("value"))
    reason = clean_text(details.get("reason", ""))
    if action == "balance_set":
        return f"eco set {target_name} {amount}"
    if action == "balance_give":
        return f"eco give {target_name} {amount}"
    if action == "balance_take":
        return f"eco take {target_name} {amount}"
    if action == "rank_set":
        return f"lp user {target_name} parent set {details.get('group', details.get('value'))}"
    if action == "op":
        return f"op {target_name}"
    if action == "deop":
        return f"deop {target_name}"
    if action == "kick":
        # minecraft:kick <player> <reason> — vanilla kick, NOT bare /kick.
        # Bare /kick is intercepted by AdvancedBan, which refuses to kick
        # OP/exempt players ("You are not able to kick ..."). The vanilla
        # namespaced kick disconnects any player including OPs. The reason
        # shows on the kicked player's disconnect screen. Empty reason =
        # plain kick. Fixed 2026-12-11 after .NotKyin0 (OP) kick failed.
        return f"minecraft:kick {target_name} {reason}".strip()
    if action == "ban":
        # /ban <player> <reason> — the reason shows when the banned
        # player tries to rejoin. Empty reason = plain ban.
        return f"ban {target_name} {reason}".strip()
    if action == "unban":
        return f"pardon {target_name}"
    if action == "mute":
        return f"essentials:mute {target_name}"
    if action == "unmute":
        return f"essentials:unmute {target_name}"
    if action == "give_item":
        return (f"give {target_name} {details.get('item', details.get('itemId'))} "
                f"{details.get('count', 1)}")
    if action == "remove_item":
        # /clear only touches the main inventory (36 slots) — never armor
        # or the ender chest. Removing the whole stack: count comes from
        # the panel's slot.
        return (f"clear {target_name} {details.get('item', details.get('itemId'))} "
                f"{details.get('count', 1)}")
    if action == "clear_inventory":
        return f"clear {target_name}"
    if action == "heal":
        return f"heal {target_name}"
    if action == "feed":
        return f"feed {target_name}"
    if action == "set_quest_points":
        return f"questadmin points {target_name} {amount}"

    # --- Panel admin features (2026-12-27, Rocky order) ---
    duration = str(details.get("duration", "")).strip()
    if action in ("temp_ban", "temp_mute", "jail") and not re.fullmatch(r"\d+[smhdw]", duration):
        return None
    if action == "temp_ban":
        # AdvancedBan: /tempban <player> <duration> [reason]
        return f"tempban {target_name} {duration} {reason}".strip()
    if action == "temp_mute":
        return f"tempmute {target_name} {duration} {reason}".strip()
    if action == "warn":
        # AdvancedBan warn; the panel counts warnings in audit_log and
        # queues a 1d temp_ban itself when the count reaches 3.
        return f"warn {target_name} {reason}".strip()
    if action == "jail":
        # Essentials jail named "jail" (created at lobby spawn in
        # plugins/Essentials/jail.yml): /jail <player> <jail> [time]
        return f"jail {target_name} jail {duration}"
    if action == "unjail":
        return f"togglejail {target_name}"
    if action == "gamemode":
        mode = str(details.get("mode", "")).lower()
        if mode not in ("survival", "creative", "adventure", "spectator"):
            return None
        return f"gamemode {mode} {target_name}"
    if action == "teleport":
        dest = str(details.get("destination", "spawn"))
        if dest == "spawn":
            # Essentials /spawn is disabled here (ChyrxSpawn owns spawn);
            # teleport to the lobby spawn coords from Essentials spawn.yml.
            return f"execute in minecraft:lobby run tp {target_name} 1725.5 79 -1194.5"
        if not re.fullmatch(r"\.?[A-Za-z0-9_]{1,32}", dest):
            return None
        return f"tp {target_name} {dest}"
    if action == "nightmarket_set":
        # Night Market (Rocky order 2026-12-27): website controls the item
        # + price. Validate strictly; the plugin itself rejects unknown
        # item names, so a bad name changes nothing on the server.
        item = str(details.get("item", "")).strip().upper()
        if not re.fullmatch(r"[A-Z0-9_]{1,64}", item):
            return None
        try:
            nm_price = float(details.get("price"))
        except (TypeError, ValueError):
            return None
        if not (0 < nm_price <= 1000000000):
            return None
        return f"nightmarket set {item} {nm_price:g}"
    if action == "nightmarket_time":
        # Merchant active window (Rocky order 2026-12-27): start/end hour
        # in server time (PKT). 0-24 = always open, wraps midnight.
        try:
            start = int(details.get("start_hour"))
            end = int(details.get("end_hour"))
        except (TypeError, ValueError):
            return None
        if not (0 <= start <= 23 and 1 <= end <= 24 and start != end):
            return None
        return f"nightmarket time {start} {end}"
    if action == "nightmarket_random":
        # Random item + price (Rocky order 2026-12-27). No details needed;
        # the plugin picks from its common-item pool with a price cap.
        return "nightmarket random"
    if action == "quest_reset":
        return f"questadmin reset {target_name}"
    if action == "rank_temp":
        group = str(details.get("group", "")).lower()
        if group not in ("vip", "legend", "master", "elite", "pro", "noob", "rookie", "contentcreator", "mod", "admin"):
            return None
        if not re.fullmatch(r"\d+[dwm]", duration):
            return None
        # LuckPerms temporary parent: expires on its own.
        return f"lp user {target_name} parent addtemp {group} {duration}"
    if action == "potion_effect":
        effect = str(details.get("effect", "")).lower()
        if effect not in ("night_vision", "speed", "strength", "regeneration",
                          "invisibility", "jump_boost", "water_breathing",
                          "fire_resistance", "resistance", "haste", "slow_falling"):
            return None
        try:
            minutes = int(details.get("minutes", 5))
            amplifier = int(details.get("amplifier", 0))
        except (TypeError, ValueError):
            return None
        if not (1 <= minutes <= 10080 and 0 <= amplifier <= 10):
            return None
        return f"effect give {target_name} minecraft:{effect} {minutes * 60} {amplifier}"
    if action == "clear_effects":
        return f"effect clear {target_name}"
    return None


def rewrite_console_command(command):
    """Panel-typed commands that need a namespace prefix before they hit
    the console.

    locate: bare /locate is Essentials' player-locator (/locate [player]).
    Essentials' disabled-commands only blocks players — the console still
    routes to Essentials, so `locate structure #minecraft:village` from
    the panel died with "Too many arguments. /locate [player]". Vanilla
    structure/biome/poi lookups need the minecraft: prefix. Only rewrite
    when the second word is a vanilla locate subcommand, so `locate
    <player>` and everything else pass through untouched. Fixed
    2026-12-13 after Rocky's panel locate failed.
    """
    parts = command.split()
    if (len(parts) >= 2 and parts[0].lower() == "locate"
            and parts[1].lower() in ("structure", "biome", "poi")):
        return "minecraft:locate " + command.split(None, 1)[1]
    return rewrite_stale_announcement(command)


# Exact title/subtitle texts the pre-2026-12-14 panel bundle sent for
# Admin Abuse events and presets, mapped to the new small English lines.
# A stale browser tab or cached deploy can still send these; rewriting
# them here means players never see the big cut-off Hinglish titles.
_STALE_TITLES = {
    "BOSS SPAWN HO GAYA!": ("CHYRX", "red"),
    "EVENT START!": ("CHYRX", "gold"),
    "ARENA FIGHT!": ("CHYRX", "red"),
    "WELCOME TO CHYRX!": ("CHYRX", "aqua"),
}
_STALE_SUBTITLES = {
    "WITHER BOSS \u2014 $100,000 pool \u2014 /warp arena, damage % par reward milega":
        "Wither \u2014 $100k pool \u2014 /warp arena",
    "WARDEN BOSS \u2014 $75,000 pool \u2014 /warp arena, damage % par reward milega":
        "Warden \u2014 $75k pool \u2014 /warp arena",
    "IRON GOLEM ARMY \u2014 $10,000 per golem \u2014 /warp arena, damage % par reward milega":
        "Golems \u2014 $10k each \u2014 /warp arena",
    "Admin Abuse \u2014 online players ko paisa mil gaya":
        "Everyone received money",
    "Sab players tayyar ho jao": "EVENT START! \u2014 Get ready, everyone",
    "/warp arena \u2014 abhi join karo": "ARENA FIGHT! \u2014 Join with /warp arena",
    "Java + Bedrock Crossplay": "WELCOME! \u2014 Welcome to Chyrx",
}


def rewrite_stale_announcement(command):
    """Rewrite known old-format announcement title commands.

    Only exact matches of the old event/preset texts are touched; custom
    announcements and new-client commands pass through unchanged. The
    Give All Money title carries the amount ('SAB KO $X MILA!'), so it is
    matched by pattern and becomes the short CHYRX header (the subtitle
    rewrite above carries the message).
    """
    parts = command.split(None, 3)
    if len(parts) < 4 or parts[0].lower() != "title" or parts[1] != "@a":
        return command
    kind = parts[2].lower()
    if kind not in ("title", "subtitle"):
        return command
    try:
        component = json.loads(parts[3])
    except ValueError:
        return command
    if not isinstance(component, dict):
        return command
    text = component.get("text")
    if not isinstance(text, str):
        return command
    if kind == "title":
        if text in _STALE_TITLES:
            new_text, colour = _STALE_TITLES[text]
        elif text.startswith("SAB KO $") and text.endswith(" MILA!"):
            new_text, colour = "CHYRX", "gold"
        else:
            return command
        return "title @a title " + json.dumps(
            {"text": new_text, "color": colour, "bold": True},
            ensure_ascii=False)
    if text in _STALE_SUBTITLES:
        return "title @a subtitle " + json.dumps(
            {"text": _STALE_SUBTITLES[text], "color": "yellow",
             "bold": True}, ensure_ascii=False)
    return command


def process_console_commands():
    for row in poll_table("console_commands"):
        rid = row["id"]
        # Strip a leading "/" (Minecraft-style): the server console takes
        # commands without a slash, and normalising here keeps behaviour
        # identical whether the panel sent "/list" or "list".
        command = (row.get("command") or "").strip().lstrip("/")
        command = rewrite_console_command(command)
        log(f"console_commands #{rid}: {command!r}")
        if not command:
            update_row("console_commands", rid,
                       {"status": "failed", "output": "empty command",
                        "completed_at": datetime.now(timezone.utc).isoformat()})
            continue
        try:
            update_row("console_commands", rid, {"status": "running"})
            output = run_console_command(command)
            update_row("console_commands", rid,
                       {"status": "done", "output": output or "(no output)",
                        "completed_at": datetime.now(timezone.utc).isoformat()})
        except Exception as exc:  # noqa: BLE001
            update_row("console_commands", rid,
                       {"status": "failed", "output": f"error: {exc}",
                        "completed_at": datetime.now(timezone.utc).isoformat()})



# ---------------------------------------------------------------- special actions
# Actions that are not one console command: freeze/unfreeze (two attribute
# commands), alt_check (reads Essentials userdata IPs), kit_reset (edits
# Essentials userdata kit timestamps), remove_ender_item (vanilla data
# command online, playerdata NBT edit offline).

def _userdata_files():
    folder = MC / "plugins" / "Essentials" / "userdata"
    return list(folder.glob("*.yml")) if folder.exists() else []


def _yaml_scalar(text, key):
    m = re.search(rf"^{re.escape(key)}:\s*'?([^'\n]+)'?\s*$", text, re.M)
    return m.group(1).strip() if m else None


def alt_check(target_uuid, target_name):
    """Accounts sharing the target's last IP (Essentials userdata)."""
    target_ip = None
    entries = []
    for path in _userdata_files():
        try:
            text = path.read_text(errors="replace")
        except OSError:
            continue
        name = _yaml_scalar(text, "last-account-name") or path.stem
        ip = _yaml_scalar(text, "ip-address")
        entries.append((path.stem.lower(), name, ip))
        if path.stem.lower() == str(target_uuid).lower():
            target_ip = ip
    if not target_ip:
        return f"No IP on record for {target_name} — alt check not possible."
    alts = [name for uuid, name, ip in entries
            if ip == target_ip and uuid != str(target_uuid).lower()]
    if not alts:
        return f"No other accounts found on {target_name}'s last IP."
    return f"{len(alts)} account(s) share {target_name}'s last IP: {', '.join(sorted(alts))}"


def kit_reset(target_uuid, target_name):
    """Clear Essentials kit cooldown timestamps for one player."""
    path = MC / "plugins" / "Essentials" / "userdata" / f"{target_uuid}.yml"
    if not path.exists():
        raise RuntimeError(f"no Essentials userdata for {target_name}")
    text = path.read_text(errors="replace")
    # timestamps.kits block: "  kits:" followed by deeper-indented lines.
    new = re.sub(r"(?m)^  kits:\n(?:    .*\n?)*", "  kits: {}\n", text)
    if new == text:
        return f"{target_name} had no kit cooldowns recorded — nothing to reset."
    backup = path.with_suffix(".yml.bak-kitreset")
    backup.write_text(text)
    path.write_text(new)
    # Essentials caches userdata; reload so the cleared timestamps stick.
    out = run_console_command("essentials reload")
    return f"Kit cooldowns cleared for {target_name}. Essentials reload: {out or 'ok'}"


def remove_ender_item(target_uuid, target_name, details):
    """Remove one Ender Chest slot. Online: vanilla data command.
    Offline: edit world/players/data/<uuid>.dat EnderItems NBT."""
    try:
        slot = int(details.get("slot"))
    except (TypeError, ValueError):
        raise RuntimeError("ender chest slot missing")
    if not 0 <= slot <= 26:
        raise RuntimeError(f"invalid ender chest slot {slot}")
    if target_online(target_uuid):
        out = run_console_command(
            f"data remove entity {target_name} EnderItems[{{Slot:{slot}b}}]")
        if "Removed" not in out and "removed" not in out.lower():
            raise RuntimeError(f"ender chest remove not confirmed: {out or '(no output)'}")
        return f"Removed Ender Chest slot {slot} from {target_name} (online). {out}"
    dat = MC / "world" / "players" / "data" / f"{target_uuid}.dat"
    if not dat.exists():
        raise RuntimeError(f"no playerdata file for {target_name}")
    import nbtlib
    backup = dat.with_suffix(".dat.bak-ender")
    backup.write_bytes(dat.read_bytes())
    f = nbtlib.load(str(dat))
    items = f.get("EnderItems", [])
    kept = [i for i in items if int(i.get("Slot", -1)) != slot]
    if len(kept) == len(items):
        raise RuntimeError(f"Ender Chest slot {slot} is already empty for {target_name}")
    f["EnderItems"] = nbtlib.List[nbtlib.Compound](kept)
    f.save(str(dat))
    return f"Removed Ender Chest slot {slot} from {target_name} (offline playerdata edit)."


SPECIAL_ACTIONS = {"freeze", "unfreeze", "alt_check", "kit_reset", "remove_ender_item"}


def run_special_action(action, target_uuid, target_name, details):
    if action == "freeze":
        # Vanilla attributes: no walking, no jumping. Restored by unfreeze.
        run_console_command(f"attribute {target_name} minecraft:movement_speed base set 0")
        out = run_console_command(f"attribute {target_name} minecraft:jump_strength base set 0")
        return f"{target_name} frozen (movement + jump disabled). {out}".strip()
    if action == "unfreeze":
        run_console_command(f"attribute {target_name} minecraft:movement_speed base set 0.1")
        out = run_console_command(f"attribute {target_name} minecraft:jump_strength base set 0.42")
        return f"{target_name} unfrozen. {out}".strip()
    if action == "alt_check":
        return alt_check(target_uuid, target_name)
    if action == "kit_reset":
        return kit_reset(target_uuid, target_name)
    if action == "remove_ender_item":
        return remove_ender_item(target_uuid, target_name, details)
    raise RuntimeError(f"unknown special action {action}")


def process_admin_actions():
    for row in poll_table("admin_actions"):
        rid = row["id"]
        action = row.get("action")
        target = row.get("target_name") or row.get("target_uuid")
        details = row.get("details") or {}
        if isinstance(details, str):
            try:
                details = json.loads(details)
            except ValueError:
                details = {}
        if action in SERVER_ACTIONS:
            # Server power (Stop / Restart / Start): systemctl, not the
            # game console. The panel confirms these in its own modal
            # first; the relay just executes the deliberate action.
            try:
                out = run_systemctl(SERVER_ACTIONS[action])
                log(f"admin_actions #{rid}: {action} -> systemctl {SERVER_ACTIONS[action]} minecraft: {out!r}")
                update_row("admin_actions", rid,
                           {"status": "done", "result": out})
            except Exception as exc:  # noqa: BLE001
                update_row("admin_actions", rid,
                           {"status": "failed", "result": f"error: {exc}"})
            continue
        if action in SPECIAL_ACTIONS:
            try:
                if action in ONLINE_REQUIRED_ACTIONS and target_online(row.get("target_uuid")) is False:
                    raise RuntimeError(f"player must be online for {action} — {target} is offline")
                result = run_special_action(action, row.get("target_uuid"), target, details)
                log(f"admin_actions #{rid}: {action} -> {result!r}")
                update_row("admin_actions", rid, {"status": "done", "result": result})
            except Exception as exc:  # noqa: BLE001
                log(f"admin_actions #{rid}: {action} failed: {exc}")
                update_row("admin_actions", rid, {"status": "failed", "result": f"error: {exc}"})
            continue
        command = action_to_command(action, target, details)
        log(f"admin_actions #{rid}: {action} -> {command!r}")
        if action in UNSUPPORTED_ACTIONS:
            update_row("admin_actions", rid,
                       {"status": "failed",
                        "result": f"unsupported action: {action} has no in-game command — change it on the server/files directly, not through the panel"})
            continue
        if not command or "None" in command:
            update_row("admin_actions", rid,
                       {"status": "failed",
                        "result": f"unknown/incomplete action: {action} {details}"})
            continue
        if action in ONLINE_REQUIRED_ACTIONS:
            # Fail fast when the target is offline (synced flag, up to 5
            # min stale) — /clear, /heal and /feed on an offline player
            # would silently do nothing.
            online = target_online(row.get("target_uuid"))
            if online is False:
                update_row("admin_actions", rid,
                           {"status": "failed",
                            "result": f"player must be online for {action} — {target} is offline"})
                continue
        try:
            # NOTE: no intermediate status='running' update here — the
            # admin_actions CHECK constraint only allows
            # ('queued', 'done', 'failed') on the live DB (see
            # supabase/schema.sql), so a 'running' write would fail with a
            # check violation and the action would never run.
            output = run_console_command(command)
            if "No player was found" in output:
                # Backstop for a stale online flag (player logged off after
                # the last sync): the command found nobody to act on.
                update_row("admin_actions", rid,
                           {"status": "failed",
                            "result": f"player must be online for {action} — no such player online: {output}"})
            else:
                result = output or "(no output)"
                # Give item WITH a message: /tell the player right after
                # the give — but ONLY when the give demonstrably worked
                # (vanilla /give prints "Gave N [Item] to <player>"). If
                # the give output can't confirm success, the message is
                # NOT sent — better a missing message than a message for
                # an item the player never received.
                message = clean_text(details.get("message", "")) if action == "give_item" else ""
                if message:
                    if "Gave " in output:
                        run_console_command(f"tell {target} {message}")
                        result = f"{result}\nMessage sent to {target}: {message}"
                    else:
                        result = f"{result}\nMessage NOT sent — the give could not be confirmed from its output."
                done = {"status": "done", "result": result}
                if action == "nightmarket_random":
                    # Record what the plugin picked (it saves item/price to
                    # its config) so the panel's "Currently" line is real.
                    try:
                        cfg = (MC / "plugins" / "ChyrxNightMarket"
                               / "config.yml").read_text(errors="replace")
                        nm_item = _yaml_scalar(cfg, "item")
                        nm_price = _yaml_scalar(cfg, "price")
                        if nm_item and nm_price:
                            done["details"] = {
                                **details, "item": nm_item,
                                "price": float(nm_price)}
                            done["result"] = (f"Night Market random: {nm_item} "
                                              f"at ${float(nm_price):g} each")
                    except Exception:
                        pass
                update_row("admin_actions", rid, done)
        except Exception as exc:  # noqa: BLE001
            update_row("admin_actions", rid,
                       {"status": "failed", "result": f"error: {exc}"})


def process_shop_actions():
    """Apply queued Shop Prices toggles to the real in-game shop."""
    try:
        rows = poll_table("shop_actions")
    except Exception:  # table not created yet — stay quiet
        return
    for row in rows:
        rid, item_id, action = row["id"], row.get("item_id"), row.get("action")
        try:
            import shop_panel
            result = shop_panel.apply_action(item_id, action)
            send_to_console("sreload")
            update_row("shop_actions", rid, {"status": "done", "result": result})
            log(f"shop_actions #{rid}: {action} {item_id} -> {result}")
        except Exception as exc:  # noqa: BLE001
            update_row("shop_actions", rid,
                       {"status": "failed", "result": str(exc)[:300]})
            log(f"shop_actions #{rid} failed: {exc}")

def live_loop(once=False):
    if not SUPABASE_URL or not SUPABASE_KEY:
        raise SystemExit("Live mode needs SUPABASE_URL + "
                         "SUPABASE_SERVICE_ROLE_KEY env vars.")
    # 2s poll: a console command is picked up within ~2s of queueing (was
    # 10s), so a `list` round-trip lands in ~4-6s instead of ~12s. 1s would
    # hammer Supabase (each cycle is 2 REST reads); 2s is the balance.
    log("Console relay live mode: polling Supabase every 2s")
    cycle = 0
    while True:
        try:
            process_console_commands()
            process_admin_actions()
            process_shop_actions()
            cycle += 1
            # Stale-row sweep once a minute (every 30th 2s cycle).
            if cycle % 30 == 0:
                expire_stale_rows()
        except Exception as exc:  # noqa: BLE001
            log(f"poll cycle error: {exc}")
        if once:
            break
        time.sleep(2)


# ---------------------------------------------------------------- CLI

def main():
    ap = argparse.ArgumentParser(description="Chyrx console relay")
    ap.add_argument("--local", metavar="COMMAND",
                    help="Local test mode: run one command, print output")
    ap.add_argument("--once", action="store_true",
                    help="Live mode: run a single poll cycle then exit")
    ap.add_argument("--force", action="store_true",
                    help="Allow state-changing commands in --local mode")
    args = ap.parse_args()

    if args.local is not None:
        cmd = args.local.strip()
        if not cmd:
            raise SystemExit("empty command")
        first = cmd.split()[0].lower()
        if first not in READ_ONLY and not args.force:
            raise SystemExit(
                f"Refusing state-changing command {cmd!r} in local test "
                f"mode (safe: {sorted(READ_ONLY)}). Use --force if you "
                f"really mean it.")
        try:
            output = run_console_command(cmd)
        except subprocess.CalledProcessError as exc:
            raise SystemExit(f"Failed to send to console: {exc}")
        print(output or "(no output)")
        return

    live_loop(once=args.once)


if __name__ == "__main__":
    main()
