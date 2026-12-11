// Server Details — public info, visible to all signed-in users.
"use client";

import { Check, Copy, Gauge, Users } from "lucide-react";
import { useState } from "react";
import { OnlineDot, PageHead, RequireAuth, StatCard } from "@/components/ui";
import { ServerPowerControls } from "@/components/server-power";
import { useData } from "@/lib/store";

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className="btn-ghost btn-sm"
      style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
      title="Copy address"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          /* clipboard unavailable — ignore */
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

export default function ServerPage() {
  const { data, loading } = useData();
  return (
    <RequireAuth>
      <PageHead title="Server Details" sub="Chyrx Minecraft server — Purpur 26.3, Java + Bedrock crossplay." />
      {loading || !data ? (
        <div className="grid grid-2">
          {[0, 1].map((i) => (
            <div key={i} className="card"><div className="skeleton" style={{ height: 22 }}>&nbsp;</div><div className="skeleton mt" style={{ height: 22 }}>&nbsp;</div></div>
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-4" style={{ marginBottom: 16 }}>
            <StatCard icon={<Users size={20} />} tone="violet" value={`${data.server.playersOnline} / ${data.server.maxPlayers}`} label="Players Online" sub={data.server.online ? "Server is online" : "Server is offline"} />
            <StatCard icon={<Gauge size={20} />} tone="green" value={data.server.tps[0]?.toFixed(1) ?? "—"} label="TPS (1m)" sub={`5m ${data.server.tps[1]?.toFixed(1) ?? "—"} · 15m ${data.server.tps[2]?.toFixed(1) ?? "—"}`} />
          </div>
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
                  <code>{data.server.java}</code> <CopyButton text={data.server.java} />
                </dd>
                <dt>Bedrock</dt>
                <dd>
                  <code>{data.server.bedrock}</code> <CopyButton text={data.server.bedrock} />
                </dd>
                <dt>Players</dt>
                <dd>
                  {data.server.playersOnline} / {data.server.maxPlayers}
                </dd>
                <dt>TPS (1m / 5m / 15m)</dt>
                <dd>{data.server.tps.map((t) => t.toFixed(1)).join(" / ")}</dd>
                <dt>Uptime</dt>
                <dd>{data.server.uptime || "—"}</dd>
                <dt>World seed</dt>
                <dd>
                  <code>{data.server.seed || "—"}</code>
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
                <dt>Live Map</dt>
                <dd>
                  BlueMap web map — <a href="http://80.225.200.239:8100/" target="_blank" rel="noreferrer">open the map</a> (port 8100)
                </dd>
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
