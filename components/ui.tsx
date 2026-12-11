// Shared UI bits: player avatar (Crafatar with initials fallback),
// rank badge, online dot, toasts, and the app shell (sidebar + banner).
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { isAdminRole, rankLabel } from "@/lib/types";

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

/** Styled confirmation modal — replaces the browser's native
 * window.confirm() everywhere in the panel. Dark Chyrx card, aqua accent
 * (or filled red when `danger`), Confirm/Cancel buttons. Escape or a
 * backdrop click cancels; Enter confirms (unless focus is on a button,
 * in which case that button handles the key). Confirm runs the action;
 * Cancel does nothing. */
export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel = "Cancel",
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
      // Enter confirms — but not when a button already has focus (the
      // focused button handles Enter itself; firing onConfirm too would
      // confirm right after the user pressed Cancel).
      if (e.key === "Enter" && (e.target as HTMLElement | null)?.tagName !== "BUTTON") onConfirm();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel, onConfirm]);

  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal-card" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        <p className="muted" style={{ margin: 0 }}>{message}</p>
        <div className="modal-actions">
          <button onClick={onCancel} disabled={busy}>{cancelLabel}</button>
          <button className={danger ? "btn-danger-solid" : "btn-primary"} onClick={onConfirm} disabled={busy} autoFocus>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

const NAV = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/players", label: "Players", adminOnly: true },
  { href: "/leaderboards", label: "Leaderboards" },
  { href: "/rules", label: "Rules" },
  { href: "/server", label: "Server Details" },
  { href: "/economy", label: "Economy" },
  { href: "/social", label: "Social Media" },
  { href: "/console", label: "Console", adminOnly: true },
  { href: "/admins", label: "Admins", ownerOnly: true },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const { user, logout, demoMode } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  if (!user) return <>{children}</>;

  // The panel is ADMIN-ONLY (2026-12-11): every signed-in user is an
  // admin or the owner — normal players cannot log in at all, so there
  // is no "own profile only" view and no My Profile link anymore.
  const isAdmin = isAdminRole(user.role);
  const isOwner = user.role === "owner";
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
          {NAV.filter((n) => (!n.adminOnly || isAdmin) && (!(n as { ownerOnly?: boolean }).ownerOnly || isOwner)).map((n) => (
            <Link key={n.href} href={n.href} className={`nav-link ${pathname === n.href ? "active" : ""}`}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div>
            {user.name} · {isOwner ? "Owner" : "Admin"}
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

/** Client-side route guard. Non-admins are redirected away from admin pages.
 * The panel is admin-only: `adminOnly` pages need role admin/owner, and
 * `ownerOnly` pages need role owner. A signed-in user is always an admin
 * or the owner (login refuses anyone else — see lib/auth.tsx), so these
 * are safety nets on top of the login check. */
export function RequireAuth({ adminOnly = false, ownerOnly = false, children }: { adminOnly?: boolean; ownerOnly?: boolean; children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    if (ownerOnly && user.role !== "owner") {
      router.replace("/dashboard");
      return;
    }
    if (adminOnly && !isAdminRole(user.role)) {
      router.replace("/dashboard");
    }
  }, [user, loading, adminOnly, ownerOnly, router]);
  if (loading || !user) return <p className="muted">Loading…</p>;
  if (ownerOnly && user.role !== "owner") return <p className="muted">Redirecting…</p>;
  if (adminOnly && !isAdminRole(user.role)) return <p className="muted">Redirecting…</p>;
  return <>{children}</>;
}
