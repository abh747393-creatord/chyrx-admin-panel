// Public landing page for https://chyrx-admin-panel.vercel.app.
// No sign-in required to view it. The Dashboard lives at /dashboard
// (protected); this page only links there. Server info is STATIC on
// purpose — the live server_status row is readable by signed-in users
// only under RLS, and we do NOT weaken RLS to make it public. Live
// numbers (players online, TPS, economy) show after sign-in.
"use client";

import Link from "next/link";
import { useAuth } from "@/lib/auth";
import { SERVER_RULES } from "@/lib/rules";

const SOCIALS = [
  { name: "Discord", handle: "CHYRX", url: "https://discord.gg/MjNAgXJQA", note: "Join the server" },
  { name: "YouTube", handle: "@Chyrx01", url: "https://www.youtube.com/@Chyrx01", note: "715 subscribers · 135 videos" },
  { name: "Instagram", handle: "@chyrx_01", url: "https://instagram.com/chyrx_01", note: "Follow" },
  { name: "Kick", handle: "chyrx", url: "https://kick.com/chyrx", note: "Watch live" },
];

const FEATURES = [
  { title: "Player management", text: "Ranks, balance, OP, kick, ban, mute and quest points — straight from the panel, executed live in-game." },
  { title: "Inventory with item images", text: "See every player's inventory, armor and ender chest with real item icons — and remove items or clear an inventory when needed." },
  { title: "Console with commands", text: "Send server commands from anywhere, with tab-completion suggestions and results in seconds." },
  { title: "Economy", text: "Balances, richest players and shop prices at a glance." },
  { title: "Live data", text: "TPS, players online, leaderboards and recent activity update automatically — no refresh needed." },
  { title: "Leaderboards", text: "Top Money, Kills, Playtime, Quests and Clans — the same boards as the Island Lobby holograms." },
];

export default function LandingPage() {
  const { user, loading } = useAuth();
  return (
    <div style={{ maxWidth: 960, margin: "0 auto", padding: "48px 20px 64px" }}>
      <div style={{ textAlign: "center" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.jpg" alt="Chyrx logo" style={{ width: 120, height: 120, borderRadius: 20, boxShadow: "var(--shadow)" }} />
        <h1 style={{ fontSize: 44, margin: "16px 0 4px", letterSpacing: 2 }}>
          CHYRX<em style={{ fontStyle: "normal", color: "var(--violet)" }}>.</em>
        </h1>
        <p style={{ fontSize: 20, margin: "0 0 8px" }}>Admin Panel</p>
        <p className="muted" style={{ maxWidth: 560, margin: "0 auto 24px" }}>
          Manage the Chyrx Minecraft server — players, inventory, console, economy and live data, from anywhere.
        </p>
        {!loading && (
          <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
            {user ? (
              <Link href="/dashboard" className="btn-primary" style={{ padding: "12px 24px", textDecoration: "none" }}>
                Go to Dashboard →
              </Link>
            ) : (
              <Link href="/login" className="btn-primary" style={{ padding: "12px 24px", textDecoration: "none" }}>
                Sign in →
              </Link>
            )}
            <a href="https://discord.gg/MjNAgXJQA" target="_blank" rel="noreferrer" className="btn-secondary" style={{ padding: "12px 24px" }}>
              Join the Discord
            </a>
          </div>
        )}
      </div>

      <div className="card mt">
        <h2>Chyrx Minecraft Server</h2>
        <dl className="kv">
          <dt>Java</dt>
          <dd><code>80.225.200.239:25565</code></dd>
          <dt>Bedrock</dt>
          <dd><code>80.225.200.239:19132</code></dd>
          <dt>Version</dt>
          <dd>Purpur 26.3 — Java + Bedrock crossplay</dd>
          <dt>Spawn</dt>
          <dd>Island Lobby — survival world, shop, quests, KitPvP arena, clans &amp; bounties</dd>
          <dt>Live Map</dt>
          <dd>BlueMap web map — available after sign-in (Live Map in the sidebar)</dd>
        </dl>
        <p className="small muted">Live player count and TPS are shown after sign-in.</p>
      </div>

      <h2 className="mt" style={{ textAlign: "center" }}>What the panel does</h2>
      <div className="grid grid-2">
        {FEATURES.map((f) => (
          <div key={f.title} className="card">
            <h3 style={{ marginTop: 0 }}>{f.title}</h3>
            <p className="muted">{f.text}</p>
          </div>
        ))}
      </div>

      <h2 className="mt" style={{ textAlign: "center" }}>Server Rules</h2>
      <div className="card">
        <p className="muted" style={{ marginTop: 0 }}>
          Play fair, be kind, and keep Chyrx fun for everyone. Breaking the rules can lead to a mute, kick or ban.
        </p>
        <ol style={{ margin: 0, paddingLeft: 22, lineHeight: 1.9 }}>
          {SERVER_RULES.map((r) => (
            <li key={r.title} style={{ marginBottom: 6 }}>
              <strong style={{ color: "var(--violet-hover)" }}>{r.title}</strong> — {r.text}
            </li>
          ))}
        </ol>
        <p className="small" style={{ marginBottom: 0 }}>
          <Link href="/rules">View the rules in the panel →</Link>
          {" · "}
          You can also type <code>/rules</code> in-game.
        </p>
      </div>

      <h2 className="mt" style={{ textAlign: "center" }}>Find Chyrx</h2>
      <div className="grid grid-2">
        {SOCIALS.map((s) => (
          <div key={s.name} className="card">
            <h3 style={{ marginTop: 0 }}>{s.name}</h3>
            <p><strong>{s.handle}</strong></p>
            <p className="small muted">{s.note}</p>
            <a href={s.url} target="_blank" rel="noreferrer">
              {s.name === "Discord" ? "Join →" : "Visit →"}
            </a>
          </div>
        ))}
      </div>

      <p className="small muted center mt">
        Chyrx Admin Panel — only admins can log in. Admin accounts are created by the Owner; normal players see
        this page only.
      </p>
    </div>
  );
}
