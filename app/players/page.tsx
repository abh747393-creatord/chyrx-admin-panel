// Players list — ADMIN ONLY. Search, filters, sorting and pagination
// operate on the real synced player collection.
"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Eye, RotateCcw, Search, Users } from "lucide-react";
import { EmptyState, PageHead, PlayerAvatar, RankBadge, RequireAuth, OnlineDot, Skeleton } from "@/components/ui";
import { useData } from "@/lib/store";
import { formatBalance, rankLabel, shortUuid, type Player } from "@/lib/types";

type SortKey = "name" | "balance" | "playtimeTicks" | "kills" | "lastSeen";
const PAGE_SIZE = 10;

export default function PlayersPage() {
  const { data, loading } = useData();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [rankFilter, setRankFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "online" | "offline">("all");
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<1 | -1>(1);
  const [page, setPage] = useState(1);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (data?.players ?? []).filter((player) => {
      if (q && !(player.name.toLowerCase().includes(q) || player.uuid.toLowerCase().includes(q) || (player.clan ?? "").toLowerCase().includes(q))) return false;
      if (rankFilter !== "all" && player.group.toLowerCase() !== rankFilter) return false;
      if (statusFilter === "online" && !player.online) return false;
      if (statusFilter === "offline" && player.online) return false;
      return true;
    });
    return [...list].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * sortDir;
      return String(av).localeCompare(String(bv)) * sortDir;
    });
  }, [data, query, rankFilter, statusFilter, sortKey, sortDir]);

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pageRows = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const rankOptions = useMemo(() => Array.from(new Set((data?.players ?? []).map((player) => player.group.toLowerCase()))).sort(), [data]);
  const onlineCount = data?.players.filter((player) => player.online).length ?? 0;

  useEffect(() => setPage(1), [query, rankFilter, statusFilter, sortKey, sortDir]);
  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  function toggleSort(key: SortKey) {
    if (key === sortKey) setSortDir((direction) => (direction === 1 ? -1 : 1));
    else {
      setSortKey(key);
      setSortDir(key === "name" ? 1 : -1);
    }
  }

  const sortableHead = (label: string, key: SortKey) => (
    <th aria-sort={sortKey === key ? (sortDir === 1 ? "ascending" : "descending") : undefined}>
      <button type="button" className="btn-ghost btn-sm" style={{ padding: "2px 4px", minHeight: 30, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.6px" }} onClick={() => toggleSort(key)}>
        {label} {sortKey === key ? (sortDir === 1 ? "↑" : "↓") : ""}
      </button>
    </th>
  );

  return (
    <RequireAuth adminOnly>
      <PageHead
        title="Player Management"
        sub={loading || !data ? "Loading players…" : `${data.players.length} registered · ${onlineCount} online · ${rows.length} matching current filters`}
        actions={<span className="badge badge-red">ADMIN ONLY</span>}
      />

      <div className="card">
        <div className="toolbar">
          <div className="search-box">
            <Search size={16} />
            <input placeholder="Search username, UUID or clan…" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search players" />
          </div>
          <select value={rankFilter} onChange={(event) => setRankFilter(event.target.value)} aria-label="Filter by rank">
            <option value="all">All ranks</option>
            {rankOptions.map((group) => <option key={group} value={group}>{rankLabel(group)}</option>)}
          </select>
          <div className="segmented" role="group" aria-label="Online status filter">
            {(["all", "online", "offline"] as const).map((status) => (
              <button key={status} type="button" className={statusFilter === status ? "active" : ""} aria-pressed={statusFilter === status} onClick={() => setStatusFilter(status)}>
                {status === "all" ? "All" : status === "online" ? "Online" : "Offline"}
              </button>
            ))}
          </div>
          <button type="button" className="btn-ghost" onClick={() => { setQuery(""); setRankFilter("all"); setStatusFilter("all"); setSortKey("name"); setSortDir(1); }}>
            <RotateCcw size={15} /> Reset
          </button>
        </div>
      </div>

      {loading || !data ? (
        <div className="card"><Skeleton height={22} /><div style={{ marginTop: 12 }}><Skeleton height={22} /></div><div style={{ marginTop: 12 }}><Skeleton height={22} /></div></div>
      ) : rows.length === 0 ? (
        <div className="card"><EmptyState icon={<Users size={28} />} title="No players match" text="Try a different search or filter." /></div>
      ) : (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {sortableHead("Player", "name")}
                  <th>Rank</th>
                  {sortableHead("Balance", "balance")}
                  {sortableHead("Kills", "kills")}
                  {sortableHead("Playtime", "playtimeTicks")}
                  <th>Status</th>
                  {sortableHead("Last seen", "lastSeen")}
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((player: Player) => (
                  <tr key={player.uuid} onClick={() => router.push(`/players/${player.uuid}`)} tabIndex={0} onKeyDown={(event) => { if (event.key === "Enter") router.push(`/players/${player.uuid}`); }}>
                    <td>
                      <span className="player-cell">
                        <PlayerAvatar uuid={player.uuid} name={player.name} size={34} />
                        <span>
                          <strong>{player.name}</strong>
                          <span className="small muted" style={{ display: "block" }}><code>{shortUuid(player.uuid)}</code>{player.clan ? ` · ${player.clan}` : ""}</span>
                        </span>
                        {player.op && <span className="badge badge-cyan">OP</span>}
                        {player.banned && <span className="badge badge-red">BANNED</span>}
                        {player.muted && <span className="badge badge-violet">MUTED</span>}
                      </span>
                    </td>
                    <td><RankBadge group={player.group} /></td>
                    <td>{formatBalance(player.balance)}</td>
                    <td>{player.kills}</td>
                    <td>{player.playtimeFormatted}</td>
                    <td><OnlineDot online={player.online} /></td>
                    <td className="small">{player.lastSeen ? new Date(player.lastSeen).toLocaleString() : "—"}</td>
                    <td>
                      <button type="button" className="icon-link-btn" aria-label={`Open ${player.name} details`} onClick={(event) => { event.stopPropagation(); router.push(`/players/${player.uuid}`); }}>
                        <Eye size={15} /> Detail
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="pagination">
            <span>Showing {rows.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, rows.length)} of {rows.length}</span>
            <div className="pagination-actions">
              <button type="button" disabled={safePage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}><ChevronLeft size={15} /> Previous</button>
              <span>Page {safePage} / {pageCount}</span>
              <button type="button" disabled={safePage >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>Next <ChevronRight size={15} /></button>
            </div>
          </div>
        </div>
      )}
    </RequireAuth>
  );
}
