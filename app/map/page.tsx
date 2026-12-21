// Live Map — real BlueMap iframe through the panel's same-origin
// rewrite. World/player focus uses BlueMap's supported URL hash
// (#map:x:y:z:distance:rotation:angle:tilt:perspective).
"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { Crosshair, ExternalLink, Eye, EyeOff, LocateFixed, Map as MapIcon, Maximize2, Minus, Plus, RotateCcw, Users } from "lucide-react";
import { EmptyState, PageHead, PlayerAvatar, RankBadge, RequireAuth } from "@/components/ui";
import { useData } from "@/lib/store";
import { showToast } from "@/lib/toast";
import type { Player } from "@/lib/types";

// NOTE: /bluemap/index.html, not /bluemap/ — Next.js trailing-slash
// redirects would break BlueMap's relative asset URLs.
const MAP_BASE = "/bluemap/index.html";
const DIRECT_MAP_URL = "http://80.225.200.239:8100/";

const WORLDS = [
  { id: "world", label: "Survival", x: 0, y: 80, z: 0 },
  { id: "lobby", label: "Lobby", x: 1725, y: 79, z: -1194 },
  { id: "world_the_nether", label: "Nether", x: 0, y: 80, z: 0 },
  { id: "arenas", label: "Arenas", x: 1000, y: 121, z: 840 },
] as const;

type WorldId = (typeof WORLDS)[number]["id"];

function normalizeWorld(world: string): WorldId {
  if (world === "lobby") return "lobby";
  if (world === "arenas") return "arenas";
  if (world.includes("nether")) return "world_the_nether";
  return "world";
}

function worldLabel(world: string): string {
  return WORLDS.find((item) => item.id === normalizeWorld(world))?.label ?? world;
}

