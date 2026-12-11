// Login: real Supabase Auth (email + password) when configured, otherwise
// a clearly-labelled DEMO MODE login. Demo is never presented as real auth.
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/supabase";

export default function LoginPage() {
  const { user, loading, demoMode, loginDemo, loginSupabase } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && user) router.replace("/");
  }, [user, loading, router]);

  if (loading) return <p className="muted center mt">Loading…</p>;
  if (user) return null;

  async function handleLiveLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const err = await loginSupabase(email.trim(), password);
    setBusy(false);
    if (err) setError(err);
    else router.replace("/");
  }

  return (
    <div className="login-wrap">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.jpg" alt="Chyrx logo" className="login-logo" />
      <div className="login-title">CHYRX</div>
      <p className="login-sub">Admin Panel — Minecraft server management</p>

      <div className="card">
        {demoMode ? (
          <>
            <div className="banner demo" style={{ marginBottom: 16 }}>
              <strong>DEMO MODE</strong> — Supabase is not configured, so this is a demo login, not real
              authentication. Set <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
              <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to enable real login.
            </div>
            <button className="btn-primary" style={{ width: "100%", marginBottom: 10 }} onClick={() => { loginDemo("admin"); router.replace("/"); }}>
              Login as Admin (Demo — Rocky)
            </button>
            <button style={{ width: "100%" }} onClick={() => { loginDemo("player"); router.replace("/"); }}>
              Login as Player (Demo)
            </button>
            <p className="small muted center mt">
              Demo admin sees everything. Demo player sees only their own profile, the dashboard, server details and
              social pages — no players list, no console, no edit controls.
            </p>
          </>
        ) : (
          <>
            <h2>Sign in</h2>
            <form onSubmit={handleLiveLogin}>
              <div className="field">
                <label htmlFor="email">Email</label>
                <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
              </div>
              <div className="field">
                <label htmlFor="password">Password</label>
                <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
              </div>
              {error && <p className="error">{error}</p>}
              <button className="btn-primary" type="submit" disabled={busy} style={{ width: "100%" }}>
                {busy ? "Signing in…" : "Sign in"}
              </button>
            </form>
            <p className="small muted center mt">
              Accounts are created in Supabase Auth; roles live in the <code>profiles</code> table. See DEPLOY.md.
            </p>
          </>
        )}
      </div>
      <p className="small muted center">
        Live status: {isSupabaseConfigured ? "Supabase configured" : "Supabase NOT configured — demo mode"}
      </p>
    </div>
  );
}
