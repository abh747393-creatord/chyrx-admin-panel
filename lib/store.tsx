// Data store: loads panel data from Supabase when configured, otherwise
// from public/demo-data.json (inline SAMPLE_DATA as final fallback).
// Admin actions + console commands write to Supabase in live mode; in demo
// mode they are applied to local state only and clearly labelled QUEUED.
"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getSupabase, isSupabaseConfigured } from "./supabase";
import { useAuth } from "./auth";
import { SAMPLE_DATA } from "./sample-data";
import type { AdminActionType, PanelAccount, PanelData, Player, Role, ServerActionType, ServerLogs, SessionUser } from "./types";
import { isOwnerRole } from "./types";
import { showToast } from "./toast";

const OVERRIDES_KEY = "chyrx-demo-overrides";
const CONSOLE_HISTORY_KEY = "chyrx-console-history";
const DEMO_ROLES_KEY = "chyrx-demo-roles";

/** Demo-mode panel-role overrides (owner-only, localStorage) — the demo
 * has no real profiles table, so role changes are kept local and clearly
 * labelled as demo. The demo Owner themself can never be changed. */
function loadDemoRoles(): Record<string, Role> {
  try {
    return JSON.parse(localStorage.getItem(DEMO_ROLES_KEY) ?? "{}") as Record<string, Role>;
  } catch {
    return {};
  }
}

function saveDemoRoles(r: Record<string, Role>) {
  localStorage.setItem(DEMO_ROLES_KEY, JSON.stringify(r));
}

export interface ConsoleEntry {
  /** Supabase console_commands row id (live mode) — lets Realtime update
   * this entry in place when the relay finishes the command. */
  id?: string;
  command: string;
  output: string;
  at: string;
  status: "done" | "queued" | "blocked";
}

interface StoreCtx {
  data: PanelData | null;
  loading: boolean;
  refresh: () => Promise<void>;
  submitAdminAction: (
    user: SessionUser,
    target: Player,
    action: AdminActionType,
    details: Record<string, unknown>,
  ) => Promise<void>;
  sendConsoleCommand: (user: SessionUser, command: string) => Promise<ConsoleEntry>;
  /** Owner-only: grant/revoke admin panel access for an existing panel
   * account (updates their `profiles.role`; role 'player' = login
   * blocked). The target is identified by `accountId` (the profiles row
   * id) when given, otherwise by Minecraft UUID. Enforced server-side by
   * RLS + the role-guard trigger. */
  setPanelRole: (user: SessionUser, target: { uuid: string; name: string; accountId?: string }, role: "admin" | "player") => Promise<void>;
  /** Owner-only: create a NEW admin account (Minecraft username +
   * password) via POST /api/admin/create-admin. Returns an error string
   * or null on success. */
  createAdminAccount: (user: SessionUser, username: string, password: string) => Promise<string | null>;
  /** Admin-only: server power (Stop / Restart / Start). Queues a
   * server_* admin_action for the relay (systemctl) — never a typed
   * console command, so the `stop`/`restart` blocklist is not bypassed. */
  submitServerAction: (user: SessionUser, action: ServerActionType) => Promise<void>;
  /** Admin-only: set the Night Market item + price via a nightmarket_set
   * admin_action for the relay (console: nightmarket set <ITEM> <price>). */
  submitNightMarket: (user: SessionUser, item: string, price: number) => Promise<void>;
  /** Admin-only: random Night Market item + price via nightmarket_random. */
  submitNightMarketRandom: (user: SessionUser) => Promise<void>;
  /** Admin-only: Night Market open hours via nightmarket_time. */
  submitNightMarketTime: (user: SessionUser, startHour: number, endHour: number) => Promise<void>;
  /** Admin-only: Night Merchant on/off via nightmarket_toggle
   * (console: nightmarket on|off). Off removes the NPC and closes
   * selling; the state is saved in the plugin config. */
  submitNightMarketToggle: (user: SessionUser, enabled: boolean) => Promise<void>;
  consoleHistory: ConsoleEntry[];
}

const Ctx = createContext<StoreCtx | null>(null);

/** Map a Supabase `players` row to the Player type. */
const ROMAN_NUMERALS = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

/**
 * Enchantments arrive as strings in demo data ("Sharpness V") but the VPS
 * sync used to write objects ({"id": "minecraft:sharpness", "lvl": 5}).
 * Normalise both shapes to display strings so the inventory grid never
 * renders "[object Object]".
 */
function formatEnchantment(raw: unknown): string {
  if (typeof raw === "string") return raw;
  if (raw && typeof raw === "object") {
    const o = raw as Record<string, unknown>;
    const id = String(o.id ?? "");
    const name = id.split(":", 1).pop() ?? "";
    const titled = name.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    const lvl = Number(o.lvl ?? o.level ?? 1);
    const numeral = ROMAN_NUMERALS[lvl] ?? String(lvl);
    return `${titled} ${numeral}`.trim();
  }
  return String(raw ?? "");
}

/**
 * Flatten a Minecraft text component to plain text. Handles the shapes
 * that reach the panel:
 *  - plain string ("Diamond Sword")
 *  - JSON text component string ('{"text":"CHYRX ","extra":[{"text":"Arena Gear"}]}')
 *  - raw NBT repr written by older VPS syncs, e.g.
 *    "Compound({'extra':[Compound({'color':'#4FC3FF','text':'CHYRX '}),...]})"
 *    — every 'text' part is joined in order so the real custom name
 *    ("CHYRX Arena Gear — Tier 1 Iron") shows instead of raw NBT.
 *  - already-parsed component objects/arrays.
 * Returns "" when nothing readable is found.
 */
