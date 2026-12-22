#!/usr/bin/env python3
"""
Chyrx Minecraft -> Supabase sync (and local snapshot builder).

Reads REAL data from the live Purpur 26.3 server on this VPS:
  - world/players/data/<uuid>.dat   (NBT: inventory, armor, ender chest, position)
  - world/players/stats/<uuid>.json (play_time, mob_kills, player_kills, deaths)
  - plugins/Essentials/userdata/<uuid>.yml (money, muted, login/logout, location)
  - plugins/Quests/data/<uuid>.yml (quest points, completed quests)
  - plugins/SimpleClans/SimpleClans.db (clan membership)
  - plugins/LuckPerms export (groups) + ops.json + banned-players.json
  - live console: `list` / `tps` for online players + TPS
  - plugins/*.jar plugin.yml for the plugin list

Modes:
  - DRY-RUN (default, no env vars): writes snapshot JSON to
    /opt/minecraft/admin-panel/snapshot.json and prints a summary.
  - LIVE (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY set): upserts into
    Supabase tables `players` and `server_status` via PostgREST, and
    still writes the local snapshot JSON.

Run as root (or with sudo) - player .dat files are 0600 minecraft:minecraft.
Needs nbtlib + PyYAML (installed in ubuntu user site-packages; the script
adds that path as a fallback).
"""
import sys
sys.path.insert(0, "/home/ubuntu/.local/lib/python3.10/site-packages")

import fcntl
import glob
import gzip
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import time
import urllib.request
import urllib.error
import zipfile
from datetime import datetime, timezone
from pathlib import Path

import yaml

try:
    import nbtlib
except ImportError:
    nbtlib = None

MC = Path("/opt/minecraft")
ADMIN_DIR = MC / "admin-panel"
SNAPSHOT_PATH = ADMIN_DIR / "snapshot.json"
# Lock file so a slow run can never overlap the next cron run (the sync
# runs every minute). Held for the whole process; a second invocation
# sees the lock and exits quietly instead of stacking up.
LOCK_PATH = Path("/tmp/chyrx-admin-panel-sync.lock")

SUPABASE_URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
SUPABASE_KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")

# ---------------------------------------------------------------- helpers

def log(msg):
    print(f"[{datetime.now(timezone.utc).isoformat()}] {msg}", flush=True)


def read_text(path):
    """Read a file, falling back to `sudo cat` on permission errors."""
    try:
        return Path(path).read_text()
    except PermissionError:
        r = subprocess.run(["sudo", "cat", str(path)],
                           capture_output=True, text=True)
        if r.returncode == 0:
            return r.stdout
        raise


def read_bytes(path):
    try:
        return Path(path).read_bytes()
    except PermissionError:
        r = subprocess.run(["sudo", "cat", str(path)], capture_output=True)
        if r.returncode == 0:
            return r.stdout
        raise


def load_yaml(path):
    try:
        with open(path) as fh:
            return yaml.safe_load(fh) or {}
    except PermissionError:
        return yaml.safe_load(read_text(path)) or {}
    except FileNotFoundError:
        return {}


def ms_to_iso(ms):
    if not ms:
        return None
    try:
        return datetime.fromtimestamp(int(ms) / 1000,
                                      tz=timezone.utc).isoformat().replace("+00:00", "Z")
    except (ValueError, OverflowError, OSError):
        return None


def fmt_playtime(ticks):
    secs = int(ticks) // 20
    h, rem = divmod(secs, 3600)
    m = rem // 60
    if h:
        return f"{h}h {m}m"
    return f"{m}m"


def fmt_uptime(start_ts):
    secs = max(0, int(time.time() - start_ts))
    d, rem = divmod(secs, 86400)
    h, rem = divmod(rem, 3600)
    m = rem // 60
    if d:
        return f"{d}d {h}h {m}m"
    if h:
        return f"{h}h {m}m"
    return f"{m}m"


def human_name(item_id):
    """minecraft:polished_andesite_stairs -> Polished Andesite Stairs."""
    base = item_id.split(":", 1)[-1]
    return base.replace("_", " ").title()


_ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"]


def fmt_enchantment(ench_id, lvl):
    """minecraft:sharpness, 5 -> 'Sharpness V' (the panel's display format).

    Enchantments must be plain strings: the panel renders them with
    join(", "), so dicts would show up as "[object Object]".
    """
    try:
        lvl = int(lvl)
    except (ValueError, TypeError):
        lvl = 1
    numeral = _ROMAN[lvl] if 0 < lvl < len(_ROMAN) else str(lvl)
    return f"{human_name(ench_id)} {numeral}"


# ---------------------------------------------------------------- console

