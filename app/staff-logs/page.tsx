// Staff Logs — ADMIN ONLY. Every benefit/harm action by Owner, Admin,
// Moderator and Content Creator staff, in one place:
//   * in-game actions from the ChyrxStaffLog plugin (creative-menu item
//     takes, item drop/pickup, gamemode, eco/pay/give, kick/ban/mute,
//     teleport, OP, rank changes) — shipped by the VPS sync into
//     Supabase audit_log with action='staff_log';
//   * panel actions from admin_actions (balance, rank, kick, OP, …);
//   * panel console commands from console_commands (announcements,
//     boss spawns, weather, fireworks, typed commands).
// Real data only — in demo mode this page shows an honest empty state.
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ClipboardList, RefreshCw, Search, ShieldCheck } from "lucide-react";
import { EmptyState, PageHead, RequireAuth, Skeleton } from "@/components/ui";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import { showToast } from "@/lib/toast";

interface StaffEntry {
  id: string;
  at: string;
  actor: string;
  rank: string;
  category: string;
  message: string;
  target: string;
  source: "In-game" | "Panel" | "Console";
  detail: string;
}

const CATEGORIES = [
  "All",
  "Money",
  "Items",
  "Creative",
  "Punishment",
  "Teleport",
  "Gamemode",
  "Rank & OP",
  "Panel",
  "Console",
  "Other",
] as const;

function categoryOf(action: string): string {
  const a = action.toLowerCase();
  if (a.startsWith("money") || a.includes("balance")) return "Money";
  if (a === "creative_take") return "Creative";
  if (a.includes("item") || a === "kit" || a === "clear_inventory") return "Items";
  if (["kick", "ban", "unban", "mute", "unmute", "warn", "unwarn", "jail", "unjail", "freeze", "unfreeze"].includes(a)) return "Punishment";
  if (a.includes("teleport")) return "Teleport";
  if (a.includes("gamemode")) return "Gamemode";
  if (a === "op" || a === "deop" || a.includes("rank")) return "Rank & OP";
  return "Other";
}

function badgeClass(category: string): string {
  switch (category) {
    case "Money": return "badge badge-green";
    case "Creative": return "badge badge-violet";
    case "Items": return "badge badge-cyan";
    case "Punishment": return "badge badge-red";
    case "Teleport": return "badge badge-blue";
    case "Gamemode": return "badge badge-amber";
    case "Rank & OP": return "badge badge-violet";
    default: return "badge badge-grey";
  }
}

/** Human sentence for a panel admin_action row. */
function panelMessage(action: string, target: string, details: Record<string, unknown>): string {
  const amount = details.amount ?? details.value;
  const money = amount != null ? ` $${Number(amount).toLocaleString("en-US")}` : "";
  switch (action) {
    case "balance_give": return `gave${money} to ${target} (panel)`;
    case "balance_take": return `took${money} from ${target} (panel)`;
    case "balance_set": return `set balance of ${target} to${money} (panel)`;
    case "rank_set": return `set rank of ${target} to ${String(details.group ?? details.value ?? "")} (panel)`;
    case "op": return `gave OP to ${target} (panel)`;
    case "deop": return `removed OP from ${target} (panel)`;
    case "kick": return `kicked ${target} (panel)`;
    case "ban": return `banned ${target} (panel)`;
    case "unban": return `unbanned ${target} (panel)`;
    case "mute": return `muted ${target} (panel)`;
    case "unmute": return `unmuted ${target} (panel)`;
    case "give_item": return `gave ${String(details.count ?? "")}x ${String(details.item ?? "item")} to ${target} (panel)`;
    case "remove_item": return `removed an item from ${target} (panel)`;
    case "clear_inventory": return `cleared inventory of ${target} (panel)`;
    case "heal": return `healed ${target} (panel)`;
    case "feed": return `fed ${target} (panel)`;
    case "set_quest_points": return `set quest points of ${target} to ${String(amount ?? "")} (panel)`;
    case "server_start": return "started the server (panel)";
    case "server_stop": return "stopped the server (panel)";
    case "server_restart": return "restarted the server (panel)";
    default: return `${action.replace(/_/g, " ")} on ${target} (panel)`;
  }
}

