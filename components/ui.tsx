// Shared UI: player avatar (Crafatar with initials fallback), rank badge,
// online dot, toasts, confirm modal, and the app shell — collapsible
// sidebar + top navigation bar with live server status (real data only).
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Bell,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Coins,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  Megaphone,
  Menu,
  ScrollText,
  Search,
  Server,
  Store,
  Share2,
  ShieldCheck,
  Swords,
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
  // Reset the error state when this component is reused for another player.
  useEffect(() => setFailed(false), [uuid]);
  const initials = name.replace(/^\.+/, "").slice(0, 2).toUpperCase() || "?";
  // Bedrock (Floodgate) players have dot-prefixed names and synthetic
  // UUIDs that Crafatar cannot resolve — it answers with a blank image
  // instead of an error, so onError never fires and a blank box shows.
  // Use the initials fallback directly for them (and for the zero UUID).
  const isBedrock =
    name.startsWith(".") ||
    uuid.startsWith("00000000-0000-0000-0009-") ||
    uuid === "00000000-0000-0000-0000-000000000000";
  if (failed || isBedrock) {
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
      loading="lazy"
      referrerPolicy="no-referrer"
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
        <div key={t.id} className={`toast ${t.kind}`} role="status">
          <span style={{ flex: 1 }}>{t.message}</span>
          <button type="button" aria-label="Dismiss notification" onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}>
            <X size={15} />
          </button>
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
            {busy ? "Working…" : confirmLabel}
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
  status,
}: {
  icon: React.ReactNode;
  tone?: "violet" | "cyan" | "green" | "amber";
  value: React.ReactNode;
  label: string;
  sub?: React.ReactNode;
  status?: "online" | "offline" | "warning" | "neutral";
}) {
  return (
    <div className="card stat-card" style={{ marginBottom: 0 }}>
      <div className={`stat-icon ${tone === "violet" ? "" : tone}`}>{icon}</div>
      <div style={{ minWidth: 0 }}>
        <div className="stat-num">{value}</div>
        <div className="stat-label">
          {status ? <span className={`dot ${status === "online" ? "dot-on" : "dot-off"}`} style={status === "warning" ? { background: "var(--amber)", boxShadow: "0 0 6px rgba(245,158,11,0.65)" } : undefined} /> : null}
          {label}
        </div>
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
      { href: "/staff-logs", label: "Staff Logs", icon: <ShieldCheck size={18} />, adminOnly: true },
      { href: "/map", label: "Live Map", icon: <MapIcon size={18} />, adminOnly: true },
    ],
  },
  {
    section: "Management",
    items: [
      { href: "/economy", label: "Economy", icon: <Coins size={18} /> },
      { href: "/shop", label: "Shop Prices", icon: <Store size={18} /> },
      { href: "/leaderboards", label: "Leaderboards", icon: <Trophy size={18} /> },
      { href: "/announcements", label: "Announcements", icon: <Megaphone size={18} />, adminOnly: true },
      { href: "/admin-events", label: "Admin Abuse Events", icon: <Swords size={18} />, adminOnly: true },
    ],
  },
  {
    section: "Configuration",
    items: [
      { href: "/rules", label: "Server Rules", icon: <ScrollText size={18} /> },
      { href: "/server", label: "Server Details", icon: <Server size={18} /> },
      { href: "/social", label: "Social Media", icon: <Share2 size={18} /> },
      { href: "/admins", label: "Admin Management", icon: <ShieldCheck size={18} />, ownerOnly: true },
    ],
  },
];

