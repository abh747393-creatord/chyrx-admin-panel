// Players list — ADMIN ONLY. Search, rank filter, online/offline filter,
// sortable table of all players. Click a row to open the player detail.
"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { PageHead, PlayerAvatar, RankBadge, RequireAuth, OnlineDot } from "@/components/ui";
import { useData } from "@/lib/store";
import { formatBalance, shortUuid, type Player } from "@/lib/types";

type SortKey = "name" | "balance" | "playtimeTicks" | "kills" | "lastSeen";

export default function PlayersPage() {
  const { data, loading } = useData();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [rankFilter, setRankFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "online" | "offline">("all");
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<1 | -1>(1);

  const rows = useMemo(() => {
    const q = query.toLowerCase();
    const list = (data?.players ?? []).filter((p) => {
      if (q && !(p.name.toLowerCase().includes(q) || p.uuid.toLowerCase().includes(q) || (p.clan ?? "").toLowerCase().includes(q))) return false;
      if (rankFilter !== "all" && p.group.toLowerCase() !== rankFilter) return false;
      if (statusFilter === "online" && !p.online) return false;
      if (statusFilter === "offline" && p.online) return false;
      return true;
    });
    const sorted = [...list].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * sortDir;
      return String(av).localeCompare(String(bv)) * sortDir;
    });
    return sorted;
  }, [data, query, rankFilter, statusFilter, sortKey, sortDir]);

  const rankOptions = useMemo(() => {
    const groups = Array.from(new Set((data?.players ?? []).map((p) => p.group.toLowerCase())));
    return groups.sort();
  }, [data]);

  function toggleSort(key: SortKey) {
    if (key === sortKey) setSortDir((d) => (d === 1 ? -1 : 1));
    else {
      setSortKey(key);
      setSortDir(1);
    }
  }

  const th = (label: string, key: SortKey) => (
    <th onClick={() => toggleSort(key)} style={{ cursor: "pointer" }}>
      {label} {sortKey === key ? (sortDir === 1 ? "↑" : "↓") : ""}
    </th>
  );

  return (
    <RequireAuth adminOnly>
      <PageHead
        title="Players"
        sub={
          loading || !data
            ? "Loading players…"
            : `${rows.length} player${rows.length === 1 ? "" : "s"} · ${data.players.filter((p) => p.online).length} online`
        }
      />
      <div className="card">
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <div style={{ position: "relative", flex: "1 1 240px" }}>
            <Search size={16} style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", color: "var(--muted-2)", pointerEvents: "none" }} />
            <input
              placeholder="Search by name, UUID or clan…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search players"
              style={{ paddingLeft: 34 }}
            />
          </div>
          <select value={rankFilter} onChange={(e) => setRankFilter(e.target.value)} style={{ width: "auto", minWidth: 150 }} aria-label="Filter by rank">
            <option value="all">All ranks</option>
            {rankOptions.map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "all" | "online" | "offline")} style={{ width: "auto", minWidth: 140 }} aria-label="Filter by status">
            <option value="all">Online + Offline</option>
            <option value="online">Online only</option>
            <option value="offline">Offline only</option>
          </select>
        </div>
      </div>
      {loading || !data ? (
        <div className="card"><div className="skeleton" style={{ height: 20 }}>&nbsp;</div><div className="skeleton mt" style={{ height: 20 }}>&nbsp;</div><div className="skeleton mt" style={{ height: 20 }}>&nbsp;</div></div>
      ) : (
        <div className="card table-wrap">
          <table>
            <thead>
              <tr>
                {th("Player", "name")}
                <th>UUID</th>
                <th>Rank</th>
                {th("Balance", "balance")}
                {th("Playtime", "playtimeTicks")}
                {th("Kills", "kills")}
                <th>Quest Pts</th>
                <th>Clan</th>
                <th>Status</th>
                {th("Last seen", "lastSeen")}
              </tr>
            </thead>
            <tbody>
              {rows.map((p: Player) => (
                <tr key={p.uuid} onClick={() => router.push(`/players/${p.uuid}`)}>
                  <td>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                      <PlayerAvatar uuid={p.uuid} name={p.name} size={28} />
                      {p.name}
                      {p.op && <span className="badge badge-cyan">OP</span>}
                      {p.banned && <span className="badge badge-red">BANNED</span>}
                      {p.muted && <span className="badge badge-violet">MUTED</span>}
                    </span>
                  </td>
                  <td>
                    <code className="small">{shortUuid(p.uuid)}</code>
                  </td>
                  <td>
                    <RankBadge group={p.group} />
                  </td>
                  <td>{formatBalance(p.balance)}</td>
                  <td>{p.playtimeFormatted}</td>
                  <td>{p.kills}</td>
                  <td>{p.questPoints}</td>
                  <td>{p.clan ?? "—"}</td>
                  <td>
                    <OnlineDot online={p.online} />
                  </td>
                  <td className="small">{p.lastSeen ? new Date(p.lastSeen).toLocaleString() : "—"}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={10} className="muted center">
                    No players match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </RequireAuth>
  );
}
