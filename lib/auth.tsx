// Auth context: real Supabase Auth when configured, demo login otherwise.
// Demo sessions are stored in localStorage and are CLEARLY labelled demo
// everywhere in the UI — they are never presented as real auth.
//
// LOGIN MODEL — Minecraft username + password (not email).
// Supabase Auth still needs an email, so a Minecraft username is mapped to a
// synthetic address behind the scenes:
//
//   usernameToEmail("RockyXreal") === "rockyxreal@chyrx.local"
//
// The password is the Supabase Auth password. The synthetic address can never
// receive mail, so EMAIL CONFIRMATION MUST BE OFF in Supabase
// (Auth → Providers → Email), otherwise new signups can never confirm.
// A normal user signs up in the panel; their `profiles` row is created as
// role 'player' (the RLS insert policy in supabase/schema.sql forbids
// self-granting 'admin'). Admins are set by SQL — see DEPLOY.md.
"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getSupabase, isSupabaseConfigured } from "./supabase";
import type { Role, SessionUser } from "./types";
import type { SupabaseClient, User as SupabaseUser } from "@supabase/supabase-js";
import { SAMPLE_DATA } from "./sample-data";

const STORAGE_KEY = "chyrx-demo-auth";

/** Synthetic email domain for Minecraft-username logins. Never a real mailbox. */
export const CHYRX_EMAIL_DOMAIN = "chyrx.local";

/** Minecraft usernames: 3–16 chars, letters/digits/underscore. */
export const MINECRAFT_USERNAME_RE = /^[A-Za-z0-9_]{3,16}$/;

export function usernameToEmail(username: string): string {
  return `${username.trim().toLowerCase()}@${CHYRX_EMAIL_DOMAIN}`;
}

/** Display name for a synthetic email (the part before '@'). */
export function displayNameFromEmail(email: string): string {
  const local = email.split("@")[0] ?? "";
  return local || "User";
}

/** Client-side validation for a Minecraft username. Returns an error or null. */
export function validateMinecraftUsername(username: string): string | null {
  const name = username.trim();
  if (!name) return "Enter your Minecraft username.";
  if (!MINECRAFT_USERNAME_RE.test(name)) {
    return "Minecraft usernames are 3–16 characters: letters, numbers and underscore only.";
  }
  return null;
}

export const DEMO_ADMIN: SessionUser = {
  id: "demo-admin",
  email: "rocky@chyrx.demo",
  name: "Rocky (Demo Owner)",
  role: "owner",
  minecraftUuid: SAMPLE_DATA.players[0].uuid, // RockyXreal
};

export const DEMO_PLAYER: SessionUser = {
  id: "demo-player",
  email: "chyrx@chyrx.demo",
  name: "ChyrX (Demo Player)",
  role: "player",
  minecraftUuid: SAMPLE_DATA.players[1].uuid, // ChyrX
};

export interface SignupResult {
  error: string | null;
  /** True when the account was created but Supabase needs email confirmation. */
  needsConfirmation: boolean;
}

interface AuthCtx {
  user: SessionUser | null;
  loading: boolean;
  /** True when Supabase is NOT configured — the whole app is in demo mode. */
  demoMode: boolean;
  loginDemo: (role: Role) => void;
  /** Sign in with a Minecraft username + password. */
  loginSupabase: (username: string, password: string) => Promise<string | null>;
  /** Create an account with a Minecraft username + password. */
  signupSupabase: (username: string, password: string) => Promise<SignupResult>;
  logout: () => void;
}

const Ctx = createContext<AuthCtx | null>(null);

/**
 * Load the profiles row for a signed-in user; create it (role 'player') when
 * it does not exist yet — e.g. an account made in the Supabase dashboard, or
 * a signup whose profile insert raced. Insert failures are non-fatal: the
 * user still logs in as a player and the admin can fix the row later.
 */
