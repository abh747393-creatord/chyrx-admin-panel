// Server power controls (Start / Restart / Stop) — ADMIN ONLY.
// Uses its own admin_action types (server_start / server_restart /
// server_stop) that only the relay handles via systemctl; the console's
// `stop`/`restart` blocklist is never bypassed by a typed command.
// Shows Start when the server is offline, Restart + Stop when online.
// Each action asks for confirmation in the styled ConfirmModal first.
// After the action, the live status flips via the 1-min sync + Realtime
// (Online → Offline after Stop, back to Online after Start/Restart once
// the server is up).
"use client";

import { useState } from "react";
import { ConfirmModal } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useData } from "@/lib/store";
import { showToast } from "@/lib/toast";
import { isAdminRole, type ServerActionType } from "@/lib/types";

const CONFIRMS: Record<ServerActionType, { title: string; message: string; confirmLabel: string; danger: boolean }> = {
  server_stop: {
    title: "Stop the server",
    message:
      "Stop the server? All online players will be kicked and the server will go offline. Use Start to turn it back on.",
    confirmLabel: "Stop server",
    danger: true,
  },
  server_restart: {
    title: "Restart the server",
    message:
      "Restart the server? All online players will be kicked and the server will come back up in a few moments.",
    confirmLabel: "Restart server",
    danger: true,
  },
  server_start: {
    title: "Start the server",
    message: "Start the server? It will come online in a few moments.",
    confirmLabel: "Start server",
    danger: false,
  },
};

const LABELS: Record<ServerActionType, string> = {
  server_start: "Start server",
  server_restart: "Restart server",
  server_stop: "Stop server",
};

export function ServerPowerControls({ compact = false }: { compact?: boolean }) {
  const { user } = useAuth();
  const { data, submitServerAction } = useData();
  const [pending, setPending] = useState<ServerActionType | null>(null);
  const [busy, setBusy] = useState(false);

  // Admin-only: hidden (not just disabled) for anyone without an admin
  // role. (Every signed-in user is an admin or the owner — normal players
  // cannot log in — but the check stays as a safety net.)
  if (!isAdminRole(user?.role)) return null;

  const online = data?.server.online ?? false;
  const actions: ServerActionType[] = online ? ["server_restart", "server_stop"] : ["server_start"];
  const conf = pending ? CONFIRMS[pending] : null;

  async function confirm() {
    if (!pending || !user) return;
    const action = pending;
    setPending(null);
    setBusy(true);
    try {
      await submitServerAction(user, action);
    } catch (e) {
      showToast(`Failed to queue server ${action.replace("server_", "")}: ${e instanceof Error ? e.message : "unknown error"}`, "warn");
    } finally {
      setBusy(false);
    }
  }

  const buttons = (
    <>
      {actions.map((a) => (
        <button
          key={a}
          className={a === "server_start" ? "btn-primary" : "btn-danger"}
          disabled={busy}
          onClick={() => setPending(a)}
        >
          {LABELS[a]}
        </button>
      ))}
      <ConfirmModal
        open={pending !== null}
        title={conf?.title ?? ""}
        message={conf?.message ?? ""}
        confirmLabel={conf?.confirmLabel ?? "Confirm"}
        danger={conf?.danger ?? false}
        busy={busy}
        onConfirm={confirm}
        onCancel={() => setPending(null)}
      />
    </>
  );

  if (compact) {
    return (
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
        {buttons}
      </div>
    );
  }
  return (
    <div className="card">
      <h2>Server Power</h2>
      <p className="small muted">
        {online
          ? "Server is online. Restart kicks all players and brings it back up; Stop turns it off (use Start to turn it back on)."
          : "Server is offline. Start turns it back on."}
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{buttons}</div>
    </div>
  );
}