def console_send(command):
    """Send one command to the Minecraft screen console (read-only safe)."""
    subprocess.run(
        ["sudo", "-u", "minecraft", "screen", "-S", "minecraft",
         "-X", "stuff", command + "\r"],
        capture_output=True)
    time.sleep(2.5)


def log_lines_since(marker_size):
    """New lines appended to latest.log since marker_size bytes."""
    log_path = MC / "logs" / "latest.log"
    try:
        data = log_path.read_bytes()[marker_size:]
    except PermissionError:
        data = subprocess.run(["sudo", "tail", "-c", f"+{marker_size + 1}",
                               str(log_path)], capture_output=True).stdout
    return data.decode(errors="replace").splitlines()


def read_log_tail(n=300):
    """Last n lines of latest.log, cheaply.

    `tail -n` seeks from the end instead of reading the whole file
    (latest.log can be many MB). Falls back to a direct read, then to
    `sudo tail` (the sync usually runs as root, so the first try works).
    Never raises — a failed tail returns [] and the caller logs it.
    Used for the `server_logs` table (the /logs page)."""
    log_path = MC / "logs" / "latest.log"
    for cmd in (["tail", "-n", str(n), str(log_path)],
                ["sudo", "tail", "-n", str(n), str(log_path)]):
        try:
            r = subprocess.run(cmd, capture_output=True,
                               text=True, errors="replace")
            if r.returncode == 0:
                return r.stdout.splitlines()
        except Exception:  # noqa: BLE001
            continue
    try:
        return log_path.read_text(errors="replace").splitlines()[-n:]
    except Exception as exc:  # noqa: BLE001
        log(f"log tail read failed: {exc}")
        return []


def console_query(command, wait=2.5):
    """Send a command, return the new log lines it produced."""
    log_path = MC / "logs" / "latest.log"
    try:
        before = log_path.stat().st_size
    except OSError:
        before = 0
    console_send(command)
    time.sleep(wait)
    return log_lines_since(before)


def strip_log_prefix(line):
    # [02:10:14] [Server thread/INFO]: <message>
    m = re.match(r"^\[[^\]]+\] \[[^\]]+\]: (.*)$", line)
    return m.group(1) if m else line


def parse_list_names(lines, known_names):
    """Parse /list console output into actual player names.

    This server's /list output is rank-grouped, e.g.:
        There are 1 out of maximum 100 players online.
        Admins: OWNERRockyXreal
    Each names line is '<Group>: <prefix+name>, <prefix+name>, ...' where a
    group header and a rank prefix (OWNER, ADMIN, CREATOR, MOD, ...) are
    prepended to each name. A vanilla server instead prints a plain
    comma-separated name list with no header; handle that too. An empty
    server prints only the count line (no names line).

    Only lines after the count line are considered (the command echo and
    any interleaved log lines before it are ignored). A token resolves by
    exact match, else by suffix match against a known name (handles ANY
    rank prefix, and Bedrock names starting with '.'); tokens that match
    no known name are dropped. known_names are real player names
    (usercache / Essentials / Quests).
    """
    known = sorted(known_names, key=len, reverse=True)
    names = []
    seen_count = False
    for line in lines:
        msg = re.sub(r"§.", "", strip_log_prefix(line)).strip()
        if not msg:
            continue
        if re.search(r"There are \d+ out of maximum \d+ players online",
                     msg):
            seen_count = True
            continue
        if not seen_count:
            continue
        m = re.match(r"^[^:]+:\s*(.+)$", msg)
        if m:
            body = m.group(1)
        elif re.match(r"^[A-Za-z0-9_.]+(, [A-Za-z0-9_.]+)*$", msg):
            body = msg
        else:
            continue
        for token in body.split(","):
            token = re.sub(r"^(\[[^\]]*\])+", "", token.strip()).strip()
            if not token:
                continue
            low = token.lower()
            for kn in known:
                if low.endswith(kn.lower()):
                    names.append(kn)
                    break
    return names


# ---------------------------------------------------------------- LuckPerms

