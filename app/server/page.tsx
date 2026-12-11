// Server Details — public info, visible to admins and normal users alike.
"use client";

import { RequireAuth, OnlineDot } from "@/components/ui";
import { ServerPowerControls } from "@/components/server-power";
import { useData } from "@/lib/store";

export default function ServerPage() {
  const { data, loading } = useData();
  return (
    <RequireAuth>
      <div className="page-head">
        <h1>Server Details</h1>
      </div>
      {loading || !data ? (
        <p className="muted">Loading server details…</p>
      ) : (
        <>
          <div className="grid grid-2">
            <div className="card">
              <h2>{data.server.name}</h2>
              <dl className="kv">
                <dt>Status</dt>
                <dd>
                  <OnlineDot online={data.server.online} />
                </dd>
                <dt>MOTD</dt>
                <dd>{data.server.motd}</dd>
                <dt>Version</dt>
                <dd>{data.server.version}</dd>
                <dt>Java</dt>
                <dd>
                  <code>{data.server.java}</code>
                </dd>
                <dt>Bedrock</dt>
                <dd>
                  <code>{data.server.bedrock}</code>
                </dd>
                <dt>Players</dt>
                <dd>
                  {data.server.playersOnline} / {data.server.maxPlayers}
                </dd>
                <dt>TPS (1m / 5m / 15m)</dt>
                <dd>{data.server.tps.map((t) => t.toFixed(1)).join(" / ")}</dd>
                <dt>Uptime</dt>
                <dd>{data.server.uptime}</dd>
                <dt>World seed</dt>
                <dd>
                  <code>{data.server.seed}</code>
                </dd>
                <dt>Last sync</dt>
                <dd>{data.server.lastSync ? new Date(data.server.lastSync).toLocaleString() : "—"}</dd>
              </dl>
            </div>
            <div className="card">
              <h2>World Info</h2>
              <dl className="kv">
                <dt>World</dt>
                <dd>world (Overworld), world_nether, world_the_end</dd>
                <dt>Spawn</dt>
                <dd>Island Lobby — X 1718, Y 79, Z −1206</dd>
                <dt>Crossplay</dt>
                <dd>Java + Bedrock (Geyser + Floodgate)</dd>
                <dt>Auth</dt>
                <dd>AuthMeReloaded (offline-mode + login)</dd>
                <dt>Economy</dt>
                <dd>Vault + EssentialsX — see Economy page</dd>
                <dt>Backups</dt>
                <dd>Daily, 7 kept (systemd on VPS Rocky)</dd>
              </dl>
            </div>
          </div>

          <ServerPowerControls />

          <div className="card">
            <h2>Plugins ({data.server.plugins.length})</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Name</th>
                    <th>Version</th>
                  </tr>
                </thead>
                <tbody>
                  {data.server.plugins.map((p, i) => (
                    <tr key={p.name} style={{ cursor: "default" }}>
                      <td>{i + 1}</td>
                      <td>{p.name}</td>
                      <td>
                        <code className="small">{p.version}</code>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </RequireAuth>
  );
}