function flattenTextComponent(raw: unknown): string {
  if (raw == null) return "";
  if (typeof raw === "string") {
    // Do not trim the value itself: parts like "CHYRX " carry a
    // meaningful trailing space. Callers trim the joined result.
    const text = raw.trim();
    if (!text) return "";
    if (text.startsWith("{") || text.startsWith("[")) {
      try {
        return flattenTextComponent(JSON.parse(text));
      } catch {
        // Not JSON — fall through to the NBT-repr handling below.
      }
    }
    if (text.includes("Compound(") || text.includes("'text'") || text.includes('"text"')) {
      const parts: string[] = [];
      const pattern = /'text'\s*:\s*'((?:\\.|[^'\\])*)'|"text"\s*:\s*"((?:\\.|[^"\\])*)"/g;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(text)) !== null) {
        const part = (match[1] ?? match[2] ?? "")
          .replace(/\\'/g, "'")
          .replace(/\\"/g, '"')
          .replace(/\\\\/g, "\\");
        parts.push(part);
      }
      if (parts.length) return parts.join("");
      return "";
    }
    return raw;
  }
  if (Array.isArray(raw)) return raw.map(flattenTextComponent).join("");
  if (typeof raw === "object") {
    const o = raw as Record<string, unknown>;
    const own = typeof o.text === "string" ? o.text : "";
    const extra = Array.isArray(o.extra) ? o.extra.map(flattenTextComponent).join("") : "";
    return own + extra;
  }
  return "";
}

/** Display name for an inventory item: parsed custom name, else the
 * humanised item id — never raw NBT/JSON. */
function itemDisplayName(rawName: unknown, id: string): string {
  const parsed = flattenTextComponent(rawName).trim();
  if (parsed) return parsed;
  const base = id.replace(/^minecraft:/, "").replace(/_/g, " ").trim();
  return base ? base.replace(/\b\w/g, (c) => c.toUpperCase()) : "Item";
}

function normalizeItems(items: unknown): Player["inventory"] {
  if (!Array.isArray(items)) return [];
  return (items as Record<string, unknown>[]).map((i) => {
    const id = String(i.id ?? "");
    return {
      slot: Number(i.slot ?? 0),
      id,
      count: Number(i.count ?? 1),
      name: itemDisplayName(i.name ?? i.id ?? "", id),
      enchantments: Array.isArray(i.enchantments) ? i.enchantments.map(formatEnchantment) : [],
    };
  });
}

function mapPlayerRow(row: Record<string, unknown>): Player {
  const loc = (row.location as Player["location"] | null) ?? { world: "world", x: 0, y: 0, z: 0 };
  return {
    uuid: String(row.uuid),
    name: String(row.name ?? ""),
    online: Boolean(row.online),
    rank: String(row.rank ?? "Default"),
    group: String(row.group_name ?? "default"),
    balance: Number(row.balance ?? 0),
    playtimeTicks: Number(row.playtime_ticks ?? 0),
    playtimeFormatted: String(row.playtime_formatted ?? ""),
    kills: Number(row.kills ?? 0),
    deaths: Number(row.deaths ?? 0),
    questPoints: Number(row.quest_points ?? 0),
    questsCompleted: (row.quests_completed as string[] | null) ?? [],
    clan: (row.clan as string | null) ?? null,
    op: Boolean(row.op),
    banned: Boolean(row.banned),
    muted: Boolean(row.muted),
    lastSeen: String(row.last_seen ?? ""),
    location: loc,
    inventory: normalizeItems(row.inventory),
    armor: normalizeItems(row.armor),
    enderChest: normalizeItems(row.ender_chest),
  };
}

function loadOverrides(): Record<string, Partial<Player>> {
  try {
    return JSON.parse(localStorage.getItem(OVERRIDES_KEY) ?? "{}") as Record<string, Partial<Player>>;
  } catch {
    return {};
  }
}

function saveOverrides(o: Record<string, Partial<Player>>) {
  localStorage.setItem(OVERRIDES_KEY, JSON.stringify(o));
}

/** Offline placeholder server row — shown in live mode when the
 * server_status row is missing, so demo values are never passed off as live. */
const OFFLINE_SERVER: PanelData["server"] = {
  name: "Nexora",
  motd: "Live data unavailable — the VPS sync has not reported yet.",
  version: "Purpur 26.3",
  java: "80.225.200.239:25565",
  bedrock: "80.225.200.239:19132",
  online: false,
  tps: [0, 0, 0],
  playersOnline: 0,
  maxPlayers: 100,
  uptime: "",
  plugins: [],
  lastSync: "",
};

/** Map a Supabase `server_status` row to the panel's ServerInfo shape. */
function mapServerRow(s: Record<string, unknown> | null, players: Player[]): PanelData["server"] {
  if (!s) return OFFLINE_SERVER;
  return {
    name: "Nexora",
    motd: String(s.motd ?? ""),
    version: String(s.version ?? "Purpur 26.3"),
    java: "80.225.200.239:25565",
    bedrock: "80.225.200.239:19132",
    online: Boolean(s.online),
    tps: (s.tps as number[] | null) ?? [20, 20, 20],
    playersOnline: Number(s.players_online ?? players.filter((p) => p.online).length),
    maxPlayers: Number(s.max_players ?? 100),
    uptime: String(s.uptime ?? ""),
    plugins: (s.plugins as PanelData["server"]["plugins"] | null) ?? [],
    lastSync: String(s.updated_at ?? ""),
  };
}
/** Map a Supabase `server_logs` row to the panel's ServerLogs shape.
 * Null when there is no row yet (the VPS sync has not written) — the
 * /logs page shows an honest empty state then, never fake lines. A
 * failed query is also null: the logs read must never break the
 * players/server_status load. */
function mapServerLogsRow(row: Record<string, unknown> | null): ServerLogs | null {
  if (!row) return null;
  const raw = String(row.lines ?? "");
  return {
    lines: raw ? raw.split("\n") : [],
    lineCount: Number(row.line_count ?? 0),
    updatedAt: String(row.updated_at ?? ""),
  };
}

