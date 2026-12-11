// Live Map — embeds the BlueMap live web map (VPS, port 8100) in a
// full-page iframe, with a new-tab fallback. Admin-only page.
// The map tiles render in the background on the VPS, so the world fills
// in over time; player markers show live positions. We do NOT re-host
// or copy tiles — this page only embeds the BlueMap server.
"use client";

import { ExternalLink, Map as MapIcon } from "lucide-react";
import { PageHead, RequireAuth } from "@/components/ui";

const MAP_URL = "http://80.225.200.239:8100/";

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
          If the map does not load here, open it directly:{" "}
          <a href={MAP_URL} target="_blank" rel="noreferrer">
            {MAP_URL}
          </a>{" "}
          — the BlueMap web server runs on the VPS (port 8100).
        </p>
      </div>
    </RequireAuth>
  );
}
