// Shared UI bits: player avatar (Crafatar with initials fallback),
// rank badge, online dot, toasts, and the app shell (sidebar + banner).
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { rankLabel } from "@/lib/types";

export function PlayerAvatar({ uuid, name, size = 40 }: { uuid: string; name: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  const initials = name.replace(/^\./, "").slice(0, 2).toUpperCase();
  if (failed) {
    return (
      <span className="avatar-fallback" style={{ width: size, height: size, fontSize: size * 0.4 }}>
        {initials}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="avatar"
      src={`https://crafatar.com/avatars/${uuid}?size=${size}&overlay`}
      alt={`${name} avatar`}
      width={size}
      height={size}
      onError={() => setFailed(true)}
    />
  );
}

const RANK_BADGE_CLASS: Record<string, string> = {
  owner: "badge-red",
  admin: "badge-red",
  contentcreator: "badge-blue",
  mod: "badge-blue",
  vip: "badge-aqua",
  legend: "badge-aqua",
  master: "badge-aqua",
  elite: "badge-aqua",
  pro: "badge",
  noob: "badge-grey",
  rookie: "badge-grey",
  default: "badge-grey",
};

export function RankBadge({ group }: { group: string }) {
  const cls = RANK_BADGE_CLASS[group.toLowerCase()] ?? "badge";
  return <span className={`badge ${cls}`}>{rankLabel(group)}</span>;
}

export function OnlineDot({ online }: { online: boolean }) {
  return (
    <span title={online ? "Online" : "Offline"}>
      <span className={`dot ${online ? "dot-on" : "dot-off"}`} />
      {online ? "Online" : "Offline"}
    </span>
  );
}

export function ToastHost() {
  const [toasts, setToasts] = useState<{ id: number; message: string; kind: string }[]>([]);
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ message: string; kind: string }>).detail;
      const id = Date.now() + Math.random();
      setToasts((prev) => [...prev, { id, message: detail.message, kind: detail.kind }]);
      setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 6000);
    };
    window.addEventListener("chyrx-toast", handler);
    return () => window.removeEventListener("chyrx-toast", handler);
  }, []);
  return (
    <div className="toast-host">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          {t.message}
        </div>
      ))}
    </div>
  );
}

const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/players", label: "Players", adminOnly: true },
  { href: "/server", label: "Server Details" },
  { href: "/economy", label: "Economy" },
  { href: "/social", label: "Social Media" },
  { href: "/console", label: "Console", adminOnly: true },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const { user, logout, demoMode } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  if (!user) return <>{children}</>;

  const isAdmin = user.role === "admin";
  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.jpg" alt="Chyrx logo" />
          <div>
            <div className="brand-name">CHYRX</div>
            <div className="brand-sub">Admin Panel</div>
          </div>
        </div>
        <nav>
          {NAV.filter((n) => !n.adminOnly || isAdmin).map((n) => (
            <Link key={n.href} href={n.href} className={`nav-link ${pathname === n.href ? "active" : ""}`}>
              {n.label}
            </Link>
          ))}
          {isAdmin ? null : (
            <>
              <div className="nav-section">Your Player</div>
              <Link
                href={user.minecraftUuid ? `/players/${user.minecraftUuid}` : "/"}
                className={`nav-link ${pathname.startsWith("/players/") ? "active" : ""}`}
              >
                My Profile
              </Link>
            </>
          )}
        </nav>
        <div className="sidebar-foot">
          <div>
            {user.name} · {isAdmin ? "Admin" : "Player"}
          </div>
          <div className="small">{demoMode ? "DEMO MODE" : "Live (Supabase)"}</div>
          <button
            className="mt"
            onClick={() => {
              logout();
              router.push("/login");
            }}
          >
            Log out
          </button>
        </div>
      </aside>
      <main className="main">
        {demoMode && (
          <div className="banner demo">
            <strong>DEMO MODE</strong> — connect Supabase to go live. Sample data shown; edits are queued locally and
            labelled as such. They do not touch the real server.
          </div>
        )}
        {children}
      </main>
    </div>
  );
}

/** Client-side route guard. Non-admins are redirected away from admin pages. */
export function RequireAuth({ adminOnly = false, children }: { adminOnly?: boolean; children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    if (adminOnly && user.role !== "admin") {
      router.replace("/");
    }
  }, [user, loading, adminOnly, router]);
  if (loading || !user) return <p className="muted">Loading…</p>;
  if (adminOnly && user.role !== "admin") return <p className="muted">Redirecting…</p>;
  return <>{children}</>;
}