const PAGE_TITLES: Record<string, { title: string; crumb: string }> = {
  "/dashboard": { title: "Dashboard", crumb: "Overview / Dashboard" },
  "/players": { title: "Players", crumb: "Server Management / Players" },
  "/console": { title: "Console", crumb: "Server Management / Console" },
  "/logs": { title: "Server Logs", crumb: "Server Management / Server Logs" },
  "/staff-logs": { title: "Staff Logs", crumb: "Server Management / Staff Logs" },
  "/map": { title: "Live Map", crumb: "Server Management / Live Map" },
  "/economy": { title: "Economy", crumb: "Management / Economy" },
  "/shop": { title: "Shop Prices", crumb: "Management / Shop Prices" },
  "/leaderboards": { title: "Leaderboards", crumb: "Management / Leaderboards" },
  "/announcements": { title: "Announcements", crumb: "Management / Announcements" },
  "/admin-events": { title: "Admin Abuse Events", crumb: "Management / Admin Abuse Events" },
  "/rules": { title: "Server Rules", crumb: "Configuration / Server Rules" },
  "/server": { title: "Server Details", crumb: "Configuration / Server Details" },
  "/social": { title: "Social Media", crumb: "Configuration / Social Media" },
  "/admins": { title: "Admin Management", crumb: "Configuration / Admin Management" },
};

