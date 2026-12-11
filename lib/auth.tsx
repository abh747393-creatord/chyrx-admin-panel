// Auth context: real Supabase Auth when configured, demo login otherwise.
// Demo sessions are stored in localStorage and are CLEARLY labelled demo
// everywhere in the UI — they are never presented as real auth.
"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getSupabase, isSupabaseConfigured } from "./supabase";
import type { Role, SessionUser } from "./types";
import { SAMPLE_DATA } from "./sample-data";

const STORAGE_KEY = "chyrx-demo-auth";

export const DEMO_ADMIN: SessionUser = {
  id: "demo-admin",
  email: "rocky@chyrx.demo",
  name: "Rocky (Demo Admin)",
  role: "admin",
  minecraftUuid: SAMPLE_DATA.players[0].uuid, // RockyXreal
};

export const DEMO_PLAYER: SessionUser = {
  id: "demo-player",
  email: "chyrx@chyrx.demo",
  name: "ChyrX (Demo Player)",
  role: "player",
  minecraftUuid: SAMPLE_DATA.players[1].uuid, // ChyrX
};

interface AuthCtx {
  user: SessionUser | null;
  loading: boolean;
  /** True when Supabase is NOT configured — the whole app is in demo mode. */
  demoMode: boolean;
  loginDemo: (role: Role) => void;
  loginSupabase: (email: string, password: string) => Promise<string | null>;
  logout: () => void;
}

const Ctx = createContext<AuthCtx | null>(null);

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
            if (parsed && (parsed.role === "admin" || parsed.role === "player")) {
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
        const { data: profile } = await sb
          .from("profiles")
          .select("role, minecraft_uuid, minecraft_name")
          .eq("id", sessionUser.id)
          .maybeSingle();
        if (!cancelled) {
          setUser({
            id: sessionUser.id,
            email: sessionUser.email ?? "",
            name: profile?.minecraft_name ?? sessionUser.email ?? "User",
            role: profile?.role === "admin" ? "admin" : "player",
            minecraftUuid: profile?.minecraft_uuid ?? null,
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
    const u = role === "admin" ? DEMO_ADMIN : DEMO_PLAYER;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(u));
    setUser(u);
  }, []);

  const loginSupabase = useCallback(async (email: string, password: string): Promise<string | null> => {
    const sb = getSupabase();
    if (!sb) return "Supabase is not configured — use demo login.";
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) return error.message;
    const sessionUser = data.user;
    if (!sessionUser) return "Login failed — no user returned.";
    const { data: profile } = await sb
      .from("profiles")
      .select("role, minecraft_uuid, minecraft_name")
      .eq("id", sessionUser.id)
      .maybeSingle();
    setUser({
      id: sessionUser.id,
      email: sessionUser.email ?? "",
      name: profile?.minecraft_name ?? sessionUser.email ?? "User",
      role: profile?.role === "admin" ? "admin" : "player",
      minecraftUuid: profile?.minecraft_uuid ?? null,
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