function applyActionToPlayer(p: Player, action: AdminActionType, details: Record<string, unknown>): Player {
  const next = { ...p };
  switch (action) {
    case "set_balance":
      next.balance = Number(details.value);
      break;
    case "give_balance":
      next.balance = p.balance + Number(details.value);
      break;
    case "take_balance":
      next.balance = Math.max(0, p.balance - Number(details.value));
      break;
    case "set_rank":
      next.group = String(details.value);
      next.rank = String(details.label ?? details.value);
      break;
    case "set_playtime":
      next.playtimeTicks = Number(details.value);
      next.playtimeFormatted = String(details.label ?? `${Number(details.value) / 72000}h`);
      break;
    case "set_kills":
      next.kills = Number(details.value);
      break;
    case "set_quest_points":
      next.questPoints = Number(details.value);
      break;
    case "set_clan":
      next.clan = details.value ? String(details.value) : null;
      break;
    case "toggle_op":
      next.op = Boolean(details.value);
      break;
    case "kick":
      next.online = false;
      break;
    case "ban":
      next.banned = true;
      next.online = false;
      break;
    case "unban":
      next.banned = false;
      break;
    case "mute":
      next.muted = true;
      break;
    case "unmute":
      next.muted = false;
      break;
    case "give_item": {
      const item = {
        slot: 0,
        id: String(details.itemId),
        count: Number(details.count),
        name: String(details.itemId).replace("minecraft:", "").replace(/_/g, " "),
        enchantments: [] as string[],
      };
      // Put in first empty inventory slot.
      const used = new Set(p.inventory.map((i) => i.slot));
      let slot = 0;
      while (used.has(slot) && slot < 36) slot += 1;
      item.slot = slot;
      next.inventory = [...p.inventory, item];
      break;
    }
    case "remove_item": {
      // Remove the stack at the given slot (falls back to matching item id).
      const slot = Number(details.slot);
      next.inventory = p.inventory.filter((i) =>
        Number.isNaN(slot) ? i.id !== String(details.itemId) : i.slot !== slot,
      );
      break;
    }
    case "clear_inventory":
      next.inventory = [];
      break;
    case "heal":
    case "feed":
      // No health/hunger state in demo data — nothing to change locally.
      break;
  }
  return next;
}

/** Translate a panel admin action into the VPS relay's contract
 * (vps/console-relay.py `action_to_command`). Panel names use `set_*` /
 * `toggle_op` / `{value}` details; the relay expects `balance_set` /
 * `rank_set` / `op` / `deop` and `{amount}` / `{group}` / `{item}` details. */
function toRelayAction(
  action: AdminActionType,
  details: Record<string, unknown>,
): { action: string; details: Record<string, unknown> } {
  switch (action) {
    case "set_balance":
      return { action: "balance_set", details: { amount: details.value, reason: details.reason } };
    case "give_balance":
      return { action: "balance_give", details: { amount: details.value, reason: details.reason } };
    case "take_balance":
      return { action: "balance_take", details: { amount: details.value, reason: details.reason } };
    case "set_rank":
      return { action: "rank_set", details: { group: details.value } };
    case "set_quest_points":
      return { action: "set_quest_points", details: { amount: details.value } };
    case "toggle_op":
      return { action: details.value ? "op" : "deop", details: {} };
    case "give_item":
      return { action: "give_item", details: { item: details.itemId, count: details.count, message: details.message } };
    case "remove_item":
      return { action: "remove_item", details: { item: details.itemId, count: details.count } };
    case "clear_inventory":
      return { action: "clear_inventory", details: {} };
    case "heal":
      return { action: "heal", details: {} };
    case "feed":
      return { action: "feed", details: {} };
    case "temp_ban":
    case "temp_mute":
    case "warn":
    case "freeze":
    case "unfreeze":
    case "jail":
    case "unjail":
    case "teleport":
    case "gamemode":
    case "kit_reset":
    case "quest_reset":
    case "remove_ender_item":
    case "rank_temp":
    case "potion_effect":
    case "clear_effects":
    case "alt_check":
      // Relay action names match the panel names; details pass through
      // (duration/reason/mode/effect/… — the relay validates them).
      return { action, details };
    default:
      // kick, ban, unban, mute, unmute already match; set_playtime,
      // set_kills, set_clan pass through and the relay marks them failed
      // with a clear "unsupported" message — but the panel disables those
      // controls, so they should never reach the relay from the UI.
      return { action, details };
  }
}

/** After queueing an admin action, watch its row in the background and
 * toast the relay's verdict when it lands (done/failed + result text).
 * Fire-and-forget: the caller returns after the insert so the UI unblocks
 * immediately; the outcome toast arrives a few seconds later. Without
 * this, an action that fails in the relay (e.g. player offline) would
 * look silently queued forever. */
async function pollAdminActionResult(
  actionId: string,
  action: string,
  targetName: string,
): Promise<void> {
  const sb = getSupabase();
  if (!sb) return;
  for (let i = 0; i < 30; i += 1) {
    await new Promise((r) => setTimeout(r, 2000));
    const { data: row } = await sb
      .from("admin_actions")
      .select("status, result")
      .eq("id", actionId)
      .maybeSingle();
    if (!row) continue;
    const result = String((row as { result?: unknown }).result ?? "").trim();
    const snippet = result.length > 160 ? `${result.slice(0, 160)}…` : result;
    if (row.status === "done") {
      showToast(`✓ ${action} on ${targetName} applied${snippet ? `: ${snippet}` : ""}.`, "success");
      return;
    }
    if (row.status === "failed") {
      showToast(`✗ ${action} on ${targetName} failed: ${snippet || "relay reported failure."}`, "warn");
      return;
    }
  }
  showToast(`Still queued after 60s: ${action} on ${targetName} — check the VPS relay is running.`, "warn");
}

const DANGEROUS = ["stop", "restart", "reload", "kill", "op", "deop", "ban", "pardon", "whitelist", "save-off", "execute", "seed"];

function simulateConsole(command: string, data: PanelData | null): string {
  const [head, ...rest] = command.trim().split(/\s+/);
  const arg = rest.join(" ");
  switch (head.toLowerCase()) {
    case "list": {
      const online = (data?.players ?? []).filter((p) => p.online);
      return `There are ${online.length} of a max of ${data?.server.maxPlayers ?? 100} players online: ${online.map((p) => p.name).join(", ") || "none"}`;
    }
    case "tps": {
      const t = data?.server.tps ?? [20, 20, 20];
      return `TPS from last 1m, 5m, 15m: ${t.map((x) => x.toFixed(1)).join(", ")}`;
    }
    case "plugins": {
      const names = (data?.server.plugins ?? []).map((p) => p.name);
      return `Plugins (${names.length}): ${names.join(", ")}`;
    }
    case "version":
      return `This server is running Purpur version 26.3 (MC: 1.21.11) — ${data?.server.name ?? "Nexora"}`;
    case "say":
      return `[Server] ${arg || "(empty message)"}`;
    case "help":
      return "Safe demo commands: list, tps, plugins, version, say <msg>, help. Dangerous commands (stop, restart, op, ban, …) are blocked in the panel — use the VPS console for those.";
    default:
      return `Unknown command "${head}". Try: list, tps, plugins, version, say, help.`;
  }
}