def luckperms_groups():
    """uuid -> primary group, via a fresh `lp export` (fallback: newest export).

    To avoid running a full export every 5 minutes (it can cause a small
    TPS dip), reuse the newest export file when it is < 1 hour old.
    """
    result = {}
    try:
        pattern = str(MC / "plugins" / "LuckPerms" / "luckperms-*.json.gz")
        exports = sorted(glob.glob(pattern), key=os.path.getmtime)
        newest = exports[-1] if exports else None
        fresh = newest and (time.time() - os.path.getmtime(newest) < 3600)
        if not fresh:
            console_send("lp export")
            time.sleep(6)
            exports = sorted(glob.glob(pattern), key=os.path.getmtime)
            newest = exports[-1] if exports else None
        if newest:
            raw = gzip.open(newest, "rt").read()
            data = json.loads(raw)
            groups = data.get("groups", {})
            weights = {}
            for gname, g in groups.items():
                for node in g.get("nodes", []):
                    if node.get("type") == "weight":
                        try:
                            weights[gname] = int(node["key"].split(".", 1)[1])
                        except (ValueError, IndexError):
                            pass
            users = data.get("users", {})
            if isinstance(users, list):
                users = {u.get("uuid"): u for u in users}
            for uuid, u in users.items():
                parents = []
                for node in u.get("nodes", []):
                    if node.get("type") == "inheritance" and node.get("value", True):
                        parents.append(node["key"].split("group.", 1)[-1])
                parents = [p for p in parents if p != "default"]
                if parents:
                    parents.sort(key=lambda g: weights.get(g, 0), reverse=True)
                    result[uuid.lower()] = parents[0]
                else:
                    result[uuid.lower()] = "default"
            log(f"LuckPerms: groups read for {len(result)} users "
                f"from {Path(newest).name}")
    except Exception as exc:  # noqa: BLE001
        log(f"LuckPerms export failed ({exc}); groups will default")
    return result


# ---------------------------------------------------------------- SimpleClans

def clans_by_uuid():
    """uuid -> clan name (empty dict when no clans exist)."""
    out = {}
    try:
        db_src = MC / "plugins" / "SimpleClans" / "SimpleClans.db"
        tmp = Path("/tmp/sc_sync.db")
        shutil.copy(str(db_src), str(tmp))
        con = sqlite3.connect(f"file:{tmp}?mode=ro", uri=True)
        tables = {r[0] for r in con.execute(
            "SELECT name FROM sqlite_master WHERE type='table'")}
        if "sc_clans" in tables and "sc_players" in tables:
            clans = {r[0]: r[1] for r in con.execute(
                "SELECT id, name FROM sc_clans")}
            # Membership: SimpleClans links players via the clan tag stored
            # in sc_players.tag, or via flags JSON; check both.
            for row in con.execute(
                    "SELECT uuid, tag, flags FROM sc_players"):
                uuid, tag, flags = row
                clan = None
                if tag:
                    for cid, cname in clans.items():
                        crow = con.execute(
                            "SELECT tag FROM sc_clans WHERE id=?",
                            (cid,)).fetchone()
                        if crow and crow[0] == tag:
                            clan = cname
                if not clan and flags:
                    try:
                        fl = json.loads(flags)
                        clan = fl.get("clan")
                    except (ValueError, TypeError):
                        pass
                if clan:
                    out[str(uuid).lower()] = clan
        con.close()
    except Exception as exc:  # noqa: BLE001
        log(f"SimpleClans read failed ({exc}); clans will be null")
    return out


# ---------------------------------------------------------------- plugins

def plugin_list():
    """Plugin name+version list, cached for 1h (jars rarely change).

    Reads plugin.yml first, then paper-plugin.yml — newer Paper plugins
    (e.g. Chunky 1.5.66) ship ONLY paper-plugin.yml, and reading
    plugin.yml alone left their version as "?". A version that still
    cannot be determined is reported as "N/A", never "?"."""
    cache = ADMIN_DIR / ".cache_plugins.json"
    try:
        if cache.exists() and time.time() - cache.stat().st_mtime < 3600:
            return json.loads(cache.read_text())
    except Exception:  # noqa: BLE001
        pass
    plugins = []
    for jar in sorted((MC / "plugins").glob("*.jar")):
        yml = None
        try:
            with zipfile.ZipFile(jar) as zf:
                for candidate in ("plugin.yml", "paper-plugin.yml"):
                    try:
                        yml = yaml.safe_load(zf.read(candidate)) or {}
                        break
                    except KeyError:
                        continue
        except Exception:  # noqa: BLE001
            yml = None
        if yml:
            plugins.append({"name": str(yml.get("name", jar.stem)),
                            "version": str(yml.get("version", "N/A"))})
        else:
            plugins.append({"name": jar.stem, "version": "N/A"})
    try:
        ADMIN_DIR.mkdir(parents=True, exist_ok=True)
        cache.write_text(json.dumps(plugins))
    except Exception:  # noqa: BLE001
        pass
    return plugins


# ---------------------------------------------------------------- items

