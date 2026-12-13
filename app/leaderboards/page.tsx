// Leaderboards — computed from real synced player data. TOP CLANS is
// an honest empty state until clan data exists.
"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Clock3, Coins, Crosshair, Shield, Swords, Trophy } from "lucide-react";
import { EmptyState, PageHead, PlayerAvatar, RankBadge, RequireAuth, Skeleton } from "@/components/ui";
import { useData } from "@/lib/store";
import { formatBalance, type Player } from "@/lib/types";

type BoardId = "money" | "kills" | "playtime" | "quests" | "kdr" | "clans";

interface ClanRow { name: string; kills: number; deaths: number; kdr: number; members: number }

function kdrOf(player: Player): number {
  return player.deaths === 0 ? player.kills : player.kills / player.deaths;
}

function clanRows(players: Player[]): ClanRow[] {
  const byClan = new Map<string, { kills: number; deaths: number; members: number }>();
  for (const player of players) {
    if (!player.clan) continue;
    const current = byClan.get(player.clan) ?? { kills: 0, deaths: 0, members: 0 };
    current.kills += player.kills;
    current.deaths += player.deaths;
    current.members += 1;
    byClan.set(player.clan, current);
  }
  return Array.from(byClan.entries())
    .map(([name, stats]) => ({ name, ...stats, kdr: stats.deaths === 0 ? stats.kills : stats.kills / stats.deaths }))
    .sort((a, b) => b.kdr - a.kdr || b.kills - a.kills)
    .slice(0, 10);
}

function Podium({ rows, value }: { rows: Player[]; value: (player: Player) => string }) {
  const card = (player: Player | undefined, rank: number, cls: string) => (
    <div className={`card podium-card ${cls}`} style={{ marginBottom: 0 }}>
      <div className="podium-rank">#{rank}</div>
      {player ? (
        <>
          <div style={{ display: "flex", justifyContent: "center", marginTop: 8 }}><PlayerAvatar uuid={player.uuid} name={player.name} size={52} /></div>
          <div className="podium-name"><Link href={`/players/${player.uuid}`}>{player.name}</Link></div>
          <div style={{ marginTop: 5 }}><RankBadge group={player.group} /></div>
          <div className="podium-value">{value(player)}</div>
        </>
      ) : (
        <EmptyState title="No player" text="This rank is currently empty." />
      )}
    </div>
  );
  return <div className="podium">{card(rows[1], 2, "second")}{card(rows[0], 1, "first")}{card(rows[2], 3, "third")}</div>;
}

