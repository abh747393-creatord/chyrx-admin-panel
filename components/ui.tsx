// Shared UI: player avatar (Crafatar with initials fallback), rank badge,
// online dot, toasts, confirm modal, and the app shell — collapsible
// sidebar + top navigation bar with live server status (real data only).
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  Coins,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  Menu,
  ScrollText,
  Server,
  Share2,
  ShieldCheck,
  Terminal,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useData } from "@/lib/store";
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
  contentcreator: "badge-violet",
  mod: "badge-violet",
  vip: "badge-cyan",
  legend: "badge-cyan",
  master: "badge-cyan",
  elite: "badge-cyan",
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

/** Live server status pill (topbar). Uses REAL server_status data:
 * Online when the VPS sync reports online, Offline when it reports
 * offline / no data yet. Never fakes a status. While the first load is
 * still in flight it shows a neutral skeleton — NOT "Connecting…" with
 * an off-dot, and never a zero state — so the header never flashes a
 * misleading status while the page content is still loading. */
export function StatusPill() {
  const { data, loading } = useData();
  if (loading || !data) {
    return (
      <span className="status-pill" aria-label="Loading server status">
        <span className="skeleton" style={{ width: 64, height: 12, display: "inline-block" }}>&nbsp;</span>
      </span>
    );
  }
  const online = data.server.online;
  return (
    <span className={`status-pill ${online ? "on" : "off"}`} title={online ? `Online — ${data.server.playersOnline}/${data.server.maxPlayers} players` : "Offline"}>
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
 * window.confirm() everywhere in the panel. Escape or a backdrop click
 * cancels; Enter confirms (unless focus is on a button, in which case
 * that button handles the key). */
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

/** Premium stat card: icon tile + big value + label + optional sub-line.
 * Values must come from real data — never render a fake number here. */
export function StatCard({
  icon,
  tone = "violet",
  value,
  label,
  sub,
}: {
  icon: React.ReactNode;
  tone?: "violet" | "cyan" | "green" | "amber";
  value: React.ReactNode;
  label: string;
  sub?: React.ReactNode;
}) {
  return (
    <div className="card stat-card" style={{ marginBottom: 0 }}>
      <div className={`stat-icon ${tone === "violet" ? "" : tone}`}>{icon}</div>
      <div style={{ minWidth: 0 }}>
        <div className="stat-num">{value}</div>
        <div className="stat-label">{label}</div>
        {sub ? <div className="stat-sub">{sub}</div> : null}
      </div>
    </div>
  );
}

/** Page header: title + optional subtitle + right-side actions. */
export function PageHead({
  title,
  sub,
  actions,
}: {
  title: string;
  sub?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {sub ? <div className="page-sub">{sub}</div> : null}
      </div>
      {actions ? <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>{actions}</div> : null}
    </div>
  );
}

export function Skeleton({ height = 18, width = "100%" }: { height?: number; width?: string | number }) {
  return <div className="skeleton" style={{ height, width }}>&nbsp;</div>;
}

export function EmptyState({ icon, title, text }: { icon?: React.ReactNode; title: string; text?: string }) {
  return (
    <div className="empty-state">
      {icon ? <div className="empty-icon">{icon}</div> : null}
      <div style={{ fontWeight: 700, color: "var(--text)" }}>{title}</div>
      {text ? <div className="small" style={{ marginTop: 4 }}>{text}</div> : null}
    </div>
  );
}

type NavItem = { href: string; label: string; icon: React.ReactNode; adminOnly?: boolean; ownerOnly?: boolean };

const NAV_SECTIONS: { section: string; items: NavItem[] }[] = [
  {
    section: "Overview",
    items: [{ href: "/dashboard", label: "Dashboard", icon: <LayoutDashboard size={18} /> }],
  },
  {
    section: "Server Management",
    items: [
      { href: "/players", label: "Players", icon: <Users size={18} />, adminOnly: true },
      { href: "/console", label: "Console", icon: <Terminal size={18} />, adminOnly: true },
      { href: "/logs", label: "Server Logs", icon: <ScrollText size={18} />, adminOnly: true },
      { href: "/map", label: "Live Map", icon: <MapIcon size={18} />, adminOnly: true },
    ],
  },
  {
    section: "Economy",
    items: [{ href: "/economy", label: "Economy", icon: <Coins size={18} /> }],
  },
  {
    section: "Community",
    items: [
      { href: "/leaderboards", label: "Leaderboards", icon: <Trophy size={18} /> },
      { href: "/rules", label: "Server Rules", icon: <ScrollText size={18} /> },
    ],
  },
  {
    section: "System",
    items: [
      { href: "/server", label: "Server Details", icon: <Server size={18} /> },
      { href: "/social", label: "Social Media", icon: <Share2 size={18} /> },
      { href: "/admins", label: "Admins", icon: <ShieldCheck size={18} />, ownerOnly: true },
    ],
  },
];

const PAGE_TITLES: Record<string, { title: string; crumb: string }> = {
  "/dashboard": { title: "Dashboard", crumb: "Overview / Dashboard" },
  "/players": { title: "Players", crumb: "Server Management / Players" },
  "/console": { title: "Console", crumb: "Server Management / Console" },
  "/logs": { title: "Server Logs", crumb: "Server Management / Server Logs" },
  "/map": { title: "Live Map", crumb: "Server Management / Live Map" },
  "/economy": { title: "Economy", crumb: "Economy / Economy" },
  "/leaderboards": { title: "Leaderboards", crumb: "Community / Leaderboards" },
  "/rules": { title: "Server Rules", crumb: "Community / Server Rules" },
  "/server": { title: "Server Details", crumb: "System / Server Details" },
  "/social": { title: "Social Media", crumb: "System / Social Media" },
  "/admins": { title: "Admins", crumb: "System / Admins" },
};

function pageMeta(pathname: string): { title: string; crumb: string } {
  if (pathname.startsWith("/players/")) return { title: "Player Detail", crumb: "Server Management / Players / Detail" };
  return PAGE_TITLES[pathname] ?? { title: "Chyrx Admin Panel", crumb: "Chyrx" };
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { user, logout, demoMode } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  // Close the mobile drawer on navigation.
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  if (!user) return <>{children}</>;

  // The panel is ADMIN-ONLY: every signed-in user is an admin or the
  // owner — normal players cannot log in at all, so there is no "own
  // profile only" view and no My Profile link.
  const isAdmin = isAdminRole(user.role);
  const isOwner = user.role === "owner";
  const meta = pageMeta(pathname ?? "/dashboard");
  const visibleSections = NAV_SECTIONS.map((s) => ({
    ...s,
    items: s.items.filter((n) => (!n.adminOnly || isAdmin) && (!n.ownerOnly || isOwner)),
  })).filter((s) => s.items.length > 0);

  const nav = (
    <>
      <div className="brand">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.jpg" alt="Chyrx logo" />
        <div className="brand-text">
          <div className="brand-name">
            CHYRX<em>.</em>
          </div>
          <div className="brand-sub">Server Management</div>
        </div>
      </div>
      <nav>
        {visibleSections.map((s) => (
          <div key={s.section}>
            <div className="nav-section">{s.section}</div>
            {s.items.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                data-tip={n.label}
                className={`nav-link ${pathname === n.href || (n.href === "/players" && pathname?.startsWith("/players/")) ? "active" : ""}`}
              >
                {n.icon}
                <span>{n.label}</span>
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <div className="sidebar-foot">
        <div className="who">
          <PlayerAvatar uuid={user.minecraftUuid ?? "00000000-0000-0000-0000-000000000000"} name={user.name} size={32} />
          <div className="who-text" style={{ minWidth: 0 }}>
            <div className="who-name">{user.name}</div>
            <div className="small">{isOwner ? "Owner" : "Admin"} · {demoMode ? "DEMO" : "Live"}</div>
          </div>
        </div>
        <button
          className="mt btn-ghost"
          style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, justifyContent: "center" }}
          onClick={() => {
            logout();
            router.push("/login");
          }}
        >
          <LogOut size={15} /> <span className="who-text">Log out</span>
        </button>
        <button className="sidebar-toggle" onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
          {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
      </div>
    </>
  );

  return (
    <div className="layout">
      {drawerOpen && <div className="sidebar-backdrop" onClick={() => setDrawerOpen(false)} />}
      <aside className={`sidebar ${collapsed ? "collapsed" : ""} ${drawerOpen ? "open" : ""}`}>{nav}</aside>
      <div className="main">
        <header className="topbar">
          <button className="icon-btn mobile-nav-btn" onClick={() => setDrawerOpen(true)} aria-label="Open navigation">
            <Menu size={18} />
          </button>
          <div>
            <h1 className="topbar-title">{meta.title}</h1>
          </div>
          <span className="topbar-crumb">{meta.crumb}</span>
          <div className="topbar-spacer" />
          <StatusPill />
          <button className="icon-btn" aria-label="Notifications" title="Notifications — recent activity is on the Dashboard">
            <Bell size={17} />
          </button>
          <div ref={profileRef} style={{ position: "relative" }}>
            <button
              className="icon-btn"
              style={{ width: "auto", gap: 8, padding: "0 8px 0 4px", border: "1px solid var(--border)" }}
              onClick={() => setProfileOpen((o) => !o)}
              aria-label="Profile menu"
            >
              <PlayerAvatar uuid={user.minecraftUuid ?? "00000000-0000-0000-0000-000000000000"} name={user.name} size={28} />
              <span style={{ fontSize: 13, fontWeight: 600, color: "var(--text)" }}>{user.name}</span>
            </button>
            {profileOpen && (
              <div
                style={{
                  position: "absolute", right: 0, top: "calc(100% + 8px)", minWidth: 200,
                  background: "var(--elevated)", border: "1px solid var(--border-strong)",
                  borderRadius: 10, boxShadow: "var(--shadow)", padding: 6, zIndex: 60,
                }}
              >
                <div style={{ padding: "8px 10px", borderBottom: "1px solid var(--border)" }}>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{user.name}</div>
                  <div className="small muted">{isOwner ? "Owner" : "Admin"} · {demoMode ? "Demo mode" : "Live (Supabase)"}</div>
                </div>
                <button
                  className="btn-ghost"
                  style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, justifyContent: "flex-start", marginTop: 4 }}
                  onClick={() => {
                    setProfileOpen(false);
                    logout();
                    router.push("/login");
                  }}
                >
                  <LogOut size={15} /> Log out
                </button>
              </div>
            )}
          </div>
        </header>
        <main className="content">
          {demoMode && (
            <div className="banner demo">
              <strong>DEMO MODE</strong> — connect Supabase to go live. Sample data shown; edits are queued locally and
              labelled as such. They do not touch the real server.
            </div>
          )}
          {children}
        </main>
      </div>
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