def flatten_text_component(value):
    """Minecraft text component -> plain text.

    custom_name arrives as an NBT compound (nbtlib Compound/List/String),
    a JSON string, or a plain string. Join every 'text' part in order
    (including nested 'extra') so e.g. the Arena gear name reads
    "CHYRX Arena Gear — Tier 1 Iron", never the raw Compound repr.
    """
    if value is None:
        return ""
    if isinstance(value, str):
        # Do not strip: parts like "CHYRX " carry a meaningful trailing
        # space. The caller strips the joined result.
        if value.strip().startswith(("{", "[")):
            try:
                return flatten_text_component(json.loads(value))
            except ValueError:
                return ""
        return value
    if isinstance(value, (list, tuple)):
        return "".join(flatten_text_component(part) for part in value)
    # NBT compound / dict-like component.
    try:
        mapping = dict(value)
    except (TypeError, ValueError):
        return str(value)
    own = mapping.get("text", "")
    extra = mapping.get("extra", [])
    return flatten_text_component(own) + flatten_text_component(extra)


def parse_item(compound):
    """One NBT item compound -> snapshot dict."""
    item_id = str(compound.get("id", "minecraft:air"))
    count = int(compound.get("count", compound.get("Count", 1)))
    item = {"id": item_id, "count": count, "name": human_name(item_id),
            "enchantments": []}
    comps = compound.get("components")
    if comps is not None:
        try:
            comps = dict(comps)
        except Exception:  # noqa: BLE001
            comps = {}
        ench = comps.get("minecraft:enchantments")
        if ench:
            for eid, lvl in dict(ench).items():
                item["enchantments"].append(fmt_enchantment(eid, lvl))
        cname = comps.get("minecraft:custom_name") or comps.get("minecraft:item_name")
        if cname:
            parsed = flatten_text_component(cname).strip()
            if parsed:
                item["name"] = parsed
    return item


def split_inventory(inv_list):
    """NBT Inventory list -> (inventory, armor, offhand-as-inventory)."""
    inventory, armor = [], []
    armor_slot_names = {100: "boots", 101: "leggings",
                        102: "chestplate", 103: "helmet"}
    for raw in inv_list:
        try:
            slot = int(raw["Slot"])
        except (KeyError, ValueError, TypeError):
            continue
        item = parse_item(raw)
        item["slot"] = slot
        if slot in armor_slot_names:
            armor.append(item)
        else:
            inventory.append(item)
    inventory.sort(key=lambda i: i["slot"])
    armor.sort(key=lambda i: i["slot"])
    return inventory, armor


# ---------------------------------------------------------------- main build

