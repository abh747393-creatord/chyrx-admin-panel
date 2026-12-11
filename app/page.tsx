// Dashboard: server status, key stats, recent activity, quick links.
"use client";

import Link from "next/link";
import { RequireAuth, OnlineDot } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useData } from "@/lib/store";
import { formatBalance } from "@/lib/types";

export default function DashboardPage() {
  const { user } = useAuth();
  const { data, loading } = useData();
  const isAdmin = user?.role === "admin";

  return (
    <RequireAuth>
      <div className="page-head">
        <h1>Dashboard</h1>
        <span className="muted small">
          {user ? `Signed in as ${user.name} (${user.role})` : ""}
        </span>
      </div>

      {loading || !data ? (
        <p className="muted">Loading server data…</p>
      ) : (
        <>
          <div className="grid grid-2">
            <div className="card">
              <h2>Server Status</h2>
              <p>
                <OnlineDot online={data.server.online} /> <strong>{data.server.name}</strong> —{" "}
                {data.server.version}
              </p>
              <dl className="kv">
                <dt>MOTD</dt>
                <dd>{data.server.motd}</dd>
                <dt>Players</dt>
                <dd>
                  {data.server.playersOnline} / {data.server.maxPlayers} online
                </dd>
                <dt>TPS (1m / 5m / 15m)</dt>
                <dd>{data.server.tps.map((t) => t.toFixed(1)).join(" / ")}</dd>
                <dt>Uptime</dt>
                <dd>{data.server.uptime}</dd>
                <dt>Java</dt>
                <dd>
                  <code>{data.server.java}</code>
                </dd>
                <dt>Bedrock</dt>
                <dd>
                  <code>{data.server.bedrock}</code>
                </dd>
                <dt>Last sync</dt>
                <dd>{data.server.lastSync ? new Date(data.server.lastSync).toLocaleString() : "—"}</dd>
              </dl>
            </div>

            <div className="card">
              <h2>At a Glance</h2>
              <div className="grid grid-3">
                <div>
                  <div className="stat-num">{data.players.length}</div>
                  <div className="stat-label">Total players</div>
                </div>
                <div>
                  <div className="stat-num">{data.players.filter((p) => p.online).length}</div>
                  <div className="stat-label">Online now</div>
                </div>
                <div>
                  <div className="stat-num" style={{ fontSize: 22, paddingTop: 6 }}>
                    {formatBalance(data.players.reduce((s, p) => s + p.balance, 0))}
                  </div>
                  <div className="stat-label">Total economy</div>
                </div>
              </div>
              <p className="small muted mt">
                Richest player:{" "}
                {[...data.players].sort((a, b) => b.balance - a.balance)[0]?.name ?? "—"} · Most kills:{" "}
                {[...data.players].sort((a, b) => b.kills - a.kills)[0]?.name ?? "—"}
              </p>
              <h3 className="mt">Quick links</h3>
              <p>
                {isAdmin && (
                  <>
                    <Link href="/players">All players</Link> · <Link href="/console">Console</Link> ·{" "}
                  </>
                )}
                <Link href="/server">Server details</Link> · <Link href="/economy">Economy</Link> ·{" "}
                <Link href="/social">Social media</Link>
              </p>
            </div>
          </div>

          <div className="card">
            <h2>Recent Activity</h2>
            <p className="small muted">
              From the audit log when live; sample activity shown in demo mode.
            </p>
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
                      <td>{new Date(p.lastSeen).toLocaleString()}</td>
                      <td>{p.kills}</td>
                      <td>{formatBalance(p.balance)}</td>
                      <td>
                        <OnlineDot online={p.online} />
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </RequireAuth>
  );
}
