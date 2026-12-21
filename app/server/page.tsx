// Server Details — live status plus configured network information.
// The world seed is deliberately never displayed.
"use client";

import { useMemo, useState } from "react";
import { Check, Copy, Gauge, Globe2, Map as MapIcon, Search, Server, Settings2, Users } from "lucide-react";
import { EmptyState, OnlineDot, PageHead, RequireAuth, Skeleton, StatCard } from "@/components/ui";
import { ServerPowerControls } from "@/components/server-power";
import { useData } from "@/lib/store";
import { showToast } from "@/lib/toast";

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
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        } catch {
          showToast("Clipboard unavailable in this browser.", "warn");
        }
      }}
    >
      {copied ? <Check size={14} /> : <Copy size={14} />}{copied ? "Copied" : "Copy"}
    </button>
  );
}

export default function ServerPage() {
  const { data, loading } = useData();
  const [pluginQuery, setPluginQuery] = useState("");
  const plugins = useMemo(() => {
    const q = pluginQuery.trim().toLowerCase();
    return (data?.server.plugins ?? []).filter((plugin) => !q || plugin.name.toLowerCase().includes(q) || plugin.version.toLowerCase().includes(q));
  }, [data, pluginQuery]);

  return (
    <RequireAuth>
      <PageHead title="Server Details" sub="Nexora Minecraft Network — connection, worlds, live status and server settings." />
      {loading || !data ? (
        <div className="grid grid-2">{[0,1].map((i) => <div key={i} className="card"><Skeleton height={24} /><div style={{ marginTop: 14 }}><Skeleton height={18} width="70%" /></div></div>)}</div>
      ) : (
        <>
          <div className="grid grid-4" style={{ marginBottom: 16 }}>
            <StatCard icon={<Server size={20} />} tone={data.server.online ? "green" : "amber"} value={data.server.online ? "Online" : "Offline"} label="Server Status" sub={data.server.version} status={data.server.online ? "online" : "offline"} />
            <StatCard icon={<Users size={20} />} tone="violet" value={`${data.server.playersOnline} / ${data.server.maxPlayers}`} label="Players Online" sub={`${data.players.length} registered`} status={data.server.online ? "online" : "offline"} />
            <StatCard icon={<Gauge size={20} />} tone="green" value={data.server.tps[0]?.toFixed(1) ?? "—"} label="TPS (1m)" sub={`5m ${data.server.tps[1]?.toFixed(1) ?? "—"} · 15m ${data.server.tps[2]?.toFixed(1) ?? "—"}`} status={data.server.tps[0] >= 19 ? "online" : "warning"} />
            <StatCard icon={<Settings2 size={20} />} tone="cyan" value={data.server.plugins.length} label="Plugins" sub="Reported by live sync" status="neutral" />
          </div>

          <div className="config-grid">
            <section className="card" style={{ marginBottom: 0 }}>
              <div className="card-head"><div><div className="eyebrow">Connection</div><h2>{data.server.name}</h2></div><OnlineDot online={data.server.online} /></div>
              <dl className="kv">
                <dt>Java IP</dt><dd><code>{data.server.java}</code> <CopyButton text={data.server.java} label="Java address" /></dd>
                <dt>Bedrock</dt><dd><code>{data.server.bedrock}</code> <CopyButton text={data.server.bedrock} label="Bedrock address" /></dd>
                <dt>Version</dt><dd>{data.server.version}</dd>
                <dt>MOTD</dt><dd>{data.server.motd}</dd>
                <dt>Crossplay</dt><dd>Java + Bedrock (Geyser + Floodgate)</dd>
                <dt>Uptime</dt><dd>{data.server.uptime || "—"}</dd>
                <dt>Last sync</dt><dd>{data.server.lastSync ? new Date(data.server.lastSync).toLocaleString() : "—"}</dd>
              </dl>
            </section>

            <section className="card" style={{ marginBottom: 0 }}>
              <div className="card-head"><div><div className="eyebrow">Worlds</div><h2 style={{ display: "flex", gap: 8, alignItems: "center" }}><Globe2 size={19} /> World Configuration</h2></div></div>
              <dl className="kv">
                <dt>Survival</dt><dd><code>world</code> — main survival world</dd>
                <dt>Lobby</dt><dd><code>lobby</code> — Island Lobby spawn</dd>
                <dt>Nether</dt><dd><code>world_the_nether</code></dd>
                <dt>Arenas</dt><dd><code>arenas</code> — Arena, PvP and duels</dd>
                <dt>Spawn</dt><dd>Island Lobby — X 1725.5, Y 79, Z −1194.5</dd>
                <dt>End</dt><dd>Locked</dd>
                <dt>Live Map</dt><dd><a href="/map"><MapIcon size={14} style={{ verticalAlign: "-2px" }} /> Open BlueMap in panel</a></dd>
              </dl>
            </section>

            <section className="card" style={{ marginBottom: 0 }}>
              <div className="eyebrow">Settings</div>
              <h2>Server Settings</h2>
              <dl className="kv">
                <dt>Mode</dt><dd>Survival · Normal difficulty</dd>
                <dt>Max players</dt><dd>{data.server.maxPlayers}</dd>
                <dt>Authentication</dt><dd>AuthMeReloaded — cracked Java register/login</dd>
                <dt>Economy</dt><dd>Vault + EssentialsX</dd>
                <dt>Backups</dt><dd>Daily, latest 7 kept</dd>
                <dt>Auto restart</dt><dd>Daily 4:00 AM PKT with player warnings</dd>
                <dt>Data refresh</dt><dd>VPS sync 30s · Panel poll 15s · Realtime</dd>
              </dl>
            </section>

            <section className="card" style={{ marginBottom: 0 }}>
              <div className="eyebrow">Performance</div>
              <h2>Live Performance</h2>
              <dl className="kv">
                <dt>TPS 1m</dt><dd>{data.server.tps[0]?.toFixed(1) ?? "—"} / 20</dd>
                <dt>TPS 5m</dt><dd>{data.server.tps[1]?.toFixed(1) ?? "—"} / 20</dd>
                <dt>TPS 15m</dt><dd>{data.server.tps[2]?.toFixed(1) ?? "—"} / 20</dd>
                <dt>Players</dt><dd>{data.server.playersOnline} / {data.server.maxPlayers}</dd>
                <dt>Hardware</dt><dd className="muted">CPU, memory and storage are not synced, so no fake metrics are shown.</dd>
              </dl>
            </section>
          </div>

          <div style={{ marginTop: 16 }}><ServerPowerControls /></div>

          <section className="card">
            <div className="card-head">
              <div><h2>Plugins ({data.server.plugins.length})</h2><p className="muted small" style={{ margin: 0 }}>Plugin names and versions reported by the live sync.</p></div>
              <div className="search-box" style={{ flex: "0 1 300px" }}><Search size={15} /><input value={pluginQuery} onChange={(event) => setPluginQuery(event.target.value)} placeholder="Search plugins…" aria-label="Search plugins" /></div>
            </div>
            {plugins.length === 0 ? (
              <EmptyState icon={<Search size={28} />} title="No plugins match" text="Try a different search term." />
            ) : (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>#</th><th>Name</th><th>Version</th></tr></thead>
                  <tbody>{plugins.map((plugin, index) => <tr key={plugin.name} style={{ cursor: "default" }}><td>{index + 1}</td><td><strong>{plugin.name}</strong></td><td><code className="small">{plugin.version}</code></td></tr>)}</tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </RequireAuth>
  );
}