def build_snapshot():
    # ---- names
    names = {}
    try:
        for entry in json.loads(read_text(MC / "usercache.json")):
            names[entry["uuid"].lower()] = entry["name"]
    except Exception as exc:  # noqa: BLE001
        log(f"usercache read failed: {exc}")

    # ---- is the server actually running? `systemctl is-active` is the
    # ground truth. When the service is stopped (panel Stop button, crash,
    # maintenance) the console queries below return nothing — they do NOT
    # raise (console_send ignores a missing screen session) — so without
    # this check the snapshot would wrongly report online=true with TPS
    # 20/20/20 and 0 players. A stopped server is a normal offline state,
    # not an error: mark it, report TPS 0, and skip the queries (saves
    # ~5s of sleeps per run while down).
    server_up = False
    try:
        server_up = subprocess.run(
            ["systemctl", "is-active", "--quiet", "minecraft"],
            capture_output=True).returncode == 0
    except Exception as exc:  # noqa: BLE001
        log(f"server status check failed: {exc}")

    # ---- live console: online players + TPS (only when the server is up)
    online_names = []
    players_online = 0
    tps = [20.0, 20.0, 20.0] if server_up else [0.0, 0.0, 0.0]
    if server_up:
        try:
            lines = console_query("list")
            for line in lines:
                msg = strip_log_prefix(line)
                m = re.search(r"There are (\d+) out of maximum (\d+) players online",
                              msg)
                if m:
                    players_online = int(m.group(1))
            # names line(s) after the count are rank-grouped
            # ("Admins: OWNERRockyXreal") or a plain vanilla list
            if players_online > 0:
                online_names = parse_list_names(lines, names.values())
        except Exception as exc:  # noqa: BLE001
            log(f"`list` query failed: {exc}")
        try:
            lines = console_query("tps")
            for line in lines:
                msg = strip_log_prefix(line)
                m = re.search(
                    r"TPS from last 1m, 5m, 15m:\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)",
                    msg)
                if m:
                    tps = [float(m.group(i)) for i in (1, 2, 3)]
        except Exception as exc:  # noqa: BLE001
            log(f"`tps` query failed: {exc}")

    online_set = {n.lower() for n in online_names}

    # ---- ops / bans
    op_uuids = set()
    try:
        for entry in json.loads(read_text(MC / "ops.json")):
            op_uuids.add(entry["uuid"].lower())
    except Exception:  # noqa: BLE001
        pass
    banned_uuids = set()
    try:
        for entry in json.loads(read_text(MC / "banned-players.json")):
            banned_uuids.add(entry["uuid"].lower())
    except Exception:  # noqa: BLE001
        pass

    groups = luckperms_groups()
    clan_map = clans_by_uuid()

    # ---- player universe: union of playerdata / userdata / stats
    uuids = set()
    for p in (MC / "world" / "players" / "data").glob("*.dat"):
        uuids.add(p.stem.lower())
    for p in (MC / "plugins" / "Essentials" / "userdata").glob("*.yml"):
        uuids.add(p.stem.lower())
    for p in (MC / "world" / "players" / "stats").glob("*.json"):
        uuids.add(p.stem.lower())

    rank_display = {
        "owner": "Owner", "admin": "Admin", "mod": "Moderator",
        "vip": "VIP", "legend": "Legend", "master": "Master",
        "elite": "Elite", "pro": "Pro", "noob": "Noob",
        "rookie": "Rookie", "default": "Member",
        "contentcreator": "Content Creator",
    }

    players = []
    for uuid in sorted(uuids):
        ess = load_yaml(MC / "plugins" / "Essentials" / "userdata" / f"{uuid}.yml")
        if ess.get("npc"):
            # Citizens NPCs get an Essentials file but are not players.
            continue
        quest = load_yaml(MC / "plugins" / "Quests" / "data" / f"{uuid}.yml")

        name = (names.get(uuid)
                or ess.get("last-account-name")
                or quest.get("lastKnownName")
                or uuid)

        # stats
        play_ticks = kills = deaths = 0
        stats_path = MC / "world" / "players" / "stats" / f"{uuid}.json"
        try:
            stats = json.loads(read_text(stats_path)).get("stats", {}) \
                .get("minecraft:custom", {})
            play_ticks = int(stats.get("minecraft:play_time", 0))
            kills = int(stats.get("minecraft:mob_kills", 0)) + \
                int(stats.get("minecraft:player_kills", 0))
            deaths = int(stats.get("minecraft:deaths", 0))
        except Exception:  # noqa: BLE001
            pass

        # NBT: inventory / armor / ender chest / location
        inventory, armor, ender, location = [], [], [], None
        dat_path = MC / "world" / "players" / "data" / f"{uuid}.dat"
        if nbtlib is not None and dat_path.exists():
            try:
                raw = read_bytes(dat_path)
                import io
                import tempfile
                # nbtlib 2.0.4 load() takes a path (or bytes), not a fileobj
                with tempfile.NamedTemporaryFile(suffix=".dat",
                                                delete=False) as tf:
                    tf.write(raw)
                    tmp_dat = tf.name
                try:
                    f = nbtlib.load(tmp_dat)
                finally:
                    os.unlink(tmp_dat)
                inventory, armor = split_inventory(f.get("Inventory", []))
                ender = []
                for raw_item in f.get("EnderItems", []):
                    item = parse_item(raw_item)
                    try:
                        item["slot"] = int(raw_item["Slot"])
                    except (KeyError, ValueError, TypeError):
                        pass
                    ender.append(item)
                # armor from the modern `equipment` compound, if present.
                # Slots are NUMBERS (100 boots, 101 leggings, 102
                # chestplate, 103 helmet) — the panel renders armor slots
                # 100..103, so string slot names would be invisible there.
                equip = f.get("equipment")
                if equip:
                    for key, slot_num in (
                            ("head", 103), ("chest", 102),
                            ("legs", 101), ("feet", 100)):
                        if key in equip and dict(equip[key]):
                            item = parse_item(equip[key])
                            item["slot"] = slot_num
                            if not any(a.get("slot") == item["slot"]
                                       for a in armor):
                                armor.append(item)
                pos = f.get("Pos")
                dim = str(f.get("Dimension", "minecraft:overworld"))
                world = {"minecraft:overworld": "world",
                         "minecraft:the_nether": "world_nether",
                         "minecraft:the_end": "world_the_end"}.get(dim, dim)
                if pos is not None:
                    location = {"world": world,
                                "x": round(float(pos[0]), 2),
                                "y": round(float(pos[1]), 2),
                                "z": round(float(pos[2]), 2)}
            except Exception as exc:  # noqa: BLE001
                log(f"NBT read failed for {name} ({uuid}): {exc}")
        if location is None:
            # fall back to Essentials last known location
            lastloc = ess.get("lastlocation") or ess.get("logoutlocation") or {}
            if lastloc.get("x") is not None:
                location = {"world": str(lastloc.get("world-name", "world")),
                            "x": round(float(lastloc["x"]), 2),
                            "y": round(float(lastloc["y"]), 2),
                            "z": round(float(lastloc["z"]), 2)}

        # money / muted / last seen
        try:
            balance = float(ess.get("money", 0) or 0)
        except (ValueError, TypeError):
            balance = 0.0
        muted = bool(ess.get("muted", False))
        ts = ess.get("timestamps", {}) or {}
        last_seen = ms_to_iso(ts.get("logout") or ts.get("login"))

        group = groups.get(uuid, "default")
        quest_points = quest.get("quest-points", 0) or 0
        try:
            quest_points = int(quest_points)
        except (ValueError, TypeError):
            quest_points = 0
        completed = quest.get("completed-Quests", []) or []
        completed = [str(q) for q in completed]

        players.append({
            "uuid": uuid,
            "name": name,
            "online": name.lower() in online_set or uuid in online_set,
            "rank": rank_display.get(group, group.title()),
            "group": group,
            "balance": balance,
            "playtimeTicks": play_ticks,
            "playtimeFormatted": fmt_playtime(play_ticks),
            "kills": kills,
            "deaths": deaths,
            "questPoints": quest_points,
            "questsCompleted": completed,
            "clan": clan_map.get(uuid),
            "op": uuid in op_uuids,
            "banned": uuid in banned_uuids,
            "muted": muted,
            "lastSeen": last_seen,
            "location": location,
            "inventory": inventory,
            "armor": armor,
            "enderChest": ender,
        })

    # ---- server status
    uptime = "?"
    try:
        r = subprocess.run(["systemctl", "show", "minecraft",
                            "--property=ActiveEnterTimestamp"],
                           capture_output=True, text=True)
        m = re.search(r"ActiveEnterTimestamp=(.+)", r.stdout)
        if m and m.group(1).strip():
            start = datetime.strptime(m.group(1).strip(),
                                      "%a %Y-%m-%d %H:%M:%S %Z")
            start = start.replace(tzinfo=timezone.utc)
            # systemctl prints local time; server TZ is PKT (UTC+5)
            start_ts = start.timestamp() - 5 * 3600
            uptime = fmt_uptime(start_ts)
    except Exception as exc:  # noqa: BLE001
        log(f"uptime read failed: {exc}")
    if not server_up:
        # No ActiveEnterTimestamp while stopped — show a blank uptime,
        # not a stale "?" or the last run's value.
        uptime = ""

    version = "Purpur 26.3"
    try:
        log_text = read_text(MC / "logs" / "latest.log")
        m = re.search(r"This server is running Purpur version ([^\s(]+)",
                      log_text)
        if m:
            version = f"Purpur {m.group(1)}"
    except Exception:  # noqa: BLE001
        pass

    motd = "NEXORA | Java + Bedrock Crossplay"
    try:
        props = read_text(MC / "server.properties")
        m = re.search(r"^motd=(.+)$", props, re.M)
        if m:
            motd = re.sub(r"§.", "", m.group(1))
            motd = motd.replace("\\:", ":").replace("\\n", " | ").strip()
    except Exception:  # noqa: BLE001
        pass

    seed = "1224275037559159782"
    try:
        if nbtlib is not None:
            import tempfile
            with tempfile.NamedTemporaryFile(suffix=".dat",
                                            delete=False) as tf:
                tf.write(read_bytes(MC / "world" / "level.dat"))
                tmp_level = tf.name
            try:
                level = nbtlib.load(tmp_level)
            finally:
                os.unlink(tmp_level)
            data = level.get("Data", {})
            seed_val = data.get("WorldGenSettings", {}).get("seed")
            if seed_val is None:
                seed_val = data.get("seed")
            if seed_val is not None:
                seed = str(int(seed_val))
    except Exception:  # noqa: BLE001
        pass

    snapshot = {
        "server": {
            "name": "Nexora",
            "motd": motd,
            "version": version,
            "java": "80.225.200.239:25565",
            "bedrock": "80.225.200.239:19132",
            "online": server_up,
            "tps": tps,
            "playersOnline": players_online,
            "maxPlayers": 100,
            "uptime": uptime,
            "seed": seed,
            "plugins": plugin_list(),
            "lastSync": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        },
        "players": players,
        "social": {
            "discord": {"name": "CHYRX", "id": "1580130903793991781",
                        "invite": "https://discord.gg/MjNAgXJQA"},
            "youtube": {"handle": "@Chyrx01",
                        "url": "https://www.youtube.com/@Chyrx01",
                        "subscribers": 684, "videos": 129},
            "instagram": {"handle": "@chyrx_01",
                          "url": "https://instagram.com/chyrx_01"},
            "kick": {"handle": "chyrx", "url": "https://kick.com/chyrx"},
        },
    }
    return snapshot