/** Reconcile console history loaded from localStorage against Supabase.
 *
 * A "queued" entry whose row already finished (done/failed) is updated
 * in place with the real output; a "queued" entry older than 10 minutes
 * whose row is still queued (or unreachable) is marked expired so it
 * never sits "queued" for hours.
 *
 * Root cause of the stuck 11:20 "list" (2026-12-11): the Supabase row
 * actually completed in 11s, but the local entry was saved as "queued"
 * and never reconciled after the tab reloaded — Realtime only fires on
 * NEW changes, and the 60s send poll had already given up. Loading the
 * history now re-checks every queued row id against the live table.
 *
 * Hardening (2026-12-11, second pass): the first version still left the
 * 11:20 entry "queued" after reload. Its blind spots were (a) a queued
 * entry with NO row id was filtered out of the check entirely and could
 * never be resolved, and (b) a failed Supabase query returned the
 * entries untouched, so a transient failure left the stale entry on
 * screen forever. Both are fixed here: no-id queued entries are expired
 * outright (the live send flow always sets an id, so one can never be a
 * legitimate in-flight command), and a failed query now expires old
 * queued entries locally instead of returning them unchanged. The
 * authoritative fix is refreshConsoleHistoryFromSupabase, which renders
 * Recent Commands from the Supabase rows themselves on every load. */
const CONSOLE_STALE_MS = 10 * 60 * 1000;

async function reconcileConsoleHistory(entries: ConsoleEntry[]): Promise<ConsoleEntry[]> {
  const now = Date.now();
  const expire = (e: ConsoleEntry): ConsoleEntry => ({
    ...e,
    status: "blocked",
    output: "Expired — no result from the relay after 10 minutes. The command may still have run; check the server console.",
  });
  const isStale = (e: ConsoleEntry) => {
    const t = new Date(e.at).getTime();
    return Number.isNaN(t) || now - t > CONSOLE_STALE_MS;
  };
  // A queued entry with no row id can never be matched to a Supabase
  // row — expire it outright instead of leaving it "queued" forever.
  const withoutOrphans = entries.map((e) =>
    e.status === "queued" && !e.id ? expire(e) : e,
  );
  const queued = withoutOrphans.filter((e) => e.status === "queued" && e.id);
  if (queued.length === 0) return withoutOrphans;
  const sb = getSupabase();
  if (!sb) {
    // Demo mode (no Supabase): expire old queued entries locally.
    return withoutOrphans.map((e) =>
      e.status === "queued" && isStale(e) ? expire(e) : e,
    );
  }
  try {
    const ids = queued.map((e) => e.id as string);
    const { data: rows } = await sb
      .from("console_commands")
      .select("id, status, output, completed_at, created_at")
      .in("id", ids);
    const byId = new Map(
      ((rows as Record<string, unknown>[] | null) ?? []).map((r) => [String(r.id), r]),
    );
    return withoutOrphans.map((e) => {
      if (e.status !== "queued" || !e.id) return e;
      const row = byId.get(e.id);
      if (row) {
        const st = String(row.status ?? "");
        if (st === "done") {
          return { ...e, status: "done" as const, output: String(row.output ?? "(no output)"), at: String(row.completed_at ?? row.created_at ?? e.at) };
        }
        if (st === "failed") {
          return { ...e, status: "blocked" as const, output: String(row.output ?? "Relay reported failure."), at: String(row.completed_at ?? row.created_at ?? e.at) };
        }
      }
      // Still queued (or the row is gone): expire if older than 10 min.
      if (isStale(e)) return expire(e);
      return e;
    });
  } catch {
    // A failed lookup must not leave a hours-old "queued" entry on
    // screen: expire old queued entries locally; the next load (or the
    // Supabase-rows refresh) corrects the status from the live table.
    return withoutOrphans.map((e) =>
      e.status === "queued" && isStale(e) ? expire(e) : e,
    );
  }
}

/** Map a Supabase console_commands row to a history entry. DB status
 * "running" is an in-flight command, shown as "queued". */
function mapConsoleRow(row: Record<string, unknown>): ConsoleEntry {
  const status = String(row.status ?? "");
  return {
    id: String(row.id),
    command: String(row.command ?? ""),
    output: String(row.output ?? "(no output)"),
    at: String(row.completed_at ?? row.created_at ?? new Date().toISOString()),
    status: status === "done" ? "done" : status === "failed" ? "blocked" : "queued",
  };
}

