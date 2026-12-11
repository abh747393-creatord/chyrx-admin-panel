// Social Media — Chyrx's public channels.
"use client";

import { MessageCircle, Play, Camera, Video } from "lucide-react";
import { PageHead, RequireAuth } from "@/components/ui";
import { useData } from "@/lib/store";

export default function SocialPage() {
  const { data, loading } = useData();
  return (
    <RequireAuth>
      <PageHead title="Social Media" sub="Chyrx's public channels — Discord, YouTube, Instagram and Kick." />
      {loading || !data ? (
        <div className="grid grid-2">
          {[0, 1].map((i) => (
            <div key={i} className="card"><div className="skeleton" style={{ height: 22 }}>&nbsp;</div><div className="skeleton mt" style={{ height: 22 }}>&nbsp;</div></div>
          ))}
        </div>
      ) : (
        <div className="grid grid-2">
          <div className="card">
            <div className="social-card">
              <div className="social-icon" style={{ background: "rgba(139,92,246,0.15)", color: "#a78bfa" }}>
                <MessageCircle size={22} />
              </div>
              <div>
                <h2>Discord</h2>
                <p>
                  <strong>{data.social.discord.name}</strong>
                </p>
                <dl className="kv">
                  <dt>Server ID</dt>
                  <dd>
                    <code className="small">{data.social.discord.id}</code>
                  </dd>
                  {data.social.discord.members ? (
                    <>
                      <dt>Members</dt>
                      <dd>{data.social.discord.members}</dd>
                    </>
                  ) : null}
                </dl>
                <a href={data.social.discord.invite} target="_blank" rel="noreferrer">
                  Join the Discord →
                </a>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="social-card">
              <div className="social-icon" style={{ background: "rgba(239,68,68,0.15)", color: "#f87171" }}>
                <Play size={22} />
              </div>
              <div>
                <h2>YouTube</h2>
                <p>
                  <strong>{data.social.youtube.handle}</strong>
                </p>
                <dl className="kv">
                  <dt>Subscribers</dt>
                  <dd>{data.social.youtube.subscribers.toLocaleString()}</dd>
                  <dt>Videos</dt>
                  <dd>{data.social.youtube.videos}</dd>
                </dl>
                <a href={data.social.youtube.url} target="_blank" rel="noreferrer">
                  Visit channel →
                </a>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="social-card">
              <div className="social-icon" style={{ background: "rgba(236,72,153,0.15)", color: "#f472b6" }}>
                <Camera size={22} />
              </div>
              <div>
                <h2>Instagram</h2>
                <p>
                  <strong>{data.social.instagram.handle}</strong>
                </p>
                <a href={data.social.instagram.url} target="_blank" rel="noreferrer">
                  Visit profile →
                </a>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="social-card">
              <div className="social-icon" style={{ background: "rgba(34,197,94,0.12)", color: "#4ade80" }}>
                <Video size={22} />
              </div>
              <div>
                <h2>Kick</h2>
                <p>
                  <strong>{data.social.kick.handle}</strong>
                </p>
                <a href={data.social.kick.url} target="_blank" rel="noreferrer">
                  Visit channel →
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </RequireAuth>
  );
}
