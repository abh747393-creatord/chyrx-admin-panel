// Live Map — embeds the BlueMap live web map (VPS, port 8100) in a
// full-page iframe, with a new-tab fallback. Admin-only page.
// The map is served through the panel's own HTTPS origin via a Next.js
// rewrite (/bluemap/* -> VPS :8100) — the raw http://:8100 URL is
// blocked on many networks and mixed-content-blocked on HTTPS, which is
// why the iframe used to come up blank. We do NOT re-host or copy
// tiles — the rewrite only proxies the BlueMap server.
// Tiles render in the background on the VPS, so the world fills in over
// time; player markers show live positions.
"use client";

import { ExternalLink, Map as MapIcon } from "lucide-react";
import { PageHead, RequireAuth } from "@/components/ui";

// Same-origin proxied map (Next.js rewrite -> http://80.225.200.239:8100/).
// NOTE: use /bluemap/index.html, NOT /bluemap/ — Next.js 308-redirects
// a trailing-slash path to /bluemap, and then BlueMap's relative asset
// URLs (settings.json, maps/...) would resolve against / instead of
// /bluemap/ and break. index.html keeps the browser under /bluemap/.
const MAP_URL = "/bluemap/index.html";
// Direct BlueMap URL, kept only as a secondary fallback.
const DIRECT_MAP_URL = "http://80.225.200.239:8100/";

export default function MapPage() {
  return (
    <RequireAuth adminOnly>
      <PageHead
        title="Live Map"
        sub="BlueMap — live world, player markers and the Island Lobby. Tiles keep rendering in the background, so the map fills in over time."
        actions={
          <a href={MAP_URL} target="_blank" rel="noreferrer" className="btn-secondary" style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
            <ExternalLink size={15} /> Open map in a new tab
          </a>
        }
      />
      <div className="card" style={{ padding: 12 }}>
        <iframe
          title="Chyrx live world map (BlueMap)"
          src={MAP_URL}
          className="map-frame"
          style={{ border: "none", display: "block" }}
          loading="lazy"
          allowFullScreen
        />
        <p className="small muted" style={{ margin: "10px 4px 0", display: "flex", gap: 7, alignItems: "center" }}>
          <MapIcon size={14} />
          If the map does not load here, try the direct BlueMap link:{" "}
          <a href={DIRECT_MAP_URL} target="_blank" rel="noreferrer">
            {DIRECT_MAP_URL}
          </a>{" "}
          — the BlueMap web server runs on the VPS (port 8100).
        </p>
      </div>
    </RequireAuth>
  );
}
