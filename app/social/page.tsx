// Social Media — Chyrx's public channels.
"use client";

import { RequireAuth } from "@/components/ui";
import { useData } from "@/lib/store";

export default function SocialPage() {
  const { data, loading } = useData();
  return (
    <RequireAuth>
      <div className="page-head">
        <h1>Social Media</h1>
      </div>
      {loading || !data ? (
        <p className="muted">Loading…</p>
      ) : (
        <div className="grid grid-2">
          <div className="card">
            <div className="social-card">
              <div className="social-icon" style={{ background: "rgba(85,85,255,0.2)", color: "#9999ff" }}>
                D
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
              <div className="social-icon" style={{ background: "rgba(255,85,85,0.2)", color: "#ff5555" }}>
                ▶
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
              <div className="social-icon" style={{ background: "rgba(255,85,255,0.15)", color: "#ff7bff" }}>
                ◎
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
              <div className="social-icon" style={{ background: "rgba(85,255,85,0.12)", color: "#55ff55" }}>
                K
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