export default function MapPage() {
  const { data, loading } = useData();
  const [world, setWorld] = useState<WorldId>("world");
  const [distance, setDistance] = useState(140);
  const [focus, setFocus] = useState<{ x: number; y: number; z: number } | null>(null);
  const [selectedUuid, setSelectedUuid] = useState<string | null>(null);
  const [sidebarVisible, setSidebarVisible] = useState(true);
  const [frameKey, setFrameKey] = useState(0);
  const [frameLoading, setFrameLoading] = useState(true);
  const stageRef = useRef<HTMLDivElement>(null);

  const onlinePlayers = useMemo(() => (data?.players ?? []).filter((player) => player.online), [data]);
  const selectedPlayer = onlinePlayers.find((player) => player.uuid === selectedUuid) ?? null;
  const worldConfig = WORLDS.find((item) => item.id === world) ?? WORLDS[0];
  const point = focus ?? worldConfig;
  const mapUrl = `${MAP_BASE}#${world}:${Math.round(point.x)}:${Math.round(point.y)}:${Math.round(point.z)}:${distance}:0:0.6:0:0`;

  function reloadFrame() {
    setFrameLoading(true);
    setFrameKey((value) => value + 1);
  }

  function selectWorld(next: WorldId) {
    setWorld(next);
    setFocus(null);
    setSelectedUuid(null);
    reloadFrame();
  }

  function focusPlayer(player: Player) {
    setWorld(normalizeWorld(player.location.world));
    setFocus({ x: player.location.x, y: player.location.y, z: player.location.z });
    setSelectedUuid(player.uuid);
    setDistance(80);
    reloadFrame();
  }

  function resetMap() {
    setFocus(null);
    setSelectedUuid(null);
    setDistance(140);
    reloadFrame();
  }

  function changeZoom(nextDistance: number) {
    setDistance(Math.max(35, Math.min(500, nextDistance)));
    reloadFrame();
  }

  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await stageRef.current?.requestFullscreen();
    } catch {
      showToast("Fullscreen is unavailable in this browser — open the map in a new tab instead.", "warn");
    }
  }

  return (
    <RequireAuth adminOnly>
      <PageHead
        title="Live Map"
        sub="BlueMap with live player markers and maximum screen space. Hide the player list to make the map even larger."
        actions={
          <>
            <span className="badge badge-green">{onlinePlayers.length} online</span>
            <a href={mapUrl} target="_blank" rel="noreferrer" className="btn-secondary" style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
              <ExternalLink size={15} /> Open in new tab
            </a>
          </>
        }
      />

      <div className="map-layout" style={sidebarVisible ? undefined : { gridTemplateColumns: "minmax(0,1fr)" }}>
        <section className="card map-stage" ref={stageRef} style={{ marginBottom: 0, background: "var(--card)" }}>
          <div className="map-toolbar">
            <div className="segmented" role="group" aria-label="Map world selector">
              {WORLDS.map((item) => (
                <button key={item.id} type="button" className={world === item.id ? "active" : ""} aria-pressed={world === item.id} onClick={() => selectWorld(item.id)}>
                  {item.label}
                </button>
              ))}
            </div>
            <span style={{ flex: 1 }} />
            <button type="button" className="icon-link-btn" aria-label="Zoom in" title="Zoom in" onClick={() => changeZoom(distance - 35)}><Plus size={16} /></button>
            <button type="button" className="icon-link-btn" aria-label="Zoom out" title="Zoom out" onClick={() => changeZoom(distance + 50)}><Minus size={16} /></button>
            <button type="button" className="icon-link-btn" onClick={resetMap}><RotateCcw size={15} /> Reset</button>
            <button type="button" className="icon-link-btn" onClick={() => setSidebarVisible((value) => !value)}>
              {sidebarVisible ? <EyeOff size={15} /> : <Eye size={15} />} {sidebarVisible ? "Hide players" : "Show players"}
            </button>
            <button type="button" className="icon-link-btn" onClick={() => void fullscreen()}><Maximize2 size={15} /> Fullscreen</button>
          </div>
          <div style={{ position: "relative" }}>
            {frameLoading && (
              <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: "rgba(9,9,15,0.72)", zIndex: 2, borderRadius: 10 }}>
                <div className="center"><MapIcon size={30} color="var(--violet-hover)" /><div style={{ fontWeight: 750, marginTop: 8 }}>Loading BlueMap…</div><div className="small muted">Tiles are loading live from the VPS.</div></div>
              </div>
            )}
            <iframe
              key={frameKey}
              title="Nexora live world map (BlueMap)"
              src={mapUrl}
              className="map-frame"
              style={{ border: "none", display: "block", width: "100%" }}
              loading="eager"
              allowFullScreen
              onLoad={() => setFrameLoading(false)}
            />
          </div>
          <p className="small muted" style={{ margin: "10px 4px 2px", display: "flex", gap: 7, alignItems: "center", flexWrap: "wrap" }}>
            <Crosshair size={14} />
            Viewing {worldConfig.label} at X {Math.round(point.x)}, Y {Math.round(point.y)}, Z {Math.round(point.z)}.
            You can also drag and scroll inside BlueMap to move and zoom.
            If the map does not load, try the <a href={DIRECT_MAP_URL} target="_blank" rel="noreferrer">direct BlueMap fallback</a> .
          </p>
        </section>

        {sidebarVisible && (
          <aside className="card map-side" style={{ marginBottom: 0 }} aria-label="Online players on map">
            <div className="card-head">
              <div><h2 style={{ display: "flex", gap: 8, alignItems: "center" }}><Users size={18} /> Online Players</h2><p className="muted small" style={{ margin: 0 }}>Select a player and the map will focus on their synced location.</p></div>
              <span className="badge badge-green">{onlinePlayers.length}</span>
            </div>
            {loading || !data ? (
              <p className="muted">Loading live players…</p>
            ) : onlinePlayers.length === 0 ? (
              <EmptyState icon={<Users size={28} />} title="No players online" text="When a player joins, their marker and location will appear here." />
            ) : (
              <div style={{ display: "grid", gap: 4 }}>
                {onlinePlayers.map((player) => (
                  <button key={player.uuid} type="button" className={`map-player ${selectedUuid === player.uuid ? "active" : ""}`} onClick={() => focusPlayer(player)}>
                    <PlayerAvatar uuid={player.uuid} name={player.name} size={36} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <strong style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{player.name}</strong>
                      <small>{worldLabel(player.location.world)} · X {Math.round(player.location.x)}, Y {Math.round(player.location.y)}, Z {Math.round(player.location.z)}</small>
                    </span>
                    <LocateFixed size={16} color="var(--cyan)" />
                  </button>
                ))}
              </div>
            )}
            {selectedPlayer && (
              <div className="history-item" style={{ marginTop: 14 }}>
                <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <PlayerAvatar uuid={selectedPlayer.uuid} name={selectedPlayer.name} size={42} />
                  <div style={{ minWidth: 0 }}>
                    <strong>{selectedPlayer.name}</strong>
                    <div style={{ marginTop: 3 }}><RankBadge group={selectedPlayer.group} /></div>
                  </div>
                </div>
                <dl className="kv" style={{ gridTemplateColumns: "82px 1fr", marginTop: 12 }}>
                  <dt>World</dt><dd>{worldLabel(selectedPlayer.location.world)}</dd>
                  <dt>Position</dt><dd>X {Math.round(selectedPlayer.location.x)}, Y {Math.round(selectedPlayer.location.y)}, Z {Math.round(selectedPlayer.location.z)}</dd>
                  <dt>Balance</dt><dd>${selectedPlayer.balance.toLocaleString("en-US", { maximumFractionDigits: 2 })}</dd>
                </dl>
                <Link href={`/players/${selectedPlayer.uuid}`} className="btn-secondary" style={{ display: "inline-flex", marginTop: 12 }}>Open player detail →</Link>
              </div>
            )}
            <div className="banner info" style={{ margin: "14px 0 0" }}>
              Black or unrendered tiles mean those chunks are still in the BlueMap render queue or have not been explored yet.
            </div>
          </aside>
        )}
      </div>
    </RequireAuth>
  );
}
