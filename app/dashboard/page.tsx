// Dashboard: welcome, server info, live stats, performance, live
// players, recent activity, quick actions. All values come from the
// live Supabase data — nothing here is fabricated.
"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Activity,
  Check,
  Coins,
  Copy,
  Gauge,
  RefreshCw,
  Users,
} from "lucide-react";
import { OnlineDot, PageHead, RequireAuth, StatCard, StatusPill } from "@/components/ui";
import { AnnouncementCard } from "@/components/announcement-card";
import { ServerPowerControls } from "@/components/server-power";
import { useAuth } from "@/lib/auth";
import { useData } from "@/lib/store";
import { formatBalance, isAdminRole } from "@/lib/types";

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className="btn-ghost btn-sm"
      style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
      title={`Copy ${label}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          const ta = document.createElement("textarea");
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          document.body.removeChild(ta);
        }
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check size={14} /> : <Copy size={14} />}
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

/** TPS bar for one window (1m / 5m / 15m) — real values only, no chart
 * fabrication. TPS is out of 20. */
function TpsBar({ label, value }: { label: string; value: number }) {
  const pct = Math.max(0, Math.min(100, (value / 20) * 100));
  const tone = value >= 19 ? "var(--green)" : value >= 15 ? "var(--amber)" : "var(--red)";
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 5 }}>
        <span className="muted">{label}</span>
        <strong>{value.toFixed(1)} / 20</strong>
      </div>
      <div style={{ height: 8, borderRadius: 99, background: "var(--bg-2)", overflow: "hidden" }}>
        <div style={{ width: `${pct}%`, height: "100%", background: tone, borderRadius: 99, transition: "width 0.3s ease" }} />
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const { data, loading, refresh } = useData();
  const isAdmin = isAdminRole(user?.role);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshedAt, setRefreshedAt] = useState<string | null>(null);

  async function onRefresh() {
    setRefreshing(true);
    try {
      await refresh();
      setRefreshedAt(new Date().toLocaleTimeString());
    } finally {
      setRefreshing(false);
    }
  }

  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const onlinePlayers = (data?.players ?? []).filter((p) => p.online);
  const totalEconomy = (data?.players ?? []).reduce((s, p) => s + p.balance, 0);
  const tps = data?.server.tps ?? [0, 0, 0];

  return (
    <RequireAuth>
      <PageHead
        title={`Welcome back, ${user?.name ?? "Admin"}`}
        sub="Here's what's happening with your Chyrx Minecraft server."
        actions={
          <>
            <span className="muted small">{today}</span>
            <StatusPill />
            <button className="btn-primary" onClick={onRefresh} disabled={refreshing || loading}>
              <RefreshCw size={15} style={{ verticalAlign: "-2px", marginRight: 6 }} />
              {refreshing ? "Refreshing…" : "Refresh"}
            </button>
            {refreshedAt ? <span className="muted small">Updated {refreshedAt}</span> : null}
          </>
        }
      />

      {loading || !data ? (
        <div className="grid grid-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="card"><div className="skeleton" style={{ height: 26 }}>&nbsp;</div><div className="skeleton mt" style={{ height: 14, width: "60%" }}>&nbsp;</div></div>
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-4">
            <StatCard icon={<Users size={20} />} tone="violet" value={onlinePlayers.length} label="Players Online" sub={`${data.server.playersOnline} / ${data.server.maxPlayers} slots`} />
            <StatCard icon={<Gauge size={20} />} tone="green" value={tps[0]?.toFixed(1) ?? "—"} label="Server TPS (1m)" sub={`5m ${tps[1]?.toFixed(1) ?? "—"} · 15m ${tps[2]?.toFixed(1) ?? "—"}`} />
            <StatCard icon={<Activity size={20} />} tone="cyan" value={data.players.length} label="Total Registered Players" sub={`${onlinePlayers.length} online now`} />
            <StatCard icon={<Coins size={20} />} tone="amber" value={formatBalance(totalEconomy)} label="Total Economy Balance" sub={`Across ${data.players.length} players`} />
          </div>

          {isAdmin && <AnnouncementCard />}

          <div className="grid grid-2">
            <div className="card">
              <h2>Server Information</h2>
              <p className="muted small" style={{ marginTop: -6 }}>
                <OnlineDot online={data.server.online} /> <strong style={{ color: "var(--text)" }}>{data.server.name}</strong> — {data.server.version}
              </p>
              <dl className="kv">
                <dt>Java</dt>
                <dd>
                  <code>{data.server.java}</code> <CopyButton text={data.server.java} label="Java address" />
                </dd>
                <dt>Bedrock</dt>
                <dd>
                  <code>{data.server.bedrock}</code> <CopyButton text={data.server.bedrock} label="Bedrock address" />
                </dd>
                <dt>Version</dt>
                <dd>{data.server.version}</dd>
                <dt>Crossplay</dt>
                <dd>Java + Bedrock (Geyser + Floodgate)</dd>
                <dt>Uptime</dt>
                <dd>{data.server.uptime || "—"}</dd>
                <dt>Last sync</dt>
                <dd>{data.server.lastSync ? new Date(data.server.lastSync).toLocaleString() : "—"}</dd>
              </dl>
              <p className="small muted" style={{ marginTop: 12, marginBottom: 0 }}>{data.server.motd}</p>
              <ServerPowerControls compact />
            </div>

            <div className="card">
              <h2>Server Performance</h2>
              <p className="small muted" style={{ marginTop: -6 }}>
                TPS (ticks per second) from the live server — 20.0 is perfect. No historical chart is stored, so
                only the live 1m / 5m / 15m values are shown.
              </p>
              <TpsBar label="TPS — last 1 minute" value={tps[0] ?? 0} />
              <TpsBar label="TPS — last 5 minutes" value={tps[1] ?? 0} />
              <TpsBar label="TPS — last 15 minutes" value={tps[2] ?? 0} />
              <p className="small muted">
                Players online: <strong style={{ color: "var(--text)" }}>{data.server.playersOnline} / {data.server.maxPlayers}</strong>
                {" · "}Total players: <strong style={{ color: "var(--text)" }}>{data.players.length}</strong>
              </p>
              <h3 className="mt">Quick Actions</h3>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {isAdmin && (
                  <>
                    <Link href="/players" className="btn-secondary">Manage Players</Link>
                    <Link href="/console" className="btn-secondary">Open Console</Link>
                  </>
                )}
                <Link href="/economy" className="btn-secondary">View Economy</Link>
                <Link href="/players" className="btn-secondary">Manage Inventory</Link>
                <Link href="/map" className="btn-secondary">Live Map</Link>
              </div>
            </div>
          </div>

          <div className="grid grid-2">
            <div className="card">
              <h2>
                Live Players <span className="muted small">({onlinePlayers.length} online)</span>
              </h2>
              {onlinePlayers.length === 0 ? (
                <p className="muted">No players online right now.</p>
              ) : (
                <div>
                  {onlinePlayers.map((p) => (
                    <div key={p.uuid} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
                      <Link href={`/players/${p.uuid}`} style={{ display: "inline-flex", alignItems: "center", gap: 10, color: "var(--text)", flex: 1, minWidth: 0 }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                          <span style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</span>
                        </span>
                      </Link>
                      <span className="muted small">{p.rank}</span>
                      <OnlineDot online={p.online} />
                    </div>
                  ))}
                </div>
              )}
              <p className="mt" style={{ marginBottom: 0 }}>
                <Link href="/players">View All Players →</Link>
              </p>
            </div>

            <div className="card">
              <h2>Recent Activity</h2>
              <p className="small muted" style={{ marginTop: -6 }}>Players most recently seen, from live data.</p>
              <table>
                <thead>
                  <tr>
                    <th>Player</th>
                    <th>Last seen</th>
                    <th>Kills</th>
                    <th>Balance</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {[...data.players]
                    .sort((a, b) => new Date(b.lastSeen).getTime() - new Date(a.lastSeen).getTime())
                    .slice(0, 5)
                    .map((p) => (
                      <tr key={p.uuid} onClick={() => (window.location.href = `/players/${p.uuid}`)}>
                        <td>{p.name}</td>
                        <td>{p.lastSeen ? new Date(p.lastSeen).toLocaleString() : "—"}</td>
                        <td>{p.kills}</td>
                        <td>{formatBalance(p.balance)}</td>
                        <td>
                          <OnlineDot online={p.online} />
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
              <p className="small muted mt" style={{ marginBottom: 0 }}>
                Richest: {[...data.players].sort((a, b) => b.balance - a.balance)[0]?.name ?? "—"} · Most kills:{" "}
                {[...data.players].sort((a, b) => b.kills - a.kills)[0]?.name ?? "—"}
              </p>
            </div>
          </div>

          <div className="card">
            <h2>
              Leaderboards <Link href="/leaderboards" className="small">View all →</Link>
            </h2>
            <div className="grid grid-2">
              <div>
                <h3 className="small muted">TOP MONEY</h3>
                {[...data.players]
                  .sort((a, b) => b.balance - a.balance)
                  .slice(0, 3)
                  .map((p, i) => (
                    <p key={p.uuid} className="small" style={{ margin: "4px 0" }}>
                      {i + 1}. <Link href={`/players/${p.uuid}`}>{p.name}</Link> — {formatBalance(p.balance)}
                    </p>
                  ))}
              </div>
              <div>
                <h3 className="small muted">TOP KILLS</h3>
                {[...data.players]
                  .sort((a, b) => b.kills - a.kills)
                  .slice(0, 3)
                  .map((p, i) => (
                    <p key={p.uuid} className="small" style={{ margin: "4px 0" }}>
                      {i + 1}. <Link href={`/players/${p.uuid}`}>{p.name}</Link> — {p.kills} kills
                    </p>
                  ))}
              </div>
            </div>
          </div>
        </>
      )}
    </RequireAuth>
  );
}