export default function StaffLogsPage() {
  const [entries, setEntries] = useState<StaffEntry[] | null>(null);
  const [query, setQuery] = useState("");
  const [actorFilter, setActorFilter] = useState("All");
  const [categoryFilter, setCategoryFilter] = useState<string>("All");
  const [range, setRange] = useState<"today" | "7d" | "30d" | "all">("7d");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const sb = getSupabase();
    if (!sb) {
      setEntries([]);
      return;
    }
    try {
      const [auditRes, actionsRes, consoleRes, profilesRes] = await Promise.all([
        sb.from("audit_log").select("id, action, details, created_at")
          .eq("action", "staff_log")
          // Item pickup/drop spam (thousands of rows) buried real staff
          // actions like bans, teleports and owner actions — exclude it
          // server-side so the latest rows are actual staff actions.
          .not("details->>action", "in", '("item_pickup","item_drop")')
          .order("created_at", { ascending: false }).limit(1000),
        sb.from("admin_actions").select("id, target_name, action, details, issued_by, status, created_at")
          .order("created_at", { ascending: false }).limit(200),
        sb.from("console_commands").select("id, command, issued_by_name, status, created_at")
          .order("created_at", { ascending: false }).limit(200),
        sb.from("profiles").select("id, minecraft_name, role"),
      ]);
      const nameById = new Map<string, { name: string; role: string }>();
      for (const r of (profilesRes.data as Record<string, unknown>[] | null) ?? []) {
        nameById.set(String(r.id), {
          name: String(r.minecraft_name ?? "Panel admin"),
          role: String(r.role ?? "admin"),
        });
      }
      const out: StaffEntry[] = [];
      for (const r of (auditRes.data as Record<string, unknown>[] | null) ?? []) {
        const d = (r.details ?? {}) as Record<string, unknown>;
        const action = String(d.action ?? "");
        out.push({
          id: `audit-${String(r.id)}`,
          at: String(r.created_at ?? ""),
          actor: String(d.actor ?? "Unknown"),
          rank: String(d.rank ?? "Staff"),
          category: categoryOf(action),
          message: String(d.message ?? action.replace(/_/g, " ")),
          target: String(d.target ?? ""),
          source: "In-game",
          detail: [d.detail, d.world ? `${String(d.world)} ${String(d.x)}, ${String(d.y)}, ${String(d.z)}` : ""]
            .filter(Boolean).join(" · "),
        });
      }
      for (const r of (actionsRes.data as Record<string, unknown>[] | null) ?? []) {
        const who = nameById.get(String(r.issued_by ?? ""));
        const target = String(r.target_name ?? "");
        const action = String(r.action ?? "");
        out.push({
          id: `action-${String(r.id)}`,
          at: String(r.created_at ?? ""),
          actor: who?.name ?? "Panel admin",
          rank: who?.role === "owner" ? "Owner" : "Admin",
          category: action.startsWith("server_") ? "Panel" : categoryOf(action),
          message: panelMessage(action, target || "a player",
            (r.details ?? {}) as Record<string, unknown>),
          target,
          source: "Panel",
          detail: `status: ${String(r.status ?? "")}`,
        });
      }
      for (const r of (consoleRes.data as Record<string, unknown>[] | null) ?? []) {
        out.push({
          id: `console-${String(r.id)}`,
          at: String(r.created_at ?? ""),
          actor: String(r.issued_by_name ?? "Panel admin"),
          rank: "Admin",
          category: "Console",
          message: `ran console command: /${String(r.command ?? "")}`,
          target: "",
          source: "Console",
          detail: `status: ${String(r.status ?? "")}`,
        });
      }
      out.sort((x, y) => new Date(y.at).getTime() - new Date(x.at).getTime());
      setEntries(out);
    } catch {
      setEntries([]);
      showToast("Could not load staff logs from Supabase.", "warn");
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 30000);
    return () => clearInterval(timer);
  }, [load]);

  const actors = useMemo(
    () => ["All", ...Array.from(new Set((entries ?? []).map((e) => e.actor))).sort()],
    [entries],
  );

  const filtered = useMemo(() => {
    const now = Date.now();
    const cutoff = range === "today"
      ? new Date(new Date().toDateString()).getTime()
      : range === "7d" ? now - 7 * 86400000
      : range === "30d" ? now - 30 * 86400000
      : 0;
    const q = query.trim().toLowerCase();
    return (entries ?? []).filter((e) => {
      if (new Date(e.at).getTime() < cutoff) return false;
      if (actorFilter !== "All" && e.actor !== actorFilter) return false;
      if (categoryFilter !== "All" && e.category !== categoryFilter) return false;
      if (q && !`${e.actor} ${e.rank} ${e.message} ${e.target} ${e.detail}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [entries, query, actorFilter, categoryFilter, range]);

  async function onRefresh() {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <RequireAuth adminOnly>
      <PageHead
        title="Staff Logs"
        sub="Owner, Admin, Moderator and Content Creator actions — creative items, money, give/take, punishments, teleports, rank changes, plus panel and console actions. Updated every 30 seconds."
        actions={<span className="badge badge-red">ADMIN ONLY</span>}
      />

      <div className="banner">
        <ShieldCheck size={15} style={{ verticalAlign: -2 }} />{" "}
        In-game staff actions are recorded by the ChyrxStaffLog plugin and synced here.
        Panel and console actions come from the panel&apos;s own records.
      </div>

      <section className="card" style={{ padding: 14 }}>
        <div className="toolbar">
          <div className="search-box">
            <Search size={15} />
            <input value={query} onChange={(event) => setQuery(event.target.value)}
              placeholder="Search staff, player, item, action…" aria-label="Search staff logs"
              autoComplete="off" spellCheck={false} />
          </div>
          <select value={actorFilter} onChange={(event) => setActorFilter(event.target.value)}
            aria-label="Filter by staff member">
            {actors.map((actor) => (
              <option key={actor} value={actor}>{actor === "All" ? "All staff" : actor}</option>
            ))}
          </select>
          <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}
            aria-label="Filter by action type">
            {CATEGORIES.map((category) => (
              <option key={category} value={category}>{category === "All" ? "All actions" : category}</option>
            ))}
          </select>
          <div className="segmented" role="group" aria-label="Date range">
            {([["today", "Today"], ["7d", "7 days"], ["30d", "30 days"], ["all", "All"]] as const).map(([value, label]) => (
              <button key={value} type="button" className={range === value ? "active" : ""}
                aria-pressed={range === value} onClick={() => setRange(value)}>{label}</button>
            ))}
          </div>
          <button type="button" className="btn-secondary" onClick={onRefresh} disabled={refreshing}>
            <RefreshCw size={14} /> {refreshing ? "Refreshing…" : "Refresh"}
          </button>
        </div>

        {entries === null ? (
          <div style={{ marginTop: 14 }}>
            <Skeleton height={18} width="55%" />
            <div style={{ marginTop: 12 }}><Skeleton height={260} /></div>
          </div>
        ) : !isSupabaseConfigured ? (
          <EmptyState icon={<ClipboardList size={28} />} title="Staff logs need live mode"
            text="Demo mode has no real staff activity to show. Connect Supabase to see live staff logs." />
        ) : filtered.length === 0 ? (
          <EmptyState icon={<ClipboardList size={28} />} title="No staff actions in this view"
            text="Nothing matches the current filters yet. In-game actions appear here within about 30 seconds of a staff member acting." />
        ) : (
          <>
            <p className="small muted" style={{ margin: "12px 0 8px" }}>
              Showing <strong style={{ color: "var(--text)" }}>{filtered.length}</strong> of {entries.length} recorded actions, newest first.
            </p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Staff</th>
                    <th>Action</th>
                    <th>Source</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((entry) => (
                    <tr key={entry.id}>
                      <td className="small muted" style={{ whiteSpace: "nowrap" }}>
                        {new Date(entry.at).toLocaleString([], {
                          day: "numeric", month: "short",
                          hour: "numeric", minute: "2-digit",
                        })}
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        <strong>{entry.actor}</strong>{" "}
                        <span className="badge badge-violet">{entry.rank}</span>
                      </td>
                      <td>
                        <span className={badgeClass(entry.category)} style={{ marginRight: 8 }}>
                          {entry.category}
                        </span>
                        {entry.message}
                        {entry.detail ? (
                          <div className="small muted" style={{ marginTop: 2 }}>{entry.detail}</div>
                        ) : null}
                      </td>
                      <td className="small muted">{entry.source}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </RequireAuth>
  );
}