# ---------------------------------------------------------------- Supabase

def sb_request(method, path, body=None):
    url = f"{SUPABASE_URL}/rest/v1/{path}"
    headers = {
        "apikey": SUPABASE_KEY,
        "Authorization": f"Bearer {SUPABASE_KEY}",
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates",
    }
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, headers=headers,
                                 method=method)
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.status, resp.read().decode()


def push_to_supabase(snapshot):
    # players: one row per player, upsert on uuid
    rows = []
    for p in snapshot["players"]:
        rows.append({
            "uuid": p["uuid"], "name": p["name"], "online": p["online"],
            "rank": p["rank"], "group_name": p["group"],
            "balance": p["balance"], "playtime_ticks": p["playtimeTicks"],
            "playtime_formatted": p["playtimeFormatted"],
            "kills": p["kills"], "deaths": p["deaths"],
            "quest_points": p["questPoints"],
            "quests_completed": p["questsCompleted"], "clan": p["clan"],
            "op": p["op"], "banned": p["banned"], "muted": p["muted"],
            "last_seen": p["lastSeen"], "location": p["location"],
            "inventory": p["inventory"], "armor": p["armor"],
            "ender_chest": p["enderChest"],
            "updated_at": datetime.now(timezone.utc).isoformat(),
        })
    status, _ = sb_request(
        "POST", "players?on_conflict=uuid", rows)
    log(f"Supabase players upsert: HTTP {status} ({len(rows)} rows)")

    s = snapshot["server"]
    row = {"id": 1, "online": s["online"], "tps": s["tps"],
           "players_online": s["playersOnline"],
           "max_players": s["maxPlayers"], "uptime": s["uptime"],
           "version": s["version"], "motd": s["motd"],
           "plugins": s["plugins"], "seed": s.get("seed", ""),
           "updated_at": datetime.now(timezone.utc).isoformat()}
    try:
        status, _ = sb_request("POST", "server_status?on_conflict=id", [row])
    except urllib.error.HTTPError as exc:
        # The `seed` column was added to schema.sql on 2026-12-11; until
        # that ALTER TABLE is run on the live DB, PostgREST rejects the
        # upsert (PGRST204: could not find the 'seed' column). Retry
        # without the seed so the sync keeps working — the panel falls
        # back to the verified constant in the meantime.
        body = ""
        if exc.code == 400:
            try:
                body = exc.read().decode()[:300]
            except Exception:  # noqa: BLE001
                body = ""
        if "seed" in body:
            log("server_status.seed column missing on live DB — retrying "
                "without seed (run the ALTER TABLE in schema.sql)")
            row.pop("seed", None)
            status, _ = sb_request("POST", "server_status?on_conflict=id", [row])
        else:
            if body:
                log(f"server_status upsert failed: HTTP {exc.code} {body}")
            raise
    log(f"Supabase server_status upsert: HTTP {status}")

    # server_logs: last 300 lines of latest.log (single row id = 1).
    # This upsert must NEVER break the sync: the table is created by
    # supabase/schema.sql, and until that SQL is run on the live DB
    # PostgREST 400s (table/column not found). Log a warning and carry
    # on — players/server_status above already succeeded.
    log_lines = read_log_tail(300)
    log_row = {"id": 1, "lines": "\n".join(log_lines),
               "line_count": len(log_lines),
               "updated_at": datetime.now(timezone.utc).isoformat()}
    try:
        status, _ = sb_request("POST", "server_logs?on_conflict=id", [log_row])
        log(f"Supabase server_logs upsert: HTTP {status} "
            f"({len(log_lines)} lines)")
    except urllib.error.HTTPError as exc:
        body = ""
        try:
            body = exc.read().decode()[:200]
        except Exception:  # noqa: BLE001
            body = ""
        log("server_logs upsert skipped — table not on live DB yet "
            "(run the server_logs block in supabase/schema.sql): "
            f"HTTP {exc.code} {body}")
    except Exception as exc:  # noqa: BLE001
        log(f"server_logs upsert failed (non-fatal): {exc}")

    # staff logs: new ChyrxStaffLog lines -> audit_log (Staff Logs page).
    push_staff_logs()


