#!/usr/bin/env python3
"""Shop Prices panel bridge (2026-12-22).

- catalog(): parse EconomyShopGUI shops/**/*.yml (live buy/sell prices)
  plus transactions.db buy/sell counts -> rows for public.shop_items.
- apply_action(item_id, action): edit the real shop yml in place.
  out_of_stock -> buy: -1 ; sell_off -> sell: -1. The previous price is
  kept in shop-overrides.json so in_stock / sell_on restores it exactly.
  The 2-hour fluctuation script's regex only matches positive numbers,
  so -1 values survive fluctuation untouched. Caller runs `sreload`.
"""
import collections
import datetime
import glob
import json
import os
import re
import sqlite3

MC = os.environ.get("MC_DIR", "/opt/minecraft")
SHOPS = os.path.join(MC, "plugins/EconomyShopGUI/shops")
TX_DB = os.path.join(MC, "plugins/EconomyShopGUI/transactions/transactions.db")
OVERRIDES = os.path.join(MC, "admin-panel/shop-overrides.json")
ITEM_RE = re.compile(r"^      ([A-Za-z0-9_\-\.]+):\s*$")


def _parse_file(path):
    items, cur = [], None
    for line in open(path):
        m = ITEM_RE.match(line)
        if m:
            cur = {"item_key": m.group(1)}
            items.append(cur)
            continue
        if cur is not None:
            for k in ("material", "buy", "sell"):
                m = re.match(r"^\s+" + k + r":\s*(.+)$", line)
                if m and k not in cur:
                    cur[k] = m.group(1).strip().strip("'\"")
    return [i for i in items if "material" in i]


def _stats():
    agg = collections.defaultdict(lambda: {"BUY": 0, "SELL": 0})
    dates, count = [], 0
    if not os.path.exists(TX_DB):
        return agg, count, None, None
    con = sqlite3.connect(f"file:{TX_DB}?mode=ro", uri=True)
    tables = [r[0] for r in con.execute(
        "select name from sqlite_master where type='table'")]
    for tbl in tables:
        if tbl.startswith("SINGLE"):
            for date, item, amount, action in con.execute(
                    f"select date,item,amount,action from {tbl}"):
                agg[item.split(".items.")[-1]][action] += amount
                dates.append(date); count += 1
        elif tbl.startswith("MULTIPLE"):
            for date, items, amount, action in con.execute(
                    f"select date,items,amount,action from {tbl}"):
                for it in json.loads(items):
                    agg[it["itemPath"].split(".items.")[-1]][action] += it["amount"]
                dates.append(date); count += 1
    iso = lambda ms: datetime.datetime.fromtimestamp(
        ms / 1000, datetime.timezone.utc).isoformat() if ms else None
    return agg, count, iso(min(dates)) if dates else None, \
        iso(max(dates)) if dates else None


def catalog():
    agg, tx_count, tx_from, tx_to = _stats()
    rows = []
    for path in sorted(glob.glob(SHOPS + "/**/*.yml", recursive=True)):
        rel = os.path.relpath(path, SHOPS)
        for i in _parse_file(path):
            def num(k):
                try:
                    return float(i[k])
                except (KeyError, ValueError):
                    return None
            st = agg.get(i["item_key"], {"BUY": 0, "SELL": 0})
            rows.append({
                "id": f"{rel}|{i['item_key']}", "file": rel,
                "item_key": i["item_key"], "material": i.get("material"),
                "buy_price": num("buy"), "sell_price": num("sell"),
                "bought_count": st["BUY"], "sold_count": st["SELL"],
                "updated_at": datetime.datetime.now(
                    datetime.timezone.utc).isoformat(),
            })
    meta = {"id": 1, "tx_count": tx_count, "tx_from": tx_from,
            "tx_to": tx_to,
            "synced_at": datetime.datetime.now(
                datetime.timezone.utc).isoformat()}
    return rows, meta


def _load_overrides():
    try:
        return json.load(open(OVERRIDES))
    except Exception:
        return {}


def apply_action(item_id, action):
    """Edit the shop yml; returns a human-readable result string."""
    rel, key = item_id.rsplit("|", 1)
    path = os.path.join(SHOPS, rel)
    if not os.path.isfile(path) or ".." in rel:
        raise ValueError(f"unknown shop file {rel}")
    field = "buy" if action in ("out_of_stock", "in_stock") else "sell"
    disabling = action in ("out_of_stock", "sell_off")
    overrides = _load_overrides()
    lines = open(path).read().split("\n")
    cur, done, old = None, False, None
    for idx, line in enumerate(lines):
        m = ITEM_RE.match(line)
        if m:
            cur = m.group(1)
            continue
        if cur == key:
            m = re.match(r"^(\s*)" + field + r":\s*(-?[\d\.]+)(.*)$", line)
            if m:
                old = float(m.group(2))
                if disabling:
                    if old >= 0:
                        overrides.setdefault(item_id, {})[field] = old
                    new = "-1"
                else:
                    saved = overrides.get(item_id, {}).pop(field, None)
                    if saved is None:
                        raise ValueError(
                            f"no saved {field} price for {key}; set it manually")
                    new = str(int(saved)) if saved == int(saved) else str(saved)
                lines[idx] = f"{m.group(1)}{field}: {new}{m.group(3)}"
                done = True
                break
    if not done:
        raise ValueError(f"{field} line not found for {key} in {rel}")
    with open(path + ".bak-shop-panel", "w") as fh:
        fh.write("\n".join(open(path).read().split("\n")))
    with open(path, "w") as fh:
        fh.write("\n".join(lines))
    os.makedirs(os.path.dirname(OVERRIDES), exist_ok=True)
    with open(OVERRIDES, "w") as fh:
        json.dump(overrides, fh, indent=1)
    return f"{key} {field}: {old} -> {'-1 (disabled)' if disabling else 'restored'}"
