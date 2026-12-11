// Data store: loads panel data from Supabase when configured, otherwise
// from public/demo-data.json (inline SAMPLE_DATA as final fallback).
// Admin actions + console commands write to Supabase in live mode; in demo
// mode they are applied to local state only and clearly labelled QUEUED.
"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getSupabase, isSupabaseConfigured } from "./supabase";
import { useAuth } from "./auth";
import { SAMPLE_DATA } from "./sample-data";
import type { AdminActionType, PanelData, Player, SessionUser } from "./types";
import { showToast } from "./toast";

const OVERRIDES_KEY = "chyrx-demo-overrides";
const CONSOLE_HISTORY_KEY = "chyrx-console-history";

export interface ConsoleEntry {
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

function normalizeItems(items: unknown): Player["inventory"] {
  if (!Array.isArray(items)) return [];
  return (items as Record<string, unknown>[]).map((i) => ({
    slot: Number(i.slot ?? 0),
    id: String(i.id ?? ""),
    count: Number(i.count ?? 1),
    name: String(i.name ?? i.id ?? ""),
    enchantments: Array.isArray(i.enchantments) ? i.enchantments.map(formatEnchantment) : [],
  }));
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
  name: "Chyrx",
  motd: "Live data unavailable — the VPS sync has not reported yet.",
  version: "Purpur 26.3",
  java: "80.225.200.239:25565",
  bedrock: "80.225.200.239:19132",
  online: false,
  tps: [0, 0, 0],
  playersOnline: 0,
  maxPlayers: 100,
  uptime: "",
  seed: "",
  plugins: [],
  lastSync: "",
};

/** Map a Supabase `server_status` row to the panel's ServerInfo shape. */
function mapServerRow(s: Record<string, unknown> | null, players: Player[]): PanelData["server"] {
  if (!s) return OFFLINE_SERVER;
  return {
    name: "Chyrx",
    motd: String(s.motd ?? ""),
    version: String(s.version ?? "Purpur 26.3"),
    java: "80.225.200.239:25565",
    bedrock: "80.225.200.239:19132",
    online: Boolean(s.online),
    tps: (s.tps as number[] | null) ?? [20, 20, 20],
    playersOnline: Number(s.players_online ?? players.filter((p) => p.online).length),
    maxPlayers: Number(s.max_players ?? 100),
    uptime: String(s.uptime ?? ""),
    seed: "",
    plugins: (s.plugins as PanelData["server"]["plugins"] | null) ?? [],
    lastSync: String(s.updated_at ?? ""),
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
      return { action: "balance_set", details: { amount: details.value } };
    case "give_balance":
      return { action: "balance_give", details: { amount: details.value } };
    case "take_balance":
      return { action: "balance_take", details: { amount: details.value } };
    case "set_rank":
      return { action: "rank_set", details: { group: details.value } };
    case "toggle_op":
      return { action: details.value ? "op" : "deop", details: {} };
    case "give_item":
      return { action: "give_item", details: { item: details.itemId, count: details.count } };
    default:
      // kick, ban, unban, mute, unmute already match; set_playtime,
      // set_kills, set_quest_points, set_clan pass through and the relay
      // marks them failed with a clear "unsupported" message.
      return { action, details };
  }
}

const DANGEROUS = ["stop", "restart", "reload", "kill", "op", "deop", "ban", "pardon", "whitelist", "save-off", "execute"];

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
      return `This server is running Purpur version 26.3 (MC: 1.21.11) — ${data?.server.name ?? "Chyrx"}`;
    case "say":
      return `[Server] ${arg || "(empty message)"}`;
    case "help":
      return "Safe demo commands: list, tps, plugins, version, say <msg>, help. Dangerous commands (stop, restart, op, ban, …) are blocked in the panel — use the VPS console for those.";
    default:
      return `Unknown command "${head}". Try: list, tps, plugins, version, say, help.`;
  }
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

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (isSupabaseConfigured) {
        // Not signed in yet (e.g. on the login page): show an empty,
        // honest state and do NOT query Supabase — no error, no toast.
        // load() re-runs when `user` changes, so login triggers the fetch.
        if (!user) {
          setData({ server: OFFLINE_SERVER, players: [], social: SAMPLE_DATA.social });
          setLoading(false);
          return;
        }
        const sb = getSupabase();
        if (sb) {
          const [playersRes, serverRes] = await Promise.all([
            sb.from("players").select("*").order("name"),
            sb.from("server_status").select("*").eq("id", 1).maybeSingle(),
          ]);
          if (!playersRes.error && playersRes.data) {
            const players = (playersRes.data as Record<string, unknown>[]).map(mapPlayerRow);
            const s = serverRes.data as Record<string, unknown> | null;
            setData({ server: mapServerRow(s, players), players, social: SAMPLE_DATA.social });
            setLoading(false);
            return;
          }
          // LIVE mode but the players query failed (e.g. RLS misconfigured,
          // table empty/missing) — NEVER fall through to demo data here:
          // sample players shown under a "Live (Supabase)" banner would be
          // mistaken for real players. Show an honest empty state instead.
          console.warn("Supabase players query failed:", playersRes.error?.message);
          showToast("Could not load live player data from Supabase — showing an empty list, not demo data.", "warn");
          const s = serverRes.data as Record<string, unknown> | null;
          setData({ server: mapServerRow(s, []), players: [], social: SAMPLE_DATA.social });
          setLoading(false);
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
      setData({ ...demo, players });
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
    try {
      const raw = localStorage.getItem(CONSOLE_HISTORY_KEY);
      if (raw) setConsoleHistory(JSON.parse(raw) as ConsoleEntry[]);
    } catch {
      // ignore
    }
  }, [load]);

  const pushHistory = useCallback((entry: ConsoleEntry) => {
    setConsoleHistory((prev) => {
      const next = [entry, ...prev].slice(0, 30);
      try {
        localStorage.setItem(CONSOLE_HISTORY_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const submitAdminAction = useCallback(
    async (user: SessionUser, target: Player, action: AdminActionType, details: Record<string, unknown>) => {
      const sb = getSupabase();
      if (sb) {
        // LIVE: queue the action for the VPS relay; never apply directly.
        // Translate the panel's action names/details into the relay's
        // contract (vps/console-relay.py `action_to_command`) — the relay
        // only understands balance_set/balance_give/balance_take/rank_set/
        // op/deop/kick/ban/unban/mute/unmute/give_item. set_playtime,
        // set_kills, set_quest_points and set_clan have no in-game command;
        // they are passed through as-is and the relay marks them failed
        // with a clear "unsupported" message.
        const relay = toRelayAction(action, details);
        const { error } = await sb.from("admin_actions").insert({
          target_uuid: target.uuid,
          target_name: target.name,
          action: relay.action,
          details: relay.details,
          issued_by: user.id,
          status: "queued",
        });
        if (error) throw new Error(error.message);
        showToast(`Queued: ${action} on ${target.name} — the VPS relay will apply it.`, "success");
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
      const trimmed = command.trim();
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
        const queued: ConsoleEntry = { command: trimmed, output: "Queued — waiting for the VPS relay…", at: new Date().toISOString(), status: "queued" };
        pushHistory(queued);
        // Poll up to ~60s for the relay's output.
        for (let i = 0; i < 30; i += 1) {
          await new Promise((r) => setTimeout(r, 2000));
          const { data: row } = await sb.from("console_commands").select("status, output").eq("id", (inserted as { id: string }).id).maybeSingle();
          if (row && row.status === "done") {
            const done: ConsoleEntry = { command: trimmed, output: String(row.output ?? "(no output)"), at: new Date().toISOString(), status: "done" };
            pushHistory(done);
            return done;
          }
          if (row && row.status === "failed") {
            const failed: ConsoleEntry = { command: trimmed, output: String(row.output ?? "Relay reported failure."), at: new Date().toISOString(), status: "blocked" };
            pushHistory(failed);
            return failed;
          }
        }
        const timeout: ConsoleEntry = { command: trimmed, output: "Timed out waiting for the relay (60s). Check the VPS relay is running.", at: new Date().toISOString(), status: "blocked" };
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

  const value = useMemo<StoreCtx>(
    () => ({ data, loading, refresh: load, submitAdminAction, sendConsoleCommand, consoleHistory }),
    [data, loading, load, submitAdminAction, sendConsoleCommand, consoleHistory],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useData(): StoreCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useData must be used inside <DataProvider>");
  return ctx;
}
