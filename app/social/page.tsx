// Social Media — configured public Chyrx channels. Dynamic follower
// counts are not synced, so stale numbers are not presented as live.
"use client";

import { Camera, ExternalLink, MessageCircle, Play, Video } from "lucide-react";
import { PageHead, RequireAuth, Skeleton } from "@/components/ui";
import { useData } from "@/lib/store";

export default function SocialPage() {
  const { data, loading } = useData();
  const cards = data ? [
    {
      name: "Discord",
      handle: data.social.discord.name,
      detail: data.social.discord.members ? `${data.social.discord.members.toLocaleString()} configured members` : `Server ID ${data.social.discord.id}`,
      url: data.social.discord.invite,
      action: "Join Discord",
      icon: <MessageCircle size={24} />,
      background: "rgba(139,92,246,0.15)",
      color: "#a78bfa",
    },
    {
      name: "YouTube",
      handle: data.social.youtube.handle,
      detail: "Server videos, updates and community content",
      url: data.social.youtube.url,
      action: "Visit Channel",
      icon: <Play size={24} />,
      background: "rgba(239,68,68,0.15)",
      color: "#f87171",
    },
    {
      name: "Instagram",
      handle: data.social.instagram.handle,
      detail: "Photos, reels and Nexora highlights",
      url: data.social.instagram.url,
      action: "Visit Profile",
      icon: <Camera size={24} />,
      background: "rgba(236,72,153,0.15)",
      color: "#f472b6",
    },
    {
      name: "Kick",
      handle: data.social.kick.handle,
      detail: "Live streams and events",
      url: data.social.kick.url,
      action: "Watch on Kick",
      icon: <Video size={24} />,
      background: "rgba(34,197,94,0.12)",
      color: "#4ade80",
    },
  ] : [];

  return (
    <RequireAuth>
      <PageHead title="Social Media" sub="Nexora’s configured public channels — Discord, YouTube, Instagram and Kick." />
      {loading || !data ? (
        <div className="social-grid">{[0,1,2,3].map((i) => <div key={i} className="card"><Skeleton height={24} width="45%" /><div style={{ marginTop: 14 }}><Skeleton height={16} width="70%" /></div></div>)}</div>
      ) : (
        <>
          <div className="social-grid">
            {cards.map((card) => (
              <article key={card.name} className="card" style={{ marginBottom: 0 }}>
                <div className="social-card">
                  <div className="social-icon" style={{ background: card.background, color: card.color }}>{card.icon}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="eyebrow">{card.name}</div>
                    <h2 style={{ margin: "3px 0 4px", overflowWrap: "anywhere" }}>{card.handle}</h2>
                    <p className="muted small">{card.detail}</p>
                    <div className="small muted" style={{ overflowWrap: "anywhere", marginBottom: 14 }}>{card.url}</div>
                    <a href={card.url} target="_blank" rel="noreferrer" className="btn-secondary" style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                      {card.action} <ExternalLink size={14} />
                    </a>
                  </div>
                </div>
              </article>
            ))}
          </div>
          <p className="small muted mt">Follower and subscriber counts are not live-synced, so outdated numbers are not presented as current.</p>
        </>
      )}
    </RequireAuth>
  );
}
