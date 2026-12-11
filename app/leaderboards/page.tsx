// Leaderboards — the same 5 boards as the Island Lobby holograms,
// Top 10 each. Computed client-side from the live players data the panel
// already reads, so they re-sort automatically when a balance, kill,
// playtime or quest value changes (Realtime + 1-min sync) — no new table,
// no new sync. Visible to ALL signed-in users (the boards are public
// in-game); each row shows only the name + the ranked value, nothing
// private. TOP CLANS follows the in-game script's rule: rank by KDR
// (kills / deaths; deaths == 0 → KDR = kills), ties broken by total
// kills. There are no clans right now, so that board shows an empty
// state instead of fake data.
"use client";

import Link from "next/link";
import { PlayerAvatar, RequireAuth } from "@/components/ui";
import { useData } from "@/lib/store";
import { formatBalance, type Player } from "@/lib/types";

interface ClanRow {
  name: string;
  kills: number;
  deaths: number;
  kdr: number;
}

function clanRows(players: Player[]): ClanRow[] {
  const byClan = new Map<string, { kills: number; deaths: number }>();
  for (const p of players) {
    if (!p.clan) continue;
    const cur = byClan.get(p.clan) ?? { kills: 0, deaths: 0 };
    cur.kills += p.kills;
    cur.deaths += p.deaths;
    byClan.set(p.clan, cur);
  }
  return Array.from(byClan.entries())
    .map(([name, s]) => ({
      name,
      kills: s.kills,
      deaths: s.deaths,
      kdr: s.deaths === 0 ? s.kills : s.kills / s.deaths,
    }))
    .sort((a, b) => b.kdr - a.kdr || b.kills - a.kills)
    .slice(0, 10);
}

function Board({
  title,
  rows,
  empty,
  value,
}: {
  title: string;
  rows: Player[];
  empty: string;
  value: (p: Player) => string;
}) {
  return (
    <div className="card">
      <h2>{title}</h2>
      {rows.length === 0 ? (
        <p className="muted">{empty}</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Player</th>
              <th>Value</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p, i) => (
              <tr key={p.uuid}>
                <td>{i + 1}</td>
                <td>
                  <Link href={`/players/${p.uuid}`} style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                    <PlayerAvatar uuid={p.uuid} name={p.name} size={24} />
                    {p.name}
                  </Link>
                </td>
                <td>{value(p)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export default function LeaderboardsPage() {
  const { data, loading } = useData();

  if (loading || !data) {
    return (
      <RequireAuth>
        <p className="muted">Loading leaderboards…</p>
      </RequireAuth>
    );
  }

  const players = data.players;
  const topMoney = [...players].sort((a, b) => b.balance - a.balance).slice(0, 10);
  const topKills = [...players].sort((a, b) => b.kills - a.kills).slice(0, 10);
  const topPlaytime = [...players].sort((a, b) => b.playtimeTicks - a.playtimeTicks).slice(0, 10);
  const topQuests = [...players].sort((a, b) => b.questPoints - a.questPoints).slice(0, 10);
  const clans = clanRows(players);

  return (
    <RequireAuth>
      <div className="page-head">
        <h1>Leaderboards</h1>
        <span className="muted small">Same boards as the Island Lobby holograms — live from player data</span>
      </div>

      <div className="grid grid-2">
        <Board title="TOP MONEY" rows={topMoney} empty="No players yet." value={(p) => formatBalance(p.balance)} />
        <Board title="TOP KILLS" rows={topKills} empty="No kills yet." value={(p) => String(p.kills)} />
        <Board
          title="TOP PLAYTIME"
          rows={topPlaytime}
          empty="No playtime yet."
          value={(p) => p.playtimeFormatted || "—"}
        />
        <Board title="TOP QUESTS" rows={topQuests} empty="No quest points yet." value={(p) => `${p.questPoints} pts`} />
      </div>

      <div className="card mt">
        <h2>TOP CLANS</h2>
        {clans.length === 0 ? (
          <p className="muted">No clans yet — the board will fill in once a clan is created.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Clan</th>
                <th>KDR</th>
                <th>Kills</th>
                <th>Deaths</th>
              </tr>
            </thead>
            <tbody>
              {clans.map((c, i) => (
                <tr key={c.name}>
                  <td>{i + 1}</td>
                  <td>{c.name}</td>
                  <td>{c.kdr.toFixed(2)}</td>
                  <td>{c.kills}</td>
                  <td>{c.deaths}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="small muted">Ranked by KDR (kills ÷ deaths), ties broken by total kills — same rule as the in-game board.</p>
      </div>
    </RequireAuth>
  );
}
