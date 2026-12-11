// Leaderboards — the same 5 boards as the Island Lobby holograms
// (Money, Kills, Playtime, Quests, Clans) plus a TOP KDR board that only
// exists on the panel — the footnote under TOP CLANS mentions KDR ranking
// and the panel now has the board to match. Top 10 each, with a podium
// for the top 3. Computed client-side from the live players data.
// KDR rule (same as the in-game TOP CLANS script): kills / deaths;
// deaths == 0 → KDR = kills. Ties broken by total kills.
"use client";

import Link from "next/link";
import { Trophy } from "lucide-react";
import { EmptyState, PageHead, PlayerAvatar, RequireAuth } from "@/components/ui";
import { useData } from "@/lib/store";
import { formatBalance, type Player } from "@/lib/types";

interface ClanRow {
  name: string;
  kills: number;
  deaths: number;
  kdr: number;
}

/** KDR for one player — same rule as the in-game TOP CLANS script:
 * kills / deaths, deaths == 0 → KDR = kills. */
function kdrOf(p: Player): number {
  return p.deaths === 0 ? p.kills : p.kills / p.deaths;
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

function Podium({ rows, value }: { rows: Player[]; value: (p: Player) => string }) {
  if (rows.length === 0) return null;
  const first = rows[0];
  const second = rows[1];
  const third = rows[2];
  const card = (p: Player | undefined, rank: number, cls: string) => {
    if (!p) return <div className={`card podium-card ${cls}`}><EmptyState title="—" text="No player" /></div>;
    return (
      <div className={`card podium-card ${cls}`}>
        <div className="podium-rank">#{rank}</div>
        <div style={{ display: "flex", justifyContent: "center", marginTop: 8 }}>
          <PlayerAvatar uuid={p.uuid} name={p.name} size={44} />
        </div>
        <div className="podium-name">
          <Link href={`/players/${p.uuid}`}>{p.name}</Link>
        </div>
        <div className="podium-value">{value(p)}</div>
      </div>
    );
  };
  return (
    <div className="podium">
      {card(second, 2, "second")}
      {card(first, 1, "first")}
      {card(third, 3, "third")}
    </div>
  );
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
        <>
          <Podium rows={rows.slice(0, 3)} value={value} />
          <div className="table-wrap">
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
          </div>
        </>
      )}
    </div>
  );
}

export default function LeaderboardsPage() {
  const { data, loading } = useData();

  if (loading || !data) {
    return (
      <RequireAuth>
        <PageHead title="Leaderboards" sub="Loading leaderboards…" />
        <div className="grid grid-2">
          {[0, 1].map((i) => (
            <div key={i} className="card"><div className="skeleton" style={{ height: 22 }}>&nbsp;</div><div className="skeleton mt" style={{ height: 22 }}>&nbsp;</div></div>
          ))}
        </div>
      </RequireAuth>
    );
  }

  const players = data.players;
  const topMoney = [...players].sort((a, b) => b.balance - a.balance).slice(0, 10);
  const topKills = [...players].sort((a, b) => b.kills - a.kills).slice(0, 10);
  const topKdr = [...players].sort((a, b) => kdrOf(b) - kdrOf(a) || b.kills - a.kills).slice(0, 10);
  const topPlaytime = [...players].sort((a, b) => b.playtimeTicks - a.playtimeTicks).slice(0, 10);
  const topQuests = [...players].sort((a, b) => b.questPoints - a.questPoints).slice(0, 10);
  const clans = clanRows(players);

  return (
    <RequireAuth>
      <PageHead title="Leaderboards" sub="Same boards as the Island Lobby holograms — live from player data." />

      <div className="grid grid-2">
        <Board title="TOP MONEY" rows={topMoney} empty="No players yet." value={(p) => formatBalance(p.balance)} />
        <Board title="TOP KILLS" rows={topKills} empty="No kills yet." value={(p) => String(p.kills)} />
        <Board title="TOP KDR" rows={topKdr} empty="No kills yet." value={(p) => kdrOf(p).toFixed(2)} />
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
          <EmptyState icon={<Trophy size={26} />} title="No clans yet" text="The board will fill in once a clan is created." />
        ) : (
          <div className="table-wrap">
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
          </div>
        )}
        <p className="small muted">Ranked by KDR (kills ÷ deaths), ties broken by total kills — same rule as the in-game board.</p>
      </div>
    </RequireAuth>
  );
}
