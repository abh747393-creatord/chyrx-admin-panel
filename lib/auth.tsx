// Auth context: real Supabase Auth when configured, demo login otherwise.
// Demo sessions are stored in localStorage and are CLEARLY labelled demo
// everywhere in the UI — they are never presented as real auth.
//
// AUTH MODEL (2026-12-11) — ADMIN-ONLY login, NO public signup:
// - Only the Owner creates admin accounts (Admins page → POST
//   /api/admin/create-admin, service-role key). Nobody can sign up
//   themselves; the signup form is gone.
// - Login is Minecraft username + password. Supabase Auth still needs an
//   email, so a username is mapped to a synthetic address behind the
//   scenes (see lib/usernames.ts): `RockyXreal` → `rockyxreal@chyrx.local`.
//   The synthetic address can never receive mail, so EMAIL CONFIRMATION
//   MUST BE OFF in Supabase (Auth → Providers → Email).
// - After sign-in, the user's `profiles.role` MUST be 'admin' or 'owner'.
//   A role of 'player' (revoked admin) or a missing profiles row means NO
//   ACCESS: the session is signed out immediately and login is refused
//   with "Access denied — only admins can log in". A normal player never
//   gets past the login page; they only see the public landing page.
"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getSupabase, isSupabaseConfigured } from "./supabase";
import type { Role, SessionUser } from "./types";
import { isAdminRole } from "./types";
import type { SupabaseClient, User as SupabaseUser } from "@supabase/supabase-js";
import { SAMPLE_DATA } from "./sample-data";
import {
  displayNameFromEmail,
  usernameToEmail,
  validateMinecraftUsername,
} from "./usernames";

const STORAGE_KEY = "chyrx-demo-auth";

export const ACCESS_DENIED_MESSAGE =
  "Access denied — only admins can log in. Ask the Owner for admin access.";

export const DEMO_ADMIN: SessionUser = {
  id: "demo-admin",
  email: "rocky@chyrx.demo",
  name: "Rocky (Demo Owner)",
  role: "owner",
  minecraftUuid: SAMPLE_DATA.players[0].uuid, // RockyXreal
};

interface AuthCtx {
  user: SessionUser | null;
  loading: boolean;
  /** True when Supabase is NOT configured — the whole app is in demo mode. */
  demoMode: boolean;
  /** Demo login — always the demo Owner (there is no player demo login). */
  loginDemo: () => void;
  /** Sign in with a Minecraft username + password. Admin/owner only —
   * returns ACCESS_DENIED_MESSAGE when the account has no admin role. */
  loginSupabase: (username: string, password: string) => Promise<string | null>;
  logout: () => void;
}

const Ctx = createContext<AuthCtx | null>(null);

/**
 * Load the profiles row for a signed-in user. Returns null when the user
 * has NO panel access: no row at all, or a role that is not admin/owner
 * (a revoked admin sits at role 'player' and must not get in). The row is
 * NEVER auto-created here — accounts are created only by the Owner via
 * the Admins page, so a missing row is a real access problem, not a
 * first-login setup step.
 */
async function loadProfile(
  sb: SupabaseClient,
  sessionUser: SupabaseUser,
  fallbackName: string,
): Promise<{ role: Role; minecraftUuid: string | null; name: string } | null> {
  const { data: profile } = await sb
    .from("profiles")
    .select("role, minecraft_uuid, minecraft_name")
    .eq("id", sessionUser.id)
    .maybeSingle();
  if (!profile) return null;
  const role: Role = profile.role === "owner" ? "owner" : profile.role === "admin" ? "admin" : "player";
  if (!isAdminRole(role)) return null;
  return {
    role,
    minecraftUuid: profile.minecraft_uuid ?? null,
    name: profile.minecraft_name ?? displayNameFromEmail(sessionUser.email ?? "") ?? "User",
  };
}

/** Sign the current Supabase session out (used when access is denied). */
async function signOutSession(sb: SupabaseClient | null) {
  try {
    await sb?.auth.signOut();
  } catch {
    // ignore — the session is unusable anyway
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const demoMode = !isSupabaseConfigured;

  // Restore session on mount. A restored session whose role is no longer
  // admin/owner (e.g. the Owner revoked them while they were logged in)
  // is signed out immediately — they do not keep panel access.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (demoMode) {
        try {
          const raw = localStorage.getItem(STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as SessionUser;
            if (parsed && isAdminRole(parsed.role)) {
              if (!cancelled) setUser(parsed);
            }
          }
        } catch {
          // corrupt storage — ignore
        }
        if (!cancelled) setLoading(false);
        return;
      }
      // Live mode: restore Supabase session + profile (role, minecraft uuid).
      const sb = getSupabase();
      if (!sb) {
        if (!cancelled) setLoading(false);
        return;
      }
      const { data } = await sb.auth.getSession();
      const sessionUser = data.session?.user;
      if (sessionUser) {
        const fallback = displayNameFromEmail(sessionUser.email ?? "");
        const profile = await loadProfile(sb, sessionUser, fallback);
        if (!profile) {
          // No admin access — drop the session, do not let them in.
          await signOutSession(sb);
        } else if (!cancelled) {
          setUser({
            id: sessionUser.id,
            email: sessionUser.email ?? "",
            name: profile.name,
            role: profile.role,
            minecraftUuid: profile.minecraftUuid,
          });
        }
      }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [demoMode]);

  const loginDemo = useCallback(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(DEMO_ADMIN));
    setUser(DEMO_ADMIN);
  }, []);

  const loginSupabase = useCallback(async (username: string, password: string): Promise<string | null> => {
    const sb = getSupabase();
    if (!sb) return "Supabase is not configured — use demo login.";
    const validation = validateMinecraftUsername(username);
    if (validation) return validation;
    const { data, error } = await sb.auth.signInWithPassword({
      email: usernameToEmail(username),
      password,
    });
    if (error) {
      if (/invalid login credentials/i.test(error.message)) {
        return "Wrong Minecraft username or password.";
      }
      return error.message;
    }
    const sessionUser = data.user;
    if (!sessionUser) return "Login failed — no user returned.";
    const profile = await loadProfile(sb, sessionUser, username.trim());
    if (!profile) {
      // Signed in to Supabase Auth, but no admin panel access — sign the
      // session straight back out so nothing in the panel loads for them.
      await signOutSession(sb);
      return ACCESS_DENIED_MESSAGE;
    }
    setUser({
      id: sessionUser.id,
      email: sessionUser.email ?? "",
      name: profile.name,
      role: profile.role,
      minecraftUuid: profile.minecraftUuid,
    });
    return null;
  }, []);

  const logout = useCallback(() => {
    if (demoMode) {
      localStorage.removeItem(STORAGE_KEY);
      setUser(null);
      return;
    }
    const sb = getSupabase();
    void sb?.auth.signOut();
    setUser(null);
  }, [demoMode]);

  const value = useMemo<AuthCtx>(
    () => ({ user, loading, demoMode, loginDemo, loginSupabase, logout }),
    [user, loading, demoMode, loginDemo, loginSupabase, logout],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