function pageMeta(pathname: string): { title: string; crumb: string } {
  if (pathname.startsWith("/players/")) return { title: "Player Detail", crumb: "Server Management / Players / Detail" };
  return PAGE_TITLES[pathname] ?? { title: "Nexora Admin Panel", crumb: "Nexora" };
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { user, logout, demoMode } = useAuth();
  const { data, loading: dataLoading, consoleHistory } = useData();
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState("");
  const [commandIndex, setCommandIndex] = useState(0);
  const [logoutOpen, setLogoutOpen] = useState(false);
  // Optimistic nav highlight: set on click so the sidebar never lags
  // behind showing the previous page while the route transition settles;
  // cleared whenever the real pathname catches up / changes (incl. back).
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  useEffect(() => setPendingHref(null), [pathname]);
  const [seenSignature, setSeenSignature] = useState("");
  const profileRef = useRef<HTMLDivElement>(null);
  const notificationsRef = useRef<HTMLDivElement>(null);
  const commandInputRef = useRef<HTMLInputElement>(null);

  const isAdmin = isAdminRole(user?.role);
  const isOwner = user?.role === "owner";
  const visibleSections = useMemo(
    () =>
      NAV_SECTIONS.map((section) => ({
        ...section,
        items: section.items.filter((item) => (!item.adminOnly || isAdmin) && (!item.ownerOnly || isOwner)),
      })).filter((section) => section.items.length > 0),
    [isAdmin, isOwner],
  );

  const notifications = useMemo(() => {
    const items: { id: string; title: string; text: string; tone: string; href?: string }[] = [];
    if (!data || dataLoading) return items;
    const syncTime = data.server.lastSync ? new Date(data.server.lastSync).getTime() : NaN;
    const syncAgeMs = Number.isNaN(syncTime) ? Infinity : Date.now() - syncTime;
    if (!data.server.online) {
      items.push({
        id: `offline-${data.server.lastSync}`,
        title: "Server offline",
        text: "The latest VPS sync reports Nexora offline. Open Dashboard to review server power.",
        tone: "var(--red)",
        href: "/dashboard",
      });
    } else if (syncAgeMs > 120_000) {
      items.push({
        id: `stale-${data.server.lastSync}`,
        title: "Sync is delayed",
        text: `Last synchronization was ${new Date(syncTime).toLocaleTimeString()}. Panel polling continues every 15 seconds.`,
        tone: "var(--amber)",
        href: "/dashboard",
      });
    } else {
      items.push({
        id: `online-${data.server.lastSync}`,
        title: "Server connected",
        text: `${data.server.playersOnline}/${data.server.maxPlayers} players online · TPS ${data.server.tps[0]?.toFixed(1) ?? "—"}`,
        tone: "var(--green)",
        href: "/dashboard",
      });
    }
    const logLines = data.serverLogs?.lines ?? [];
    const errors = logLines.filter((line) => /\/(ERROR|FATAL)\]/.test(line) || line.includes("ERROR")).length;
    const warnings = logLines.filter((line) => /\/WARN\]/.test(line) || line.includes("WARN")).length;
    if (errors > 0 || warnings > 0) {
      items.push({
        id: `logs-${data.serverLogs?.updatedAt}-${errors}-${warnings}`,
        title: "Server log attention",
        text: `${errors} error${errors === 1 ? "" : "s"} and ${warnings} warning${warnings === 1 ? "" : "s"} in the latest 300 lines.`,
        tone: errors > 0 ? "var(--red)" : "var(--amber)",
        href: "/logs",
      });
    }
    for (const entry of consoleHistory.filter((item) => item.status !== "done").slice(0, 2)) {
      items.push({
        id: `console-${entry.id ?? entry.at}-${entry.status}`,
        title: entry.status === "queued" ? "Console command queued" : "Console command blocked/failed",
        text: entry.command,
        tone: entry.status === "queued" ? "var(--cyan)" : "var(--red)",
        href: "/console",
      });
    }
    return items;
  }, [consoleHistory, data, dataLoading]);
  const notificationSignature = notifications.map((item) => item.id).join("|");
  const unreadNotifications = notificationSignature && notificationSignature !== seenSignature ? notifications.length : 0;

  const commandResults = useMemo(() => {
    const query = commandQuery.trim().toLowerCase();
    const pages = visibleSections.flatMap((section) =>
      section.items.map((item) => ({
        id: `page-${item.href}`,
        title: item.label,
        detail: section.section,
        href: item.href,
        icon: item.icon,
      })),
    );
    const players = isAdmin
      ? (data?.players ?? []).map((player) => ({
          id: `player-${player.uuid}`,
          title: player.name,
          detail: `${player.online ? "Online" : "Offline"} · ${rankLabel(player.group)} player`,
          href: `/players/${player.uuid}`,
          icon: <PlayerAvatar uuid={player.uuid} name={player.name} size={28} />,
        }))
      : [];
    return [...pages, ...players]
      .filter((item) => !query || `${item.title} ${item.detail}`.toLowerCase().includes(query))
      .slice(0, 12);
  }, [commandQuery, data, isAdmin, visibleSections]);

  useEffect(() => {
    try {
      setSeenSignature(localStorage.getItem("chyrx-notifications-seen") ?? "");
    } catch {
      // Storage can be unavailable in restricted browser contexts.
    }
  }, []);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) setProfileOpen(false);
      if (notificationsRef.current && !notificationsRef.current.contains(event.target as Node)) setNotificationsOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  useEffect(() => {
    setDrawerOpen(false);
    setProfileOpen(false);
    setNotificationsOpen(false);
    setCommandOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen(true);
        setCommandQuery("");
        setCommandIndex(0);
      }
      if (event.key === "Escape") {
        setCommandOpen(false);
        setDrawerOpen(false);
        setProfileOpen(false);
        setNotificationsOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (commandOpen) window.setTimeout(() => commandInputRef.current?.focus(), 20);
  }, [commandOpen]);

  if (!user) return <>{children}</>;

  const meta = pageMeta(pathname ?? "/dashboard");
  const lastSync = data?.server.lastSync ? new Date(data.server.lastSync) : null;

  function openNotifications() {
    const next = !notificationsOpen;
    setNotificationsOpen(next);
    setProfileOpen(false);
    if (next && notificationSignature) {
      setSeenSignature(notificationSignature);
      try {
        localStorage.setItem("chyrx-notifications-seen", notificationSignature);
      } catch {
        // Ignore storage failures; the panel remains fully usable.
      }
    }
  }

  function goToCommand(index: number) {
    const result = commandResults[index];
    if (!result) return;
    setCommandOpen(false);
    router.push(result.href);
  }

  const nav = (
    <>
      <div className="brand">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.svg" alt="Nexora logo" />
        <div className="brand-text">
          <div className="brand-name">NEXORA<em>.</em></div>
          <div className="brand-sub">Minecraft Network</div>
        </div>
      </div>
      <nav aria-label="Panel navigation">
        {visibleSections.map((section) => (
          <div key={section.section}>
            <div className="nav-section">{section.section}</div>
            {section.items.map((item) => {
              const currentPath = (pendingHref ?? pathname ?? "").replace(/\/+$/, "") || "/";
              const isActive =
                currentPath === item.href ||
                (item.href === "/players" && currentPath.startsWith("/players/"));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  data-tip={item.label}
                  onClick={() => setPendingHref(item.href)}
                  aria-current={isActive ? "page" : undefined}
                  className={`nav-link ${isActive ? "active" : ""}`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="sidebar-foot">
        <div className="who">
          <PlayerAvatar uuid={user.minecraftUuid ?? "00000000-0000-0000-0000-000000000000"} name={user.name} size={34} />
          <div className="who-text" style={{ minWidth: 0 }}>
            <div className="who-name">{user.name}</div>
            <div className="small">{isOwner ? "Owner" : "Admin"} · {demoMode ? "DEMO" : "Live"}</div>
          </div>
        </div>
        <button className="mt btn-ghost" style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, justifyContent: "center" }} onClick={() => setLogoutOpen(true)}>
          <LogOut size={15} /> <span className="who-text">Log out</span>
        </button>
        <button className="sidebar-toggle" onClick={() => setCollapsed((value) => !value)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed}>
          {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
      </div>
    </>
  );

  return (
    <div className="layout">
      {drawerOpen && <button className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setDrawerOpen(false)} />}
      <aside className={`sidebar ${collapsed ? "collapsed" : ""} ${drawerOpen ? "open" : ""}`}>{nav}</aside>
      <div className="main">
        <header className="topbar">
          <button className="icon-btn mobile-nav-btn" onClick={() => setDrawerOpen(true)} aria-label="Open navigation">
            <Menu size={18} />
          </button>
          <div style={{ minWidth: 0 }}>
            <h1 className="topbar-title">{meta.title}</h1>
          </div>
          <span className="topbar-crumb">{meta.crumb}</span>
          <div className="topbar-spacer" />
          <button className="icon-btn command-trigger" onClick={() => { setCommandOpen(true); setCommandQuery(""); setCommandIndex(0); }} aria-label="Open global search">
            <Search size={16} /> Search pages or players <kbd>Ctrl K</kbd>
          </button>
          <span className="topbar-sync" title={lastSync ? `Last VPS synchronization: ${lastSync.toLocaleString()}` : "Waiting for first synchronization"}>
            <Clock3 size={13} style={{ verticalAlign: "-2px", marginRight: 4 }} />
            Sync <strong>{dataLoading ? "loading…" : lastSync ? lastSync.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "—"}</strong>
          </span>
          <StatusPill />
          <div ref={notificationsRef} style={{ position: "relative" }}>
            <button className="icon-btn" aria-label="Notifications" aria-expanded={notificationsOpen} title="Live server notifications" onClick={openNotifications} style={{ position: "relative" }}>
              <Bell size={17} />
              {unreadNotifications > 0 ? <span className="notification-badge">{unreadNotifications}</span> : null}
            </button>
            {notificationsOpen && (
              <div className="dropdown-panel" role="menu" aria-label="Live notifications">
                <h3>Live notifications</h3>
                {dataLoading ? (
                  <div className="notification-item"><Activity size={16} /><span>Loading live server state…</span></div>
                ) : notifications.length === 0 ? (
                  <div className="notification-item"><CheckCircle2 size={16} color="var(--green)" /><span><strong>All clear</strong>No current server alerts.</span></div>
                ) : notifications.map((item) => (
                  <Link key={item.id} href={item.href ?? "/dashboard"} className="notification-item" style={{ textDecoration: "none" }}>
                    <span className="notification-dot" style={{ background: item.tone }} />
                    <span><strong>{item.title}</strong>{item.text}</span>
                  </Link>
                ))}
                <div className="small muted" style={{ padding: "9px 10px 4px" }}>Built from live sync, logs and console state — no dummy alerts.</div>
              </div>
            )}
          </div>
          <div ref={profileRef} style={{ position: "relative" }}>
            <button
              className="icon-btn"
              style={{ width: "auto", gap: 8, padding: "0 8px 0 4px", border: "1px solid var(--border)" }}
              onClick={() => { setProfileOpen((value) => !value); setNotificationsOpen(false); }}
              aria-label="Profile menu"
              aria-expanded={profileOpen}
            >
              <PlayerAvatar uuid={user.minecraftUuid ?? "00000000-0000-0000-0000-000000000000"} name={user.name} size={28} />
              <span className="profile-name" style={{ fontSize: 13, fontWeight: 600, color: "var(--text)" }}>{user.name}</span>
            </button>
            {profileOpen && (
              <div className="dropdown-panel" style={{ width: 230 }} role="menu" aria-label="Account menu">
                <div style={{ padding: "8px 10px", borderBottom: "1px solid var(--border)" }}>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{user.name}</div>
                  <div className="small muted">{isOwner ? "Owner" : "Admin"} · {demoMode ? "Demo mode" : "Live (Supabase)"}</div>
                </div>
                <Link href="/dashboard" className="btn-ghost" style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 10px", color: "var(--text)" }}>
                  <LayoutDashboard size={15} /> Dashboard
                </Link>
                {isOwner && (
                  <Link href="/admins" className="btn-ghost" style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 10px", color: "var(--text)" }}>
                    <ShieldCheck size={15} /> Admin Management
                  </Link>
                )}
                <button className="btn-ghost" style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, justifyContent: "flex-start" }} onClick={() => { setProfileOpen(false); setLogoutOpen(true); }}>
                  <LogOut size={15} /> Log out
                </button>
              </div>
            )}
          </div>
        </header>
        <main className="content">
          {demoMode && (
            <div className="banner demo">
              <strong>DEMO MODE</strong> — connect Supabase to go live. Sample data shown; edits are queued locally and labelled as such. They do not touch the real server.
            </div>
          )}
          {children}
        </main>
      </div>

      {commandOpen && (
        <div className="command-backdrop" onMouseDown={() => setCommandOpen(false)}>
          <div className="command-panel" role="dialog" aria-modal="true" aria-label="Global search" onMouseDown={(event) => event.stopPropagation()}>
            <input
              ref={commandInputRef}
              value={commandQuery}
              onChange={(event) => { setCommandQuery(event.target.value); setCommandIndex(0); }}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") { event.preventDefault(); setCommandIndex((value) => Math.min(value + 1, Math.max(commandResults.length - 1, 0))); }
                if (event.key === "ArrowUp") { event.preventDefault(); setCommandIndex((value) => Math.max(value - 1, 0)); }
                if (event.key === "Enter") { event.preventDefault(); goToCommand(commandIndex); }
              }}
              placeholder="Search pages or players…"
              aria-label="Search pages or players"
              autoComplete="off"
            />
            <div className="command-results">
              {commandResults.length === 0 ? (
                <EmptyState icon={<Search size={24} />} title="No matches" text="Try a page name or Minecraft username." />
              ) : commandResults.map((result, index) => (
                <button key={result.id} className={`command-result ${index === commandIndex ? "active" : ""}`} onMouseEnter={() => setCommandIndex(index)} onClick={() => goToCommand(index)}>
                  {result.icon}
                  <span><strong style={{ color: "var(--text)" }}>{result.title}</strong><small>{result.detail}</small></span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={logoutOpen}
        title="Log out?"
        message="You will need to sign in again to manage the Nexora server."
        confirmLabel="Log out"
        onConfirm={() => { setLogoutOpen(false); logout(); router.push("/login"); }}
        onCancel={() => setLogoutOpen(false)}
      />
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