export default function LeaderboardsPage() {
  const { data, loading } = useData();
  const [active, setActive] = useState<BoardId>("money");
  const players = data?.players ?? [];

  const boards = useMemo(() => ({
    money: [...players].sort((a, b) => b.balance - a.balance).slice(0, 10),
    kills: [...players].sort((a, b) => b.kills - a.kills).slice(0, 10),
    playtime: [...players].sort((a, b) => b.playtimeTicks - a.playtimeTicks).slice(0, 10),
    quests: [...players].sort((a, b) => b.questPoints - a.questPoints).slice(0, 10),
    kdr: [...players].sort((a, b) => kdrOf(b) - kdrOf(a) || b.kills - a.kills).slice(0, 10),
  }), [players]);
  const clans = useMemo(() => clanRows(players), [players]);

  const tabs: { id: BoardId; label: string; icon: React.ReactNode; value: (player: Player) => string; empty: string }[] = [
    { id: "money", label: "TOP MONEY", icon: <Coins size={16} />, value: (player) => formatBalance(player.balance), empty: "No player balances yet." },
    { id: "kills", label: "TOP KILLS", icon: <Swords size={16} />, value: (player) => `${player.kills} kills`, empty: "No kills recorded yet." },
    { id: "playtime", label: "TOP PLAYTIME", icon: <Clock3 size={16} />, value: (player) => player.playtimeFormatted || "—", empty: "No playtime recorded yet." },
    { id: "quests", label: "TOP QUESTS", icon: <Trophy size={16} />, value: (player) => `${player.questPoints} pts`, empty: "No quest points yet." },
    { id: "kdr", label: "TOP KDR", icon: <Crosshair size={16} />, value: (player) => kdrOf(player).toFixed(2), empty: "No KDR data yet." },
    { id: "clans", label: "TOP CLANS", icon: <Shield size={16} />, value: () => "", empty: "No clans have been created yet." },
  ];
  const current = tabs.find((tab) => tab.id === active) ?? tabs[0];
  const rows = active === "clans" ? [] : boards[active];

  return (
    <RequireAuth>
      <PageHead title="Leaderboards" sub="Rankings computed from the same live player data as the Lobby hologram boards." />
      <div className="tabs" role="tablist" aria-label="Leaderboard categories">
        {tabs.map((tab) => (
          <button key={tab.id} type="button" role="tab" aria-selected={active === tab.id} className={active === tab.id ? "active" : ""} onClick={() => setActive(tab.id)}>
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      {loading || !data ? (
        <div className="card"><Skeleton height={28} width="40%" /><div style={{ marginTop: 16 }}><Skeleton height={180} /></div></div>
      ) : active === "clans" ? (
        <section className="card">
          <div className="card-head"><div><h2>TOP CLANS</h2><p className="muted small" style={{ margin: 0 }}>Ranked by KDR, ties broken by total kills.</p></div><span className="badge">{clans.length} clans</span></div>
          {clans.length === 0 ? (
            <EmptyState icon={<Shield size={34} />} title="No clans have been created yet" text="When players create clans, real clan rankings will appear here automatically. No fake clans are invented." />
          ) : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Rank</th><th>Clan</th><th>Members</th><th>KDR</th><th>Kills</th><th>Deaths</th></tr></thead>
                <tbody>{clans.map((clan, index) => <tr key={clan.name} style={{ cursor: "default" }}><td><span className="rank-number">#{index + 1}</span></td><td><strong>{clan.name}</strong></td><td>{clan.members}</td><td>{clan.kdr.toFixed(2)}</td><td>{clan.kills}</td><td>{clan.deaths}</td></tr>)}</tbody>
              </table>
            </div>
          )}
        </section>
      ) : rows.length === 0 ? (
        <div className="card"><EmptyState icon={<Trophy size={32} />} title={current.label} text={current.empty} /></div>
      ) : (
        <section className="card">
          <div className="card-head">
            <div><div className="eyebrow">Live ranking</div><h2>{current.label}</h2></div>
            <span className="badge badge-violet">TOP {rows.length}</span>
          </div>
          <Podium rows={rows.slice(0, 3)} value={current.value} />
          <div className="table-wrap">
            <table>
              <thead><tr><th>Rank</th><th>Player</th><th>Rank Group</th><th>Metric</th><th>Status</th></tr></thead>
              <tbody>
                {rows.map((player, index) => (
                  <tr key={player.uuid} style={index < 3 ? { background: "rgba(139,92,246,0.055)" } : undefined}>
                    <td><span className="rank-number" style={index === 0 ? { color: "#fbbf24", borderColor: "rgba(245,158,11,0.45)", background: "var(--amber-dim)" } : undefined}>#{index + 1}</span></td>
                    <td><Link href={`/players/${player.uuid}`} className="player-cell" style={{ color: "var(--text)" }}><PlayerAvatar uuid={player.uuid} name={player.name} size={34} /><strong>{player.name}</strong></Link></td>
                    <td><RankBadge group={player.group} /></td>
                    <td><strong>{current.value(player)}</strong></td>
                    <td><span className={`dot ${player.online ? "dot-on" : "dot-off"}`} />{player.online ? "Online" : "Offline"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </RequireAuth>
  );
}
