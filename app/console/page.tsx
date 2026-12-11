// Console — ADMIN ONLY. Sends commands to Supabase `console_commands`
// for the VPS relay; polls for the completed output. Demo mode simulates
// read-only commands and blocks dangerous ones client-side.
"use client";

import { useRef, useState } from "react";
import { RequireAuth } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useData, type ConsoleEntry } from "@/lib/store";

const SAFE_COMMANDS = ["list", "tps", "plugins", "version", "say <message>", "help"];

export default function ConsolePage() {
  const { user } = useAuth();
  const { sendConsoleCommand, consoleHistory, data } = useData();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<ConsoleEntry[]>([]);
  const logRef = useRef<HTMLDivElement>(null);

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const cmd = input.trim();
    if (!cmd || !user || busy) return;
    setInput("");
    setBusy(true);
    try {
      const entry = await sendConsoleCommand(user, cmd);
      setLog((prev) => [...prev, entry]);
      setTimeout(() => logRef.current?.scrollTo({ top: logRef.current.scrollHeight }), 50);
    } finally {
      setBusy(false);
    }
  }

  return (
    <RequireAuth adminOnly>
      <div className="page-head">
        <h1>Console</h1>
        <span className="badge badge-red">ADMIN ONLY</span>
      </div>

      <div className="banner">
        Commands are queued in Supabase (<code>console_commands</code>) and executed by the VPS relay — the panel
        never talks to the Minecraft server directly. In demo mode responses are <strong>simulated</strong> and the
        panel is <strong>not connected to the live server</strong>. Dangerous commands (stop, restart, op, ban, …)
        are blocked here — use the VPS console for those.
      </div>

      <div className="card">
        <h2>Live Console</h2>
        <div className="terminal" ref={logRef}>
          <div className="out">
            Chyrx console — {data?.server.name ?? "Chyrx"} ({data?.server.version ?? "Purpur 26.3"})
          </div>
          <div className="out">Type a command below. Safe commands: {SAFE_COMMANDS.join(", ")}.</div>
          {log.map((entry, i) => (
            <div key={i}>
              <div className="cmd">&gt; {entry.command}</div>
              <div className={entry.status === "blocked" ? "err" : "out"}>{entry.output}</div>
            </div>
          ))}
          {busy && <div className="out">Waiting for relay…</div>}
        </div>
        <form className="console-input-row" onSubmit={send}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type a command, e.g. list"
            aria-label="Console command"
            disabled={busy}
          />
          <button className="btn-primary" type="submit" disabled={busy || !input.trim()}>
            Send
          </button>
        </form>
        <div className="mt" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {SAFE_COMMANDS.map((c) => (
            <button key={c} disabled={busy} onClick={() => setInput(c.startsWith("say") ? "say " : c)}>
              {c}
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        <h2>Recent Commands</h2>
        {consoleHistory.length === 0 ? (
          <p className="muted">No commands yet this session.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Command</th>
                <th>Status</th>
                <th>Output</th>
                <th>When</th>
              </tr>
            </thead>
            <tbody>
              {consoleHistory.map((h, i) => (
                <tr key={i} style={{ cursor: "default" }}>
                  <td>
                    <code>{h.command}</code>
                  </td>
                  <td>
                    <span className={`badge ${h.status === "done" ? "badge-green" : h.status === "blocked" ? "badge-red" : "badge"}`}>
                      {h.status}
                    </span>
                  </td>
                  <td className="small" style={{ maxWidth: 420, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {h.output}
                  </td>
                  <td className="small">{new Date(h.at).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </RequireAuth>
  );
}
