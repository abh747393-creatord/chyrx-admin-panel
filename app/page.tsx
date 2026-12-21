// Public landing page. Server info is static on purpose: live
// server_status is RLS-protected for signed-in admins, and RLS is not
// weakened for public display.
"use client";

import Link from "next/link";
import { ArrowRight, Backpack, Coins, Gauge, Megaphone, MessageCircle, ShieldCheck, Swords, Terminal, Trophy, Users } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { SERVER_RULES } from "@/lib/rules";

const SOCIALS = [
  { name: "Discord", handle: "NEXORA", url: "https://discord.gg/MjNAgXJQA", note: "Community, support and announcements" },
  { name: "YouTube", handle: "@Chyrx01", url: "https://www.youtube.com/@Chyrx01", note: "Server videos and updates" },
  { name: "Instagram", handle: "@chyrx_01", url: "https://instagram.com/chyrx_01", note: "Highlights and reels" },
  { name: "Kick", handle: "chyrx", url: "https://kick.com/chyrx", note: "Live streams and events" },
];

const FEATURES = [
  { icon: <Gauge size={21} />, title: "Live Command Center", text: "Server status, TPS, online players, uptime and economy are front and centre." },
  { icon: <Users size={21} />, title: "Player Management", text: "Ranks, balances, OP, kick, ban, mute, quest points and player details in one premium workspace." },
  { icon: <Backpack size={21} />, title: "Inventory & Ender Chest", text: "Armor, all 36 inventory slots and the Ender Chest with real item icons and protected removal actions." },
  { icon: <Megaphone size={21} />, title: "Announcements", text: "Small or Large Title, Action Bar, colours, sound, presets and a live Minecraft preview." },
  { icon: <Swords size={21} />, title: "Admin Abuse Events", text: "Give All Money, Fireworks, Weather and damage-reward Boss Spawns in a separate high-impact control center." },
  { icon: <Terminal size={21} />, title: "Console & Logs", text: "Autocomplete console, real relay results, severity-coloured logs and dangerous-command protection." },
  { icon: <Coins size={21} />, title: "Economy", text: "Live balances, richest player, average balance and a searchable economy table — with no fake shop prices." },
  { icon: <Trophy size={21} />, title: "Leaderboards", text: "Real Money, Kills, Playtime, Quests, KDR and Clan rankings with a podium." },
];

