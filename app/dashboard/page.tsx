// Dashboard Command Center. Every number below comes from the live
// Supabase sync (30s VPS sync + 15s panel poll + Realtime). No CPU,
// memory, storage or historical chart is invented because the sync
// does not currently provide those metrics.
"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowRight,
  Check,
  Clock3,
  Coins,
  Copy,
  Eye,
  Gauge,
  Map as MapIcon,
  RefreshCw,
  Server,
  Terminal,
  Trophy,
  Users,
} from "lucide-react";
import { EmptyState, OnlineDot, PageHead, PlayerAvatar, RankBadge, RequireAuth, Skeleton, StatCard } from "@/components/ui";
import { AdminEventSummaryCard, AnnouncementSummaryCard } from "@/components/announcement-card";
import { ServerPowerControls } from "@/components/server-power";
import { useAuth } from "@/lib/auth";
import { useData } from "@/lib/store";
import { formatBalance, isAdminRole, type Player } from "@/lib/types";

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn-ghost btn-sm"
      style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
      title={`Copy ${label}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          const textarea = document.createElement("textarea");
          textarea.value = text;
          document.body.appendChild(textarea);
          textarea.select();
          document.execCommand("copy");
          document.body.removeChild(textarea);
        }
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check size={14} /> : <Copy size={14} />}
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

function TpsBar({ label, value }: { label: string; value: number }) {
  const pct = Math.max(0, Math.min(100, (value / 20) * 100));
  const tone = value >= 19 ? "var(--green)" : value >= 15 ? "var(--amber)" : "var(--red)";
  return (
    <div style={{ marginBottom: 13 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13, marginBottom: 5 }}>
        <span className="muted">{label}</span>
        <strong>{value.toFixed(1)} / 20</strong>
      </div>
      <div style={{ height: 8, borderRadius: 99, background: "#10101b", overflow: "hidden" }} aria-label={`${label}: ${value.toFixed(1)} of 20`}>
        <div style={{ width: `${pct}%`, height: "100%", background: tone, borderRadius: 99, transition: "width 220ms ease" }} />
      </div>
    </div>
  );
}

function RankWidget({ title, players, value }: { title: string; players: Player[]; value: (player: Player) => string }) {
  return (
    <section className="card" style={{ marginBottom: 0 }}>
      <div className="card-head">
        <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}><Trophy size={18} /> {title}</h2>
        <Link href="/leaderboards" className="small">View all →</Link>
      </div>
      {players.length === 0 ? (
        <EmptyState title="No ranked players yet" text="This widget fills from live player data." />
      ) : (
        <div className="rank-list">
          {players.map((player, index) => (
            <Link key={player.uuid} href={`/players/${player.uuid}`} className={`rank-row top-${index + 1}`}>
              <span className="rank-number">#{index + 1}</span>
              <PlayerAvatar uuid={player.uuid} name={player.name} size={32} />
              <span className="grow"><strong>{player.name}</strong><span className="muted small"> · {player.rank}</span></span>
              <strong>{value(player)}</strong>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const { data, loading, refresh } = useData();
  const isAdmin = isAdminRole(user?.role);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshedAt, setRefreshedAt] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  async function onRefresh() {
    setRefreshing(true);
    try {
      await refresh();
      setRefreshedAt(new Date().toLocaleTimeString());
    } finally {
      setRefreshing(false);
    }
  }

  const onlinePlayers = useMemo(() => (data?.players ?? []).filter((player) => player.online), [data]);
  const totalEconomy = useMemo(() => (data?.players ?? []).reduce((sum, player) => sum + player.balance, 0), [data]);
  const topMoney = useMemo(() => [...(data?.players ?? [])].sort((a, b) => b.balance - a.balance).slice(0, 5), [data]);
  const topKills = useMemo(() => [...(data?.players ?? [])].sort((a, b) => b.kills - a.kills).slice(0, 5), [data]);
  const recentPlayers = useMemo(
    () => [...(data?.players ?? [])].sort((a, b) => new Date(b.lastSeen).getTime() - new Date(a.lastSeen).getTime()).slice(0, 5),
    [data],
  );
  const tps = data?.server.tps ?? [0, 0, 0];
  const lastSync = data?.server.lastSync ? new Date(data.server.lastSync) : null;
  const syncAgeSeconds = lastSync ? Math.max(0, Math.round((now.getTime() - lastSync.getTime()) / 1000)) : null;

  return (
    <RequireAuth>
      <PageHead
        title={`Welcome back, ${user?.name ?? "Admin"}`}
        sub="Nexora Minecraft Network — live server command center."
        actions={
          <>
            <span className="muted small" style={{ textAlign: "right" }}>
              {now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
              <br />{now.toLocaleTimeString()}
            </span>
            <button className="btn-primary" onClick={onRefresh} disabled={refreshing || loading} style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
              <RefreshCw size={15} className={refreshing ? "spin" : undefined} />
              {refreshing ? "Refreshing…" : "Refresh"}
            </button>
            {refreshedAt ? <span className="muted small">Updated {refreshedAt}</span> : null}
          </>
        }
      />

      {loading || !data ? (
        <>
          <div className="card status-hero"><Skeleton height={42} width="42%" /><div style={{ marginTop: 18 }}><Skeleton height={18} width="68%" /></div><div className="status-metrics">{[0,1,2,3].map((i) => <Skeleton key={i} height={74} />)}</div></div>
          <div className="grid grid-4">{[0,1,2,3].map((i) => <div key={i} className="card"><Skeleton height={26} /><div style={{ marginTop: 12 }}><Skeleton height={14} width="60%" /></div></div>)}</div>
        </>
      ) : (
        <>
          <section className={`card status-hero ${data.server.online ? "" : "offline"}`} aria-label="Server status">
            <div className="status-hero-main">
              <div style={{ display: "flex", gap: 16, alignItems: "center", minWidth: 0 }}>
                <div className="status-orb"><Server size={30} /></div>
                <div style={{ minWidth: 0 }}>
                  <div className="eyebrow" style={{ color: data.server.online ? "#86efac" : "#fca5a5" }}>Server Status</div>
                  <h2 className="status-title">{data.server.online ? "Server Online" : "Server Offline"}</h2>
                  <div className="muted">
                    {data.server.name} · {data.server.version} · Java + Bedrock crossplay
                  </div>
                </div>
              </div>
              <div style={{ textAlign: "right" }}>
                <span className={`status-pill ${data.server.online ? "on" : "off"}`} style={{ fontSize: 14, padding: "8px 14px" }}>
                  <span className={`dot ${data.server.online ? "dot-on" : "dot-off"}`} />
                  {data.server.online ? "ONLINE" : "OFFLINE"}
                </span>
                <div className="small muted" style={{ marginTop: 9 }}>
                  Last synchronized: {lastSync ? lastSync.toLocaleString() : "—"}
                  {syncAgeSeconds !== null ? ` (${syncAgeSeconds}s ago)` : ""}
                </div>
              </div>
            </div>
            <div className="status-metrics">
              <div className="status-metric"><div className="label">Players Online</div><div className="value">{data.server.playersOnline} / {data.server.maxPlayers}</div><div className="small muted">{onlinePlayers.length} visible in player sync</div></div>
              <div className="status-metric"><div className="label">Server TPS</div><div className="value" style={{ color: tps[0] >= 19 ? "var(--green)" : tps[0] >= 15 ? "var(--amber)" : "var(--red)" }}>{tps[0]?.toFixed(1) ?? "—"}</div><div className="small muted">5m {tps[1]?.toFixed(1) ?? "—"} · 15m {tps[2]?.toFixed(1) ?? "—"}</div></div>
              <div className="status-metric"><div className="label">Server Uptime</div><div className="value">{data.server.uptime || "—"}</div><div className="small muted">Reported by VPS sync</div></div>
              <div className="status-metric"><div className="label">Total Economy</div><div className="value">{formatBalance(totalEconomy)}</div><div className="small muted">Across {data.players.length} registered players</div></div>
            </div>
          </section>

          <div className="grid grid-4" style={{ marginBottom: 16 }}>
            <StatCard icon={<Users size={20} />} tone="violet" value={onlinePlayers.length} label="Players Online" sub={`${data.server.playersOnline} / ${data.server.maxPlayers} slots`} status={data.server.online ? "online" : "offline"} />
            <StatCard icon={<Gauge size={20} />} tone="green" value={tps[0]?.toFixed(1) ?? "—"} label="Server TPS (1m)" sub={`5m ${tps[1]?.toFixed(1) ?? "—"} · 15m ${tps[2]?.toFixed(1) ?? "—"}`} status={tps[0] >= 19 ? "online" : tps[0] >= 15 ? "warning" : "offline"} />
            <StatCard icon={<Coins size={20} />} tone="amber" value={formatBalance(totalEconomy)} label="Total Economy" sub={`Across ${data.players.length} players`} status="neutral" />
            <StatCard icon={<Clock3 size={20} />} tone="cyan" value={data.server.uptime || "—"} label="Server Uptime" sub={lastSync ? `Synced ${lastSync.toLocaleTimeString()}` : "Waiting for sync"} status={data.server.online ? "online" : "offline"} />
          </div>

          {isAdmin && (
            <div className="summary-grid" style={{ marginBottom: 16 }}>
              <AnnouncementSummaryCard />
              <AdminEventSummaryCard />
            </div>
          )}

          <div className="grid grid-2" style={{ marginBottom: 16 }}>
            <section className="card" style={{ marginBottom: 0 }}>
              <div className="card-head">
                <div><h2>Live Players</h2><p className="muted small" style={{ margin: 0 }}>{onlinePlayers.length} online now</p></div>
                <Link href="/players" className="small">View all →</Link>
              </div>
              {onlinePlayers.length === 0 ? (
                <EmptyState icon={<Users size={28} />} title="No players online" text="Online players will appear here from the live sync." />
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Player</th><th>Rank</th><th>Balance</th><th>Status</th><th><span className="sr-only">Action</span></th></tr></thead>
                    <tbody>
                      {onlinePlayers.map((player) => (
                        <tr key={player.uuid}>
                          <td><span className="player-cell"><PlayerAvatar uuid={player.uuid} name={player.name} size={32} /><strong>{player.name}</strong></span></td>
                          <td><RankBadge group={player.group} /></td>
                          <td>{formatBalance(player.balance)}</td>
                          <td><OnlineDot online={player.online} /></td>
                          <td><Link className="icon-link-btn" href={`/players/${player.uuid}`} aria-label={`Open ${player.name} details`}><Eye size={15} /> Detail</Link></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="card" style={{ marginBottom: 0 }}>
              <div className="card-head">
                <div><h2>Server Performance</h2><p className="muted small" style={{ margin: 0 }}>Live TPS only — no invented history or hardware graph.</p></div>
                <Activity size={20} color="var(--cyan)" />
              </div>
              <TpsBar label="TPS — last 1 minute" value={tps[0] ?? 0} />
              <TpsBar label="TPS — last 5 minutes" value={tps[1] ?? 0} />
              <TpsBar label="TPS — last 15 minutes" value={tps[2] ?? 0} />
              <div className="banner info" style={{ margin: "14px 0 0" }}>
                CPU, memory and storage are not in the current sync, so this panel does not fabricate them.
              </div>
            </section>
          </div>

          <div className="grid grid-2" style={{ marginBottom: 16 }}>
            <RankWidget title="Top Money" players={topMoney} value={(player) => formatBalance(player.balance)} />
            <RankWidget title="Top Kills" players={topKills} value={(player) => `${player.kills} kills`} />
          </div>

          <div className="grid grid-2">
            <section className="card" style={{ marginBottom: 0 }}>
              <h2>Server Information</h2>
              <p className="muted small" style={{ marginTop: -6 }}><OnlineDot online={data.server.online} /> <strong style={{ color: "var(--text)" }}>{data.server.name}</strong> — {data.server.version}</p>
              <dl className="kv">
                <dt>Java</dt><dd><code>{data.server.java}</code> <CopyButton text={data.server.java} label="Java address" /></dd>
                <dt>Bedrock</dt><dd><code>{data.server.bedrock}</code> <CopyButton text={data.server.bedrock} label="Bedrock address" /></dd>
                <dt>Version</dt><dd>{data.server.version}</dd>
                <dt>Crossplay</dt><dd>Java + Bedrock (Geyser + Floodgate)</dd>
                <dt>Uptime</dt><dd>{data.server.uptime || "—"}</dd>
                <dt>Last sync</dt><dd>{lastSync ? lastSync.toLocaleString() : "—"}</dd>
              </dl>
              <p className="small muted" style={{ marginTop: 12 }}>{data.server.motd}</p>
              <div style={{ borderTop: "1px solid var(--border)", paddingTop: 4 }}>
                <h3 style={{ marginTop: 12 }}>Server Power</h3>
                <p className="small muted">Start, Restart and Stop use the protected relay path and always ask for confirmation.</p>
                <ServerPowerControls compact />
              </div>
            </section>

            <section className="card" style={{ marginBottom: 0 }}>
              <div className="card-head">
                <div><h2>Recent Player Activity</h2><p className="muted small" style={{ margin: 0 }}>Most recently seen players from live data.</p></div>
                <Link href="/players" className="small">Players →</Link>
              </div>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Player</th><th>Last seen</th><th>Kills</th><th>Balance</th><th>Status</th></tr></thead>
                  <tbody>
                    {recentPlayers.map((player) => (
                      <tr key={player.uuid}>
                        <td><Link href={`/players/${player.uuid}`} className="player-cell" style={{ color: "var(--text)" }}><PlayerAvatar uuid={player.uuid} name={player.name} size={28} /><strong>{player.name}</strong></Link></td>
                        <td className="small">{player.lastSeen ? new Date(player.lastSeen).toLocaleString() : "—"}</td>
                        <td>{player.kills}</td>
                        <td>{formatBalance(player.balance)}</td>
                        <td><OnlineDot online={player.online} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <h3 className="mt">Quick Actions</h3>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {isAdmin && <Link href="/players" className="btn-secondary"><Users size={15} /> Manage Players</Link>}
                {isAdmin && <Link href="/console" className="btn-secondary"><Terminal size={15} /> Open Console</Link>}
                {isAdmin && <Link href="/map" className="btn-secondary"><MapIcon size={15} /> Live Map</Link>}
                <Link href="/economy" className="btn-secondary"><Coins size={15} /> View Economy</Link>
                <Link href="/leaderboards" className="btn-secondary">Leaderboards <ArrowRight size={15} /></Link>
              </div>
            </section>
          </div>
        </>
      )}
      <style jsx>{`.spin { animation: dashboard-spin 0.8s linear infinite; } @keyframes dashboard-spin { to { transform: rotate(360deg); } } .sr-only { position:absolute; width:1px; height:1px; overflow:hidden; clip:rect(0,0,0,0); }`}</style>
    </RequireAuth>
  );
}