async function loadProfile(
  sb: SupabaseClient,
  sessionUser: SupabaseUser,
  fallbackName: string,
): Promise<{ role: Role; minecraftUuid: string | null; name: string }> {
  const { data: profile } = await sb
    .from("profiles")
    .select("role, minecraft_uuid, minecraft_name")
    .eq("id", sessionUser.id)
    .maybeSingle();
  if (profile) {
    const role: Role = profile.role === "owner" ? "owner" : profile.role === "admin" ? "admin" : "player";
    return {
      role,
      minecraftUuid: profile.minecraft_uuid ?? null,
      name: profile.minecraft_name ?? displayNameFromEmail(sessionUser.email ?? "") ?? "User",
    };
  }
  // No profile row — create one as a normal player (RLS insert policy in
  // schema.sql only allows role='player' for self-inserts).
  const { error } = await sb.from("profiles").insert({
    id: sessionUser.id,
    minecraft_uuid: null,
    minecraft_name: fallbackName,
    role: "player",
  });
  if (error) {
    // Non-fatal (e.g. old schema without the self-insert policy) — the user
    // still gets a working player session; an admin can add the row later.
    console.warn("Could not create profiles row:", error.message);
  }
  return { role: "player", minecraftUuid: null, name: fallbackName };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const demoMode = !isSupabaseConfigured;

  // Restore session on mount.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (demoMode) {
        try {
          const raw = localStorage.getItem(STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as SessionUser;
            if (parsed && (parsed.role === "owner" || parsed.role === "admin" || parsed.role === "player")) {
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
        if (!cancelled) {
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

  const loginDemo = useCallback((role: Role) => {
    const u = role === "player" ? DEMO_PLAYER : DEMO_ADMIN;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(u));
    setUser(u);
  }, []);

  const applySession = useCallback(
    async (sb: SupabaseClient, sessionUser: SupabaseUser, fallbackName: string) => {
      const profile = await loadProfile(sb, sessionUser, fallbackName);
      setUser({
        id: sessionUser.id,
        email: sessionUser.email ?? "",
        name: profile.name,
        role: profile.role,
        minecraftUuid: profile.minecraftUuid,
      });
    },
    [],
  );

  const loginSupabase = useCallback(
    async (username: string, password: string): Promise<string | null> => {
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
      await applySession(sb, sessionUser, username.trim());
      return null;
    },
    [applySession],
  );

  const signupSupabase = useCallback(
    async (username: string, password: string): Promise<SignupResult> => {
      const sb = getSupabase();
      if (!sb) return { error: "Supabase is not configured — use demo login.", needsConfirmation: false };
      const validation = validateMinecraftUsername(username);
      if (validation) return { error: validation, needsConfirmation: false };
      if (password.length < 6) {
        return { error: "Password must be at least 6 characters.", needsConfirmation: false };
      }
      const { data, error } = await sb.auth.signUp({
        email: usernameToEmail(username),
        password,
      });
      if (error) {
        if (/already registered|already exists/i.test(error.message)) {
          return {
            error: "An account with this Minecraft username already exists — sign in instead.",
            needsConfirmation: false,
          };
        }
        return { error: error.message, needsConfirmation: false };
      }
      const sessionUser = data.user;
      if (!sessionUser) return { error: "Signup failed — no user returned.", needsConfirmation: false };
      if (sessionUser.identities && sessionUser.identities.length === 0) {
        // Supabase returns a user with NO identities (and no session) when
        // the email is already registered, instead of an error — this is its
        // anti-enumeration behaviour. Without this check the panel would
        // wrongly report "email confirmation is ON".
        return {
          error: "An account with this Minecraft username already exists — sign in instead.",
          needsConfirmation: false,
        };
      }
      if (!data.session) {
        // Email confirmation is ON in Supabase — the synthetic @chyrx.local
        // address can never receive the confirmation mail, so the account
        // is stuck until an admin confirms it / turns confirmation off.
        return { error: null, needsConfirmation: true };
      }
      await applySession(sb, sessionUser, username.trim());
      return { error: null, needsConfirmation: false };
    },
    [applySession],
  );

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
    () => ({ user, loading, demoMode, loginDemo, loginSupabase, signupSupabase, logout }),
    [user, loading, demoMode, loginDemo, loginSupabase, signupSupabase, logout],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