export default function LandingPage() {
  const { user, loading } = useAuth();
  return (
    <div className="landing-shell">
      <header className="landing-nav">
        <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="Nexora logo" style={{ width: 42, height: 42, borderRadius: 11, objectFit: "cover" }} />
          <div>
            <div style={{ fontWeight: 900, letterSpacing: "0.12em", lineHeight: 1.05 }}>NEXORA<span style={{ color: "var(--violet)" }}>.</span></div>
            <div className="small muted">Minecraft Network</div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
          <a href="https://discord.gg/MjNAgXJQA" target="_blank" rel="noreferrer" className="btn-secondary" style={{ display: "inline-flex", gap: 7, alignItems: "center" }}><MessageCircle size={15} /> Discord</a>
          {!loading && (
            <Link href={user ? "/dashboard" : "/login"} className="btn-primary" style={{ display: "inline-flex", gap: 7, alignItems: "center", padding: "9px 16px", borderRadius: 8, textDecoration: "none" }}>
              {user ? "Open Dashboard" : "Admin Sign In"} <ArrowRight size={15} />
            </Link>
          )}
        </div>
      </header>

      <section className="landing-hero">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.svg" alt="Nexora logo" style={{ width: 112, height: 112, borderRadius: 24, objectFit: "cover", boxShadow: "var(--shadow)" }} />
        <div className="eyebrow" style={{ marginTop: 20 }}>Premium Minecraft Network Control Center</div>
        <h1>NEXORA<span style={{ color: "var(--violet)" }}>.</span></h1>
        <p className="lead">Manage the Java + Bedrock crossplay server from one clean, professional admin panel — live status, players, announcements, events, console, economy and BlueMap.</p>
        {!loading && (
          <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
            <Link href={user ? "/dashboard" : "/login"} className="btn-primary" style={{ padding: "13px 24px", borderRadius: 10, textDecoration: "none", display: "inline-flex", gap: 8, alignItems: "center" }}>
              {user ? "Go to Dashboard" : "Sign in to Panel"} <ArrowRight size={16} />
            </Link>
            <a href="https://discord.gg/MjNAgXJQA" target="_blank" rel="noreferrer" className="btn-secondary" style={{ padding: "13px 24px", borderRadius: 10 }}>Join the Discord</a>
          </div>
        )}
        <div className="small muted" style={{ marginTop: 16, display: "flex", gap: 7, justifyContent: "center", alignItems: "center" }}>
          <ShieldCheck size={15} color="var(--green)" /> Admin-only access · Owner-created accounts · No public signup
        </div>
      </section>

      <section className="card status-hero">
        <div className="card-head">
          <div><div className="eyebrow">Join the server</div><h2 style={{ fontSize: 24 }}>Nexora Minecraft Server</h2></div>
          <span className="badge badge-cyan">JAVA + BEDROCK</span>
        </div>
        <div className="config-grid">
          <dl className="kv">
            <dt>Java</dt><dd><code>80.225.200.239:25565</code></dd>
            <dt>Bedrock</dt><dd><code>80.225.200.239:19132</code></dd>
            <dt>Version</dt><dd>Purpur 26.3</dd>
          </dl>
          <dl className="kv">
            <dt>Spawn</dt><dd>Island Lobby</dd>
            <dt>Worlds</dt><dd>Survival · Lobby · Nether · Arenas</dd>
            <dt>Live Map</dt><dd>BlueMap available after admin sign-in</dd>
          </dl>
        </div>
        <p className="small muted" style={{ marginBottom: 0 }}>Live player count and TPS appear after sign-in; protected live data is not exposed on the public page.</p>
      </section>

      <h2 className="mt" style={{ textAlign: "center", fontSize: 28 }}>What the panel does</h2>
      <p className="muted center" style={{ maxWidth: 680, margin: "0 auto 20px" }}>Every feature is based on real backend data and protected relay actions — no dummy buttons or fake statistics.</p>
      <div className="grid grid-2">
        {FEATURES.map((feature) => (
          <article key={feature.title} className="card" style={{ marginBottom: 0 }}>
            <div className="stat-icon" style={{ width: 44, height: 44, borderRadius: 11, display: "flex", alignItems: "center", justifyContent: "center", background: "var(--violet-dim)", color: "var(--violet-hover)", marginBottom: 12 }}>{feature.icon}</div>
            <h3>{feature.title}</h3>
            <p className="muted" style={{ marginBottom: 0 }}>{feature.text}</p>
          </article>
        ))}
      </div>

      <h2 className="mt" style={{ textAlign: "center", fontSize: 28 }}>Server Rules</h2>
      <div className="rules-grid">
        {SERVER_RULES.map((rule, index) => (
          <article key={rule.title} className="card rule-card" style={{ marginBottom: 0 }}>
            <div className="rule-num">{index + 1}</div>
            <div><h3 style={{ margin: "2px 0 5px" }}>{rule.title}</h3><p className="muted" style={{ margin: 0 }}>{rule.text}</p></div>
          </article>
        ))}
      </div>

      <h2 className="mt" style={{ textAlign: "center", fontSize: 28 }}>Find Nexora</h2>
      <div className="social-grid">
        {SOCIALS.map((social) => (
          <article key={social.name} className="card" style={{ marginBottom: 0 }}>
            <div className="eyebrow">{social.name}</div>
            <h3 style={{ fontSize: 20, margin: "4px 0" }}>{social.handle}</h3>
            <p className="muted small">{social.note}</p>
            <a href={social.url} target="_blank" rel="noreferrer">{social.name === "Discord" ? "Join →" : "Visit →"}</a>
          </article>
        ))}
      </div>

      <p className="small muted center mt">Nexora Admin Panel — only admins can log in. Admin accounts are created by the Owner; normal players see this page only.</p>
    </div>
  );
}