STAFF_LOG_PATH = MC / "plugins" / "ChyrxStaffLog" / "staff-logs.jsonl"
STAFF_LOG_STATE = ADMIN_DIR / "staff-log-state.json"


def push_staff_logs():
    """Ship new ChyrxStaffLog lines to Supabase audit_log.

    The plugin appends one JSON object per staff action to
    plugins/ChyrxStaffLog/staff-logs.jsonl. We track a byte offset in
    admin-panel/staff-log-state.json and insert unseen lines as
    audit_log rows (action='staff_log', details=the entry). The offset
    only advances after a successful insert, so a failed run retries
    the same lines next sync instead of losing them. Non-fatal: any
    failure logs a warning and the rest of the sync carries on.
    """
    try:
        if not STAFF_LOG_PATH.exists():
            return
        size = STAFF_LOG_PATH.stat().st_size
        offset = 0
        try:
            offset = int(json.loads(STAFF_LOG_STATE.read_text()).get("offset", 0))
        except Exception:  # noqa: BLE001 - missing/corrupt state = start over
            offset = 0
        if offset > size:  # log file rotated/truncated
            offset = 0
        if offset == size:
            return
        with open(STAFF_LOG_PATH, "rb") as fh:
            fh.seek(offset)
            chunk = fh.read()
        # Only consume complete lines; a partial last line (plugin
        # mid-write) is left for the next run.
        last_nl = chunk.rfind(b"\n")
        if last_nl < 0:
            return
        chunk = chunk[:last_nl + 1]
        rows = []
        for line in chunk.decode("utf-8", "replace").splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                entry = json.loads(line)
            except ValueError:
                continue
            if not isinstance(entry, dict) or not entry.get("action"):
                continue
            row = {"action": "staff_log", "details": entry}
            ts = entry.get("ts")
            if isinstance(ts, (int, float)) and ts > 0:
                row["created_at"] = datetime.fromtimestamp(
                    ts / 1000, tz=timezone.utc).isoformat()
            rows.append(row)
            if len(rows) >= 500:
                break
        if rows:
            status, _ = sb_request("POST", "audit_log", rows)
            log(f"Supabase staff_log insert: HTTP {status} ({len(rows)} rows)")
        # Advance past exactly the bytes we consumed. When the 500-row
        # cap cut the batch short, recompute consumed bytes from the
        # lines we actually inserted.
        if len(rows) >= 500:
            consumed = 0
            count = 0
            for raw_line in chunk.splitlines(keepends=True):
                consumed += len(raw_line)
                try:
                    parsed = json.loads(raw_line.decode("utf-8", "replace"))
                    if isinstance(parsed, dict) and parsed.get("action"):
                        count += 1
                except ValueError:
                    pass
                if count >= 500:
                    break
            new_offset = offset + consumed
        else:
            new_offset = offset + len(chunk)
        STAFF_LOG_STATE.write_text(json.dumps({"offset": new_offset}))
    except Exception as exc:  # noqa: BLE001 - never break the sync
        log(f"staff_log push failed (non-fatal): {exc}")


