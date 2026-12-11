// Players list — ADMIN ONLY. Searchable + sortable table of all players.
"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { PlayerAvatar, RankBadge, RequireAuth, OnlineDot } from "@/components/ui";
import { useData } from "@/lib/store";
import { formatBalance, shortUuid, type Player } from "@/lib/types";

type SortKey = "name" | "balance" | "playtimeTicks" | "kills" | "lastSeen";

export default function PlayersPage() {
  const { data, loading } = useData();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<1 | -1>(1);

  const rows = useMemo(() => {
    const list = (data?.players ?? []).filter(
      (p) =>
        p.name.toLowerCase().includes(query.toLowerCase()) ||
        p.uuid.toLowerCase().includes(query.toLowerCase()) ||
        (p.clan ?? "").toLowerCase().includes(query.toLowerCase()),
    );
    const sorted = [...list].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * sortDir;
      return String(av).localeCompare(String(bv)) * sortDir;
    });
    return sorted;
  }, [data, query, sortKey, sortDir]);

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
      <div className="page-head">
        <h1>Players</h1>
        <span className="muted small">{rows.length} player{rows.length === 1 ? "" : "s"}</span>
      </div>
      <div className="card">
        <input
          placeholder="Search by name, UUID or clan…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search players"
        />
      </div>
      {loading || !data ? (
        <p className="muted">Loading players…</p>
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
                      {p.op && <span className="badge badge-aqua">OP</span>}
                      {p.banned && <span className="badge badge-red">BANNED</span>}
                      {p.muted && <span className="badge badge-blue">MUTED</span>}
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
                  <td>{p.clan ?? "—"}</td>
                  <td>
                    <OnlineDot online={p.online} />
                  </td>
                  <td className="small">{p.lastSeen ? new Date(p.lastSeen).toLocaleString() : "—"}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={9} className="muted center">
                    No players match “{query}”.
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