export function DataProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<PanelData | null>(null);
  const [loading, setLoading] = useState(true);
  const [consoleHistory, setConsoleHistory] = useState<ConsoleEntry[]>([]);
  const dataRef = useRef<PanelData | null>(null);
  dataRef.current = data;
  // Auth state: DataProvider sits inside AuthProvider (see app/layout.tsx).
  // Live mode must not query Supabase before login — RLS denies the
  // `players` table to anonymous users, so an unauthenticated fetch only
  // produces a 403 and a confusing toast on the login page.
  const { user } = useAuth();

  /** Render Recent Commands from the Supabase rows themselves (2026-12-11,
   * second pass on the stuck 11:20 "list"): the row is the source of
   * truth for status/output, so a stale localStorage copy can never show
   * "queued" for a command that already finished. Runs on every live
   * load (including the 60s silent poll) and on mount. Local-only entries
   * (demo / blocked / dangerous-command entries, which never had a row)
   * are kept — they have no id. On any fetch failure the existing
   * history is left untouched. */
  const refreshConsoleHistoryFromSupabase = useCallback(async () => {
    if (!user) return;
    const sb = getSupabase();
    if (!sb) return;
    try {
      const { data: rows, error } = await sb
        .from("console_commands")
        .select("id, command, status, output, created_at, completed_at")
        .order("created_at", { ascending: false })
        .limit(30);
      if (error || !rows) return;
      const rowEntries = (rows as Record<string, unknown>[]).map(mapConsoleRow);
      setConsoleHistory((prev) => {
        const localOnly = prev.filter((e) => !e.id);
        const merged = [...rowEntries, ...localOnly].slice(0, 30);
        try {
          localStorage.setItem(CONSOLE_HISTORY_KEY, JSON.stringify(merged));
        } catch {
          // ignore
        }
        return merged;
      });
    } catch {
      // keep the existing (localStorage) history on failure
    }
  }, [user]);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      if (isSupabaseConfigured) {
        // Not signed in yet (e.g. on the login page): show an empty,
        // honest state and do NOT query Supabase — no error, no toast.
        // load() re-runs when `user` changes, so login triggers the fetch.
        if (!user) {
          setData({ server: OFFLINE_SERVER, players: [], social: SAMPLE_DATA.social, panelRoles: {}, panelAccounts: [], serverLogs: null });
          if (!silent) setLoading(false);
          return;
        }
        const sb = getSupabase();
        if (sb) {
          const [playersRes, serverRes, profilesRes, logsRes] = await Promise.all([
            sb.from("players").select("*").order("name"),
            sb.from("server_status").select("id, online, tps, players_online, max_players, uptime, version, motd, plugins, updated_at").eq("id", 1).maybeSingle(),
            // Panel roles (owner/admin/player) per Minecraft UUID + the
            // full accounts list for the Admins page. RLS lets the
            // owner/admin read all rows. A failure here must NOT break
            // the players load — roles just show as unknown.
            sb.from("profiles").select("id, minecraft_name, minecraft_uuid, role"),
            // Server logs (single row id = 1, last 300 lines of
            // latest.log, written by the VPS sync). A failure here —
            // e.g. the table not created on the live DB yet — must NOT
            // break the players load: the /logs page just shows an
            // honest empty state until the sync writes.
            sb.from("server_logs").select("*").eq("id", 1).maybeSingle(),
          ]);
          // RLS hides server_logs from non-admins (and the table may
          // not exist yet on the live DB) — either way this is null and
          // the page shows an empty state; it never blocks the load.
          const serverLogs = !logsRes.error && logsRes.data
            ? mapServerLogsRow(logsRes.data as Record<string, unknown>)
            : null;
          if (!playersRes.error && playersRes.data) {
            const players = (playersRes.data as Record<string, unknown>[]).map(mapPlayerRow);
            const s = serverRes.data as Record<string, unknown> | null;
            const panelRoles: Record<string, Role> = {};
            const panelAccounts: PanelAccount[] = [];
            if (!profilesRes.error && Array.isArray(profilesRes.data)) {
              for (const r of profilesRes.data as Record<string, unknown>[]) {
                const uuid = String(r.minecraft_uuid ?? "");
                const role = String(r.role ?? "");
                const accountRole: Role = role === "owner" ? "owner" : role === "admin" ? "admin" : "player";
                if (uuid && (role === "owner" || role === "admin" || role === "player")) {
                  panelRoles[uuid] = accountRole;
                }
                panelAccounts.push({
                  id: String(r.id ?? ""),
                  minecraftName: String(r.minecraft_name ?? ""),
                  minecraftUuid: uuid || null,
                  role: accountRole,
                });
              }
              panelAccounts.sort((a, b) => a.minecraftName.localeCompare(b.minecraftName));
            }
            setData({ server: mapServerRow(s, players), players, social: SAMPLE_DATA.social, panelRoles, panelAccounts, serverLogs });
            // Source of truth for Recent Commands: refresh the history
            // from the Supabase rows so a stale localStorage copy can
            // never show "queued" for a finished command.
            void refreshConsoleHistoryFromSupabase();
            if (!silent) setLoading(false);
            return;
          }
          // LIVE mode but the players query failed (e.g. RLS misconfigured,
          // table empty/missing) — NEVER fall through to demo data here:
          // sample players shown under a "Live (Supabase)" banner would be
          // mistaken for real players. Show an honest empty state instead.
          console.warn("Supabase players query failed:", playersRes.error?.message);
          if (!silent) showToast("Could not load live player data from Supabase — showing an empty list, not demo data.", "warn");
          const s = serverRes.data as Record<string, unknown> | null;
          setData({ server: mapServerRow(s, []), players: [], social: SAMPLE_DATA.social, panelRoles: {}, panelAccounts: [], serverLogs });
          if (!silent) setLoading(false);
          return;
        }
      }
      // Demo mode: fetch public/demo-data.json, fall back to inline sample.
      let demo: PanelData = SAMPLE_DATA;
      try {
        const res = await fetch("/demo-data.json", { cache: "no-store" });
        if (res.ok) demo = (await res.json()) as PanelData;
      } catch {
        // keep inline sample
      }
      const overrides = loadOverrides();
      const players = demo.players.map((p) => (overrides[p.uuid] ? { ...p, ...overrides[p.uuid] } : p));
      // Demo roles: RockyXreal is the demo Owner; any demo role change
      // (owner-only, localStorage) overrides it — the owner themself can
      // never be changed through the UI.
      const demoRoles = loadDemoRoles();
      const demoOwner = players.find((p) => p.name === "RockyXreal");
      const panelRoles: Record<string, Role> = {
        ...demoRoles,
        ...(demoOwner ? { [demoOwner.uuid]: "owner" as Role } : {}),
      };
      // Demo accounts list: every player with a panel role (owner + any
      // demo-added admins). Demo Add Admin only changes local roles.
      const panelAccounts: PanelAccount[] = players
        .filter((p) => panelRoles[p.uuid])
        .map((p) => ({
          id: p.uuid,
          minecraftName: p.name,
          minecraftUuid: p.uuid,
          role: panelRoles[p.uuid],
        }))
        .sort((a, b) => a.minecraftName.localeCompare(b.minecraftName));
      // Demo-only freshness: sample timestamps would otherwise look
      // like a broken live sync in local previews. The DEMO banner
      // remains visible, so this is never presented as live data.
      const demoNow = new Date();
      const demoLogLines = [
        `[${demoNow.toLocaleTimeString("en-GB")}] [Server thread/INFO]: [Nexora] Demo log preview — live mode shows the real latest.log here.`,
        `[${demoNow.toLocaleTimeString("en-GB")}] [Server thread/INFO]: Done (demo) — server status, TPS and players are sample data.`,
        `[${demoNow.toLocaleTimeString("en-GB")}] [Server thread/WARN]: Demo warning line for severity colour preview.`,
        `[${demoNow.toLocaleTimeString("en-GB")}] [Server thread/ERROR]: Demo error line for severity colour preview.`,
        `[${demoNow.toLocaleTimeString("en-GB")}] [Server thread/INFO]: RockyXreal joined the game`,
        `[${demoNow.toLocaleTimeString("en-GB")}] [Server thread/INFO]: ChyrX joined the game`,
      ];
      setData({
        ...demo,
        server: { ...demo.server, lastSync: demoNow.toISOString() },
        players,
        panelRoles,
        panelAccounts,
        serverLogs: { lines: demoLogLines, lineCount: demoLogLines.length, updatedAt: demoNow.toISOString() },
      });
    } finally {
      // Silent (Realtime-triggered) refetches must never flash the page's
      // loading state — they only refresh data that is already on screen.
      if (!silent) setLoading(false);
    }
  }, [user, refreshConsoleHistoryFromSupabase]);

  useEffect(() => {
    void load();
    try {
      const raw = localStorage.getItem(CONSOLE_HISTORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ConsoleEntry[];
        setConsoleHistory(parsed);
        // Reconcile stale "queued" entries against Supabase (a row that
        // already finished updates in place; one older than 10 min with
        // no result is marked expired) — see reconcileConsoleHistory.
        void reconcileConsoleHistory(parsed).then((next) => {
          if (JSON.stringify(next) !== JSON.stringify(parsed)) {
            setConsoleHistory(next);
            try {
              localStorage.setItem(CONSOLE_HISTORY_KEY, JSON.stringify(next));
            } catch {
              // ignore
            }
          }
        });
        // Authoritative refresh: replace the history with the Supabase
        // rows so the status shown is the row's real status.
        void refreshConsoleHistoryFromSupabase();
      }
    } catch {
      // ignore
    }
  }, [load, refreshConsoleHistoryFromSupabase]);

  // Push one console-history entry (used by the Realtime handler below
  // and by sendConsoleCommand). An entry carrying a Supabase row id
  // (live console command) replaces its earlier version in place — so a
  // "queued" entry becomes "done" instead of leaving a stale duplicate
  // in the list. Entries without an id (demo/blocked) are prepended.
  const pushHistory = useCallback((entry: ConsoleEntry) => {
    setConsoleHistory((prev) => {
      let next: ConsoleEntry[];
      if (entry.id && prev.some((e) => e.id === entry.id)) {
        next = prev.map((e) => (e.id === entry.id ? entry : e));
      } else {
        next = [entry, ...prev].slice(0, 30);
      }
      try {
        localStorage.setItem(CONSOLE_HISTORY_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  // Supabase Realtime: every table the panel reads is subscribed, so the
  // UI updates the moment the VPS sync / relay / panel writes new data —
  // no manual refresh. Tables must be in the `supabase_realtime`
  // publication (see supabase/schema.sql — run it on the live DB); until
  // then the channel simply receives no events and nothing breaks: the
  // initial fetch, the 30-second sync, 15-second poll and Refresh button still work,
  // and a failed/disconnected channel only logs a warning.
  const realtimeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!isSupabaseConfigured || !user) return;
    const sb = getSupabase();
    if (!sb) return;
    const scheduleRefresh = () => {
      if (realtimeTimer.current) clearTimeout(realtimeTimer.current);
      // Debounce: one sync writes several rows at once (8 players +
      // server_status) — coalesce them into a single silent refetch.
      realtimeTimer.current = setTimeout(() => void load(true), 500);
    };
    const channel = sb
      .channel("chyrx-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "players" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "server_status" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "server_logs" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "admin_actions" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "audit_log" }, scheduleRefresh)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "console_commands" },
        (payload: { new?: Record<string, unknown> }) => {
          // A console command finishing is shown instantly: update the
          // matching history entry in place (by row id) instead of
          // waiting for the send poll to notice it.
          const row = payload.new ?? {};
          const status = String(row.status ?? "");
          if ((status === "done" || status === "failed") && row.id) {
            pushHistory({
              id: String(row.id),
              command: String(row.command ?? ""),
              output: String(row.output ?? "(no output)"),
              at: String(row.completed_at ?? row.created_at ?? new Date().toISOString()),
              status: status === "done" ? "done" : "blocked",
            });
          }
          scheduleRefresh();
        },
      )
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") {
          console.warn("Supabase Realtime channel status:", status, "— live push off, fetch + Refresh still work.");
        }
      });
    return () => {
      if (realtimeTimer.current) clearTimeout(realtimeTimer.current);
      void sb.removeChannel(channel);
    };
  }, [user, load, pushHistory]);

  // Polling fallback: Realtime normally pushes updates the moment the
  // VPS sync/relay writes, but if the Realtime channel drops (network,
  // proxy), the panel would sit on stale data until a manual Refresh —
  // a leaderboard showing old playtime is exactly that symptom. A
  // silent refetch every 15s (sync runs every 30s) guarantees the
  // panel self-heals. Silent, so it never flashes the loading state.
  useEffect(() => {
    if (!isSupabaseConfigured || !user) return;
    const timer = setInterval(() => void load(true), 15000);
    return () => clearInterval(timer);
  }, [user, load]);

  const submitAdminAction = useCallback(
    async (user: SessionUser, target: Player, action: AdminActionType, details: Record<string, unknown>) => {
      const sb = getSupabase();
      if (sb) {
        // LIVE: queue the action for the VPS relay; never apply directly.
        // Translate the panel's action names/details into the relay's
        // contract (vps/console-relay.py `action_to_command`) — the relay
        // understands balance_set/balance_give/balance_take/rank_set/
        // set_quest_points/op/deop/kick/ban/unban/mute/unmute/give_item/
        // remove_item/clear_inventory/heal/feed. set_playtime, set_kills
        // and set_clan have no in-game command; the panel disables those
        // controls so they never reach the relay from the UI.
        const relay = toRelayAction(action, details);
        const { data: inserted, error } = await sb
          .from("admin_actions")
          .insert({
            target_uuid: target.uuid,
            target_name: target.name,
            action: relay.action,
            details: { ...relay.details, issued_by_name: user.name },
            issued_by: user.id,
            status: "queued",
          })
          .select("id")
          .single();
        if (error || !inserted) throw new Error(error?.message ?? "insert failed");
        showToast(`Queued: ${action} on ${target.name} — the VPS relay will apply it.`, "success");
        // Watch the row in the background and toast the relay's verdict
        // (done/failed) when it lands — see pollAdminActionResult.
        void pollAdminActionResult((inserted as { id: string }).id, action, target.name);
        return;
      }
      // DEMO: apply locally so the panel reflects the change, and label it queued.
      const overrides = loadOverrides();
      const current = dataRef.current?.players.find((p) => p.uuid === target.uuid) ?? target;
      const updated = applyActionToPlayer(current, action, details);
      overrides[target.uuid] = updated;
      saveOverrides(overrides);
      setData((prev) => (prev ? { ...prev, players: prev.players.map((p) => (p.uuid === target.uuid ? updated : p)) } : prev));
      showToast(`Queued — will apply when the VPS relay is connected (demo: applied locally).`, "warn");
    },
    [],
  );

  const sendConsoleCommand = useCallback(
    async (user: SessionUser, command: string): Promise<ConsoleEntry> => {
      // Strip a leading "/" (Minecraft-style) before the dangerous check
      // AND before sending: "/ban" must not bypass the block, and the
      // server console takes commands without a slash.
      const trimmed = command.trim().replace(/^\//, "");
      const head = trimmed.split(/\s+/)[0]?.toLowerCase() ?? "";
      if (DANGEROUS.includes(head)) {
        const entry: ConsoleEntry = {
          command: trimmed,
          output: `⛔ Blocked: "${head}" is a dangerous command. The panel never sends it — use the VPS console directly if you really need it.`,
          at: new Date().toISOString(),
          status: "blocked",
        };
        pushHistory(entry);
        return entry;
      }
      const sb = getSupabase();
      if (sb) {
        // LIVE: insert + poll for the relay to complete it.
        const { data: inserted, error } = await sb
          .from("console_commands")
          .insert({ command: trimmed, issued_by: user.id, issued_by_name: user.name, status: "queued" })
          .select("id")
          .single();
        if (error || !inserted) {
          const entry: ConsoleEntry = { command: trimmed, output: `Failed to queue command: ${error?.message ?? "unknown error"}`, at: new Date().toISOString(), status: "blocked" };
          pushHistory(entry);
          return entry;
        }
        const queued: ConsoleEntry = { id: (inserted as { id: string }).id, command: trimmed, output: "Queued — waiting for the VPS relay…", at: new Date().toISOString(), status: "queued" };
        pushHistory(queued);
        // Poll every 1s (up to ~60s) for the relay's output. The Realtime
        // subscription usually updates the entry first (the moment the
        // relay writes it); this poll is the fallback when Realtime is
        // unavailable. pushHistory replaces by id, so no duplicates.
        for (let i = 0; i < 60; i += 1) {
          await new Promise((r) => setTimeout(r, 1000));
          const { data: row } = await sb.from("console_commands").select("status, output").eq("id", (inserted as { id: string }).id).maybeSingle();
          if (row && row.status === "done") {
            const done: ConsoleEntry = { id: (inserted as { id: string }).id, command: trimmed, output: String(row.output ?? "(no output)"), at: new Date().toISOString(), status: "done" };
            pushHistory(done);
            return done;
          }
          if (row && row.status === "failed") {
            const failed: ConsoleEntry = { id: (inserted as { id: string }).id, command: trimmed, output: String(row.output ?? "Relay reported failure."), at: new Date().toISOString(), status: "blocked" };
            pushHistory(failed);
            return failed;
          }
        }
        const timeout: ConsoleEntry = { id: (inserted as { id: string }).id, command: trimmed, output: "Timed out waiting for the relay (60s). Check the VPS relay is running.", at: new Date().toISOString(), status: "blocked" };
        pushHistory(timeout);
        return timeout;
      }
      // DEMO: simulated read-only response, clearly labelled in the UI.
      const entry: ConsoleEntry = {
        command: trimmed,
        output: simulateConsole(trimmed, dataRef.current),
        at: new Date().toISOString(),
        status: "done",
      };
      pushHistory(entry);
      return entry;
    },
    [pushHistory],
  );

  const setPanelRole = useCallback(
    async (user: SessionUser, target: { uuid: string; name: string; accountId?: string }, role: "admin" | "player") => {
      // Owner-only — the UI hides this from everyone else, and RLS + the
      // profiles_role_guard trigger enforce it server-side (a normal admin
      // gets 0 rows back / a trigger error, never a silent promotion).
      // Role 'player' means the admin's login is REVOKED (see lib/auth.tsx)
      // — it is not a normal-user view, because normal players cannot log
      // in at all anymore.
      if (!isOwnerRole(user.role)) {
        showToast("Only the Owner can change panel roles.", "warn");
        return;
      }
      const sb = getSupabase();
      if (!sb) {
        // Demo mode: apply locally only (localStorage override), clearly
        // labelled as demo — nothing is written to a real profiles table.
        const demoRoles = loadDemoRoles();
        demoRoles[target.uuid] = role;
        saveDemoRoles(demoRoles);
        showToast(`Demo: ${target.name} is now ${role === "admin" ? "an admin" : "a revoked admin (cannot log in)"} (local only, not saved).`, "success");
        await load();
        return;
      }
      // Identify the profiles row by its id when known (Admins page —
      // the account may not be linked to a Minecraft player yet),
      // otherwise by the linked Minecraft UUID (player detail page).
      const query = sb.from("profiles").update({ role });
      const { data: updated, error } = await (target.accountId
        ? query.eq("id", target.accountId)
        : query.eq("minecraft_uuid", target.uuid)
      ).select("id");
      if (error) {
        showToast(`Could not change role: ${error.message}`, "warn");
        return;
      }
      if (!updated || updated.length === 0) {
        showToast(`${target.name} has no panel account yet — create one from the Admins page.`, "warn");
        return;
      }
      showToast(
        role === "admin"
          ? `${target.name} is now an admin — they can log in.`
          : `${target.name}'s admin access was removed — they can no longer log in.`,
        "success",
      );
      await load();
    },
    [load],
  );

  /** Owner-only: create a NEW admin account (Minecraft username +
   * password) via the server route POST /api/admin/create-admin, which
   * uses the service-role key to create the Auth user + profiles row.
   * The route verifies the caller is the Owner — this function only
   * passes the caller's access token along. Returns an error string or
   * null on success. In demo mode the account is simulated locally. */
  const createAdminAccount = useCallback(
    async (user: SessionUser, username: string, password: string): Promise<string | null> => {
      if (!isOwnerRole(user.role)) {
        return "Only the Owner can create admin accounts.";
      }
      const sb = getSupabase();
      if (!sb) {
        // Demo mode: simulate — add the player to the local demo roles
        // as admin so the Admins page shows them. Nothing real is made.
        const target = data?.players.find((p) => p.name.toLowerCase() === username.trim().toLowerCase());
        if (!target) return `Demo: no player named "${username.trim()}" in the demo data.`;
        const demoRoles = loadDemoRoles();
        demoRoles[target.uuid] = "admin";
        saveDemoRoles(demoRoles);
        showToast(`Demo: ${target.name} is now an admin (local only, not saved).`, "success");
        await load();
        return null;
      }
      const { data: sessionData } = await sb.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) return "Your session expired — sign in again.";
      let res: Response;
      try {
        res = await fetch("/api/admin/create-admin", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ username: username.trim(), password }),
        });
      } catch {
        return "Could not reach the server — check your connection and try again.";
      }
      let payload: { ok?: boolean; error?: string } = {};
      try {
        payload = (await res.json()) as { ok?: boolean; error?: string };
      } catch {
        return `Server error (HTTP ${res.status}).`;
      }
      if (!res.ok || !payload.ok) {
        return payload.error ?? `Server error (HTTP ${res.status}).`;
      }
      showToast(`Admin account created for ${username.trim()} — share the password with them securely.`, "success");
      await load();
      return null;
    },
    [data, load],
  );

  const submitServerAction = useCallback(
    async (user: SessionUser, action: ServerActionType) => {
      // Server power is a deliberate, separate path: a server_* row for
      // the relay (systemctl), never a typed console command — the
      // console's `stop`/`restart` blocklist stays intact.
      const sb = getSupabase();
      if (!sb) {
        showToast("Demo mode — server power controls do nothing here.", "warn");
        return;
      }
      const label = action.replace("server_", "");
      const { data: inserted, error } = await sb
        .from("admin_actions")
        .insert({
          // admin_actions.target_uuid is NOT NULL; server actions use
          // the sentinel target "server" (no player involved).
          target_uuid: "server",
          target_name: "server",
          action,
          details: {},
          issued_by: user.id,
          status: "queued",
        })
        .select("id")
        .single();
      if (error || !inserted) throw new Error(error?.message ?? "insert failed");
      showToast(`Queued: server ${label} — the VPS relay will apply it.`, "success");
      void pollAdminActionResult((inserted as { id: string }).id, action, "server");
    },
    [],
  );

  const submitNightMarket = useCallback(
    async (user: SessionUser, item: string, price: number) => {
      const sb = getSupabase();
      if (!sb) {
        showToast("Demo mode — Night Market controls do nothing here.", "warn");
        return;
      }
      const { data: inserted, error } = await sb
        .from("admin_actions")
        .insert({
          target_uuid: "server",
          target_name: "server",
          action: "nightmarket_set",
          details: { item, price, issued_by_name: user.name },
          issued_by: user.id,
          status: "queued",
        })
        .select("id")
        .single();
      if (error || !inserted) throw new Error(error?.message ?? "insert failed");
      showToast(`Queued: Night Market ${item} at $${price} — the VPS relay will apply it.`, "success");
      void pollAdminActionResult((inserted as { id: string }).id, "nightmarket_set", "Night Market");
    },
    [],
  );

  const submitNightMarketRandom = useCallback(
    async (user: SessionUser) => {
      const sb = getSupabase();
      if (!sb) {
        showToast("Demo mode — Night Market controls do nothing here.", "warn");
        return;
      }
      const { data: inserted, error } = await sb
        .from("admin_actions")
        .insert({
          target_uuid: "server",
          target_name: "server",
          action: "nightmarket_random",
          details: { issued_by_name: user.name },
          issued_by: user.id,
          status: "queued",
        })
        .select("id")
        .single();
      if (error || !inserted) throw new Error(error?.message ?? "insert failed");
      showToast("Queued: Night Market random item — the VPS relay will apply it.", "success");
      void pollAdminActionResult((inserted as { id: string }).id, "nightmarket_random", "Night Market random");
    },
    [],
  );

  const submitNightMarketTime = useCallback(
    async (user: SessionUser, startHour: number, endHour: number) => {
      const sb = getSupabase();
      if (!sb) {
        showToast("Demo mode — Night Market controls do nothing here.", "warn");
        return;
      }
      const { data: inserted, error } = await sb
        .from("admin_actions")
        .insert({
          target_uuid: "server",
          target_name: "server",
          action: "nightmarket_time",
          details: { duration_hours: startHour, issued_by_name: user.name },
          issued_by: user.id,
          status: "queued",
        })
        .select("id")
        .single();
      if (error || !inserted) throw new Error(error?.message ?? "insert failed");
      showToast(`Queued: Night Market item stays ${startHour} hours — the VPS relay will apply it.`, "success");
      void pollAdminActionResult((inserted as { id: string }).id, "nightmarket_time", "Night Market hours");
    },
    [],
  );

  const submitNightMarketToggle = useCallback(
    async (user: SessionUser, enabled: boolean) => {
      const sb = getSupabase();
      if (!sb) {
        showToast("Demo mode — Night Market controls do nothing here.", "warn");
        return;
      }
      const { data: inserted, error } = await sb
        .from("admin_actions")
        .insert({
          target_uuid: "server",
          target_name: "server",
          action: "nightmarket_toggle",
          details: { enabled, issued_by_name: user.name },
          issued_by: user.id,
          status: "queued",
        })
        .select("id")
        .single();
      if (error || !inserted) throw new Error(error?.message ?? "insert failed");
      showToast(`Queued: Night Merchant ${enabled ? "ON" : "OFF"} — the VPS relay will apply it.`, "success");
      void pollAdminActionResult((inserted as { id: string }).id, "nightmarket_toggle", "Night Merchant");
    },
    [],
  );

  const value = useMemo<StoreCtx>(
    () => ({ data, loading, refresh: load, submitAdminAction, sendConsoleCommand, setPanelRole, createAdminAccount, submitServerAction, submitNightMarket, submitNightMarketRandom, submitNightMarketTime, submitNightMarketToggle, consoleHistory }),
    [data, loading, load, submitAdminAction, sendConsoleCommand, setPanelRole, createAdminAccount, submitServerAction, submitNightMarket, submitNightMarketRandom, submitNightMarketTime, submitNightMarketToggle, consoleHistory],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useData(): StoreCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useData must be used inside <DataProvider>");
  return ctx;
}