def acquire_lock():
    """Non-blocking exclusive lock for this run. Returns the open fd to
    hold until process exit, None when another sync is still running, or
    -1 when the lock file itself is unavailable (proceed without a lock)."""
    try:
        fd = os.open(LOCK_PATH, os.O_RDWR | os.O_CREAT, 0o644)
    except OSError as exc:
        log(f"lock file unavailable ({exc}) — proceeding without lock")
        return -1
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        os.close(fd)
        return None
    return fd


def main():
    ADMIN_DIR.mkdir(parents=True, exist_ok=True)
    lock_fd = acquire_lock()
    if lock_fd is None:
        log("Previous sync still running — skipping this run (lock held).")
        return
    snapshot = build_snapshot()
    SNAPSHOT_PATH.write_text(json.dumps(snapshot, indent=2))
    log(f"Snapshot written: {SNAPSHOT_PATH} "
        f"({len(snapshot['players'])} players, "
        f"{snapshot['server']['playersOnline']} online, "
        f"TPS {snapshot['server']['tps']})")
    if SUPABASE_URL and SUPABASE_KEY:
        try:
            push_to_supabase(snapshot)
            log("Live Supabase push: DONE")
            try:
                import shop_panel
                rows, meta = shop_panel.catalog()
                sb_request("POST", "shop_items?on_conflict=id", rows)
                sb_request("POST", "shop_meta?on_conflict=id", [meta])
                log(f"Shop catalog push: {len(rows)} items, {meta['tx_count']} tx")
            except Exception as exc:  # noqa: BLE001
                log(f"Shop catalog push failed (non-fatal): {exc}")
        except urllib.error.HTTPError as exc:
            log(f"Live Supabase push FAILED: HTTP {exc.code} "
                f"{exc.read().decode()[:300]}")
            raise SystemExit(1)
        except Exception as exc:  # noqa: BLE001
            log(f"Live Supabase push FAILED: {exc}")
            raise SystemExit(1)
    else:
        log("DRY-RUN mode: SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY not set, "
            "no live push (snapshot.json only).")


if __name__ == "__main__":
    main()
