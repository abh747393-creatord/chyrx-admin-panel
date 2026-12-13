// Admins — OWNER ONLY. Manage who can log in to the panel.
//
// There is NO public signup: the Owner creates every admin account here
// (Minecraft username + password → POST /api/admin/create-admin, which
// uses the service-role key server-side). A normal player cannot log in
// at all. "Remove Admin" sets the account's role to 'player', which
// blocks their login immediately (lib/auth.tsx refuses non-admin roles);
// "Make Admin" restores it. The Owner's own role can never be changed.
"use client";

import Link from "next/link";
import { useState } from "react";
import { Search, ShieldCheck, UserPlus } from "lucide-react";
import { ConfirmModal, EmptyState, PageHead, PlayerAvatar, RequireAuth, Skeleton } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useData } from "@/lib/store";
import { shortUuid } from "@/lib/types";
import { validateAdminPassword, validateMinecraftUsername } from "@/lib/usernames";

export default function AdminsPage() {
  const { user } = useAuth();
  const { data, loading, createAdminAccount, setPanelRole } = useData();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState<{ title: string; message: string; confirmLabel: string; danger?: boolean; run: () => void } | null>(null);

  const accounts = data?.panelAccounts ?? [];
  const visibleAccounts = accounts.filter((account) => {
    const q = query.trim().toLowerCase();
    return !q || account.minecraftName.toLowerCase().includes(q) || account.role.includes(q);
  });

  async function handleAddAdmin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const usernameError = validateMinecraftUsername(username);
    if (usernameError) {
      setError(usernameError);
      return;
    }
    const passwordError = validateAdminPassword(password);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (!user) return;
    setBusy(true);
    const err = await createAdminAccount(user, username, password);
    setBusy(false);
    if (err) {
      setError(err);
      return;
    }
    setUsername("");
    setPassword("");
    setConfirmPassword("");
  }

  return (
    <RequireAuth ownerOnly>
      <PageHead
        title="Admin Management"
        sub="Only the Owner can manage admin access. There is no self-signup — you create each admin account here, and the new admin logs in with their Minecraft username and the password you set."
      />

      <div className="card">
        <div className="card-head"><div><div className="eyebrow">Owner only</div><h2 style={{ display: "flex", gap: 8, alignItems: "center" }}><UserPlus size={19} /> Add Admin</h2><p className="muted small" style={{ margin: 0 }}>Share passwords only through a secure channel; they are never shown in the panel.</p></div><span className="badge badge-red">SECURE</span></div>
        <form onSubmit={handleAddAdmin}>
          <div className="field">
            <label htmlFor="admin-username">Minecraft Username</label>
            <input
              id="admin-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoComplete="off"
              placeholder="e.g. ChyrX"
              maxLength={16}
            />
          </div>
          <div className="field">
            <label htmlFor="admin-password">Password for the new admin</label>
            <input
              id="admin-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="new-password"
              minLength={6}
            />
          </div>
          <div className="field">
            <label htmlFor="admin-confirm-password">Confirm Password</label>
            <input
              id="admin-confirm-password"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              autoComplete="new-password"
              minLength={6}
            />
          </div>
          {error && <p className="error">{error}</p>}
          <button className="btn-primary" type="submit" disabled={busy}>
            {busy ? "Creating admin…" : "Create Admin Account"}
          </button>
        </form>
        <p className="small muted mt" style={{ marginBottom: 0 }}>
          Share the password with the new admin securely, outside the panel.
        </p>
      </div>

      <div className="card mt">
        <div className="card-head">
          <div><h2 style={{ marginTop: 0 }}>{loading || !data ? "Admin accounts" : `Admin accounts (${accounts.length})`}</h2><p className="muted small" style={{ margin: 0 }}>The Owner account is protected; revoked admins cannot sign in.</p></div>
          <div className="search-box" style={{ flex: "0 1 280px" }}><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search admins…" aria-label="Search admin accounts" /></div>
        </div>
        {loading || !data ? (
          <><Skeleton height={22} /><div style={{ marginTop: 12 }}><Skeleton height={22} /></div></>
        ) : visibleAccounts.length === 0 ? (
          <EmptyState icon={<ShieldCheck size={30} />} title={accounts.length === 0 ? "No admin accounts yet" : "No admins match"} text={accounts.length === 0 ? "The Owner can create the first admin account here." : "Try a different search term."} />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Account</th>
                  <th>Role</th>
                  <th>Account Status</th>
                  <th>Linked Player</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleAccounts.map((a) => {
                  const isSelf = user?.id === a.id;
                  return (
                    <tr key={a.id}>
                      <td>
                        <span className="player-cell">
                          <PlayerAvatar uuid={a.minecraftUuid ?? "00000000-0000-0000-0000-000000000000"} name={a.minecraftName} size={36} />
                          <span>
                            {a.minecraftUuid ? <Link href={`/players/${a.minecraftUuid}`} style={{ color: "var(--text)", fontWeight: 750 }}>{a.minecraftName}</Link> : <strong>{a.minecraftName}</strong>}
                            {isSelf && <span className="small muted"> (you)</span>}
                          </span>
                        </span>
                      </td>
                      <td>
                        <span className={`badge ${a.role === "owner" ? "badge-red" : a.role === "admin" ? "badge-violet" : "badge-grey"}`}>
                          {a.role === "owner" ? "Owner" : a.role === "admin" ? "Admin" : "Revoked (no login)"}
                        </span>
                      </td>
                      <td><span className={`dot ${a.role === "player" ? "dot-off" : "dot-on"}`} />{a.role === "player" ? "Login revoked" : "Login enabled"}</td>
                      <td className="small muted">
                        {a.minecraftUuid ? shortUuid(a.minecraftUuid) : "Not linked to a player yet"}
                      </td>
                      <td>
                        {a.role === "owner" ? (
                          <span className="small muted">Owner — cannot be changed</span>
                        ) : a.role === "admin" ? (
                          <button
                            className="btn-danger"
                            disabled={busy}
                            onClick={() =>
                              setPending({
                                title: "Remove Admin",
                                message: `Remove admin access from ${a.minecraftName}? They will no longer be able to log in.`,
                                confirmLabel: "Remove Admin",
                                danger: true,
                                run: () => {
                                  if (user) void setPanelRole(user, { uuid: a.minecraftUuid ?? "", name: a.minecraftName, accountId: a.id }, "player");
                                },
                              })
                            }
                          >
                            Remove Admin
                          </button>
                        ) : (
                          <button
                            className="btn-primary"
                            disabled={busy}
                            onClick={() =>
                              setPending({
                                title: "Make Admin",
                                message: `Give ${a.minecraftName} admin panel access? They will be able to log in and manage players, use the console and run admin actions.`,
                                confirmLabel: "Make Admin",
                                run: () => {
                                  if (user) void setPanelRole(user, { uuid: a.minecraftUuid ?? "", name: a.minecraftName, accountId: a.id }, "admin");
                                },
                              })
                            }
                          >
                            Make Admin
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="small muted">
          A revoked admin (role “player”) is refused at login with “Access denied — only admins can log in” — even
          if they still have a session open, it is signed out. Normal players never have panel accounts and only
          see the public landing page.
        </p>
      </div>

      <ConfirmModal
        open={pending !== null}
        title={pending?.title ?? ""}
        message={pending?.message ?? ""}
        confirmLabel={pending?.confirmLabel ?? "Confirm"}
        danger={pending?.danger ?? false}
        busy={busy}
        onConfirm={() => {
          pending?.run();
          setPending(null);
        }}
        onCancel={() => setPending(null)}
      />
    </RequireAuth>
  );
}
