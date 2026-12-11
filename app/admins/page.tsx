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
import { ShieldCheck } from "lucide-react";
import { ConfirmModal, PageHead, RequireAuth } from "@/components/ui";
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
  const [pending, setPending] = useState<{ title: string; message: string; confirmLabel: string; danger?: boolean; run: () => void } | null>(null);

  const accounts = data?.panelAccounts ?? [];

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
        title="Admins"
        sub="Only the Owner can manage admin access. There is no self-signup — you create each admin account here, and the new admin logs in with their Minecraft username and the password you set."
      />

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Add Admin</h2>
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
            {busy ? "Creating admin…" : "Create Admin"}
          </button>
        </form>
        <p className="small muted mt" style={{ marginBottom: 0 }}>
          Share the password with the new admin securely, outside the panel.
        </p>
      </div>

      <div className="card mt">
        <h2 style={{ marginTop: 0 }}>
          {loading || !data ? "Admin accounts" : `Admin accounts (${accounts.length})`}
        </h2>
        {loading || !data ? (
          <p className="muted">Loading…</p>
        ) : accounts.length === 0 ? (
          <p className="muted">No admin accounts yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Minecraft Username</th>
                  <th>Panel Role</th>
                  <th>Linked Player</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((a) => {
                  const isSelf = user?.id === a.id;
                  return (
                    <tr key={a.id}>
                      <td>
                        {a.minecraftUuid ? (
                          <Link href={`/players/${a.minecraftUuid}`}>{a.minecraftName}</Link>
                        ) : (
                          <strong>{a.minecraftName}</strong>
                        )}
                        {isSelf && <span className="small muted"> (you)</span>}
                      </td>
                      <td>
                        <span className={`badge ${a.role === "owner" ? "badge-red" : a.role === "admin" ? "badge-violet" : "badge-grey"}`}>
                          {a.role === "owner" ? "Owner" : a.role === "admin" ? "Admin" : "Revoked (no login)"}
                        </span>
                      </td>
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
