// Login: real Supabase Auth (Minecraft username + password) when configured,
// otherwise a clearly-labelled DEMO MODE login. Demo is never presented as
// real auth.
//
// ADMIN-ONLY login (2026-12-11) — there is NO signup here. Accounts are
// created only by the Owner (Admins page → /api/admin/create-admin). A
// normal player cannot log in at all; they only see the public landing
// page. A revoked admin (profiles.role = 'player') is refused with
// "Access denied — only admins can log in".
//
// The username is mapped to a synthetic Supabase Auth email behind the
// scenes (`<username>@chyrx.local` — see lib/usernames.ts); the password is
// the Supabase Auth password. No email is ever asked for or shown.
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/supabase";

export default function LoginPage() {
  const { user, loading, demoMode, loginDemo, loginSupabase } = useAuth();
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && user) router.replace("/dashboard");
  }, [user, loading, router]);

  if (loading) return <p className="muted center mt">Loading…</p>;
  if (user) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const err = await loginSupabase(username, password);
    setBusy(false);
    if (err) setError(err);
    else router.replace("/dashboard");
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
            <button className="btn-primary" style={{ width: "100%", marginBottom: 10 }} onClick={() => { loginDemo(); router.replace("/dashboard"); }}>
              Login as Owner (Demo — Rocky)
            </button>
            <p className="small muted center mt">
              Demo owner sees everything, including the Admins page. There is no player login — only admins can
              log in, and admin accounts are created by the Owner.
            </p>
          </>
        ) : (
          <>
            <h2>Sign in</h2>
            <form onSubmit={handleSubmit}>
              <div className="field">
                <label htmlFor="username">Minecraft Username</label>
                <input
                  id="username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  autoComplete="username"
                  placeholder="e.g. RockyXreal"
                  maxLength={16}
                />
              </div>
              <div className="field">
                <label htmlFor="password">Password</label>
                <input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  minLength={6}
                />
              </div>
              {error && <p className="error">{error}</p>}
              <button className="btn-primary" type="submit" disabled={busy} style={{ width: "100%" }}>
                {busy ? "Signing in…" : "Sign in"}
              </button>
            </form>
            <p className="small muted center mt">
              Only admins can log in. Admin accounts are created by the Owner — ask the Owner for access. There
              is no self-signup.
            </p>
          </>
        )}
      </div>
      <p className="small muted center">
        <Link href="/" style={{ color: "inherit" }}>← Back to home</Link>
      </p>
      <p className="small muted center">
        Live status: {isSupabaseConfigured ? "Supabase configured" : "Supabase NOT configured — demo mode"}
      </p>
    </div>
  );
}
