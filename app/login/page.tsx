// Login: real Supabase Auth (Minecraft username + password) when configured,
// otherwise a clearly-labelled DEMO MODE login. Demo is never presented as
// real auth.
//
// The username is mapped to a synthetic Supabase Auth email behind the
// scenes (`<username>@chyrx.local` — see lib/auth.tsx); the password is the
// Supabase Auth password. No email is ever asked for or shown.
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/supabase";

type Mode = "signin" | "signup";

export default function LoginPage() {
  const { user, loading, demoMode, loginDemo, loginSupabase, signupSupabase } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("signin");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && user) router.replace("/dashboard");
  }, [user, loading, router]);

  if (loading) return <p className="muted center mt">Loading…</p>;
  if (user) return null;

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setNotice(null);
    setConfirmPassword("");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (mode === "signup" && password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    if (mode === "signin") {
      const err = await loginSupabase(username, password);
      setBusy(false);
      if (err) setError(err);
      else router.replace("/dashboard");
      return;
    }
    const { error: err, needsConfirmation } = await signupSupabase(username, password);
    setBusy(false);
    if (err) {
      setError(err);
      return;
    }
    if (needsConfirmation) {
      setNotice(
        "Account created, but Supabase email confirmation is ON — the login address can't receive mail, " +
          "so the account can't sign in yet. Turn OFF email confirmation in Supabase (Auth → Providers → Email) " +
          "or confirm the user in Authentication → Users, then sign in.",
      );
      setMode("signin");
      return;
    }
    router.replace("/dashboard");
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
            <button className="btn-primary" style={{ width: "100%", marginBottom: 10 }} onClick={() => { loginDemo("admin"); router.replace("/dashboard"); }}>
              Login as Owner (Demo — Rocky)
            </button>
            <button style={{ width: "100%" }} onClick={() => { loginDemo("player"); router.replace("/dashboard"); }}>
              Login as Player (Demo)
            </button>
            <p className="small muted center mt">
              Demo owner sees everything, including role controls. Demo player sees only their own profile, the dashboard, server details and
              social pages — no players list, no console, no edit controls.
            </p>
          </>
        ) : (
          <>
            <h2>{mode === "signin" ? "Sign in" : "Create account"}</h2>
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
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  minLength={6}
                />
              </div>
              {mode === "signup" && (
                <div className="field">
                  <label htmlFor="confirm-password">Confirm Password</label>
                  <input
                    id="confirm-password"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    autoComplete="new-password"
                    minLength={6}
                  />
                </div>
              )}
              {error && <p className="error">{error}</p>}
              {notice && <p className="small center mt">{notice}</p>}
              <button className="btn-primary" type="submit" disabled={busy} style={{ width: "100%" }}>
                {busy
                  ? mode === "signin"
                    ? "Signing in…"
                    : "Creating account…"
                  : mode === "signin"
                    ? "Sign in"
                    : "Create account"}
              </button>
            </form>
            <p className="small muted center mt">
              {mode === "signin" ? (
                <>
                  No account yet?{" "}
                  <a href="#" onClick={(e) => { e.preventDefault(); switchMode("signup"); }}>
                    Create one with your Minecraft username
                  </a>
                </>
              ) : (
                <>
                  Already have an account?{" "}
                  <a href="#" onClick={(e) => { e.preventDefault(); switchMode("signin"); }}>
                    Back to sign in
                  </a>
                </>
              )}
            </p>
            <p className="small muted center">
              Login uses your Minecraft username and password. Accounts live in Supabase Auth and roles in the{" "}
              <code>profiles</code> table. New accounts are normal players — only an admin can grant admin. See
              DEPLOY.md.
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
