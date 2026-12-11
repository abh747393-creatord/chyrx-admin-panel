// Console — ADMIN ONLY. Sends commands to Supabase `console_commands`
// for the VPS relay; polls for the completed output. Demo mode simulates
// read-only commands and blocks dangerous ones client-side.
//
// Autocomplete (Minecraft-style tab-completion): as the admin types, a
// dropdown suggests matching commands, subcommands, player names (live,
// online first) and common item ids. Tab / Enter / click completes the
// current word — completing NEVER sends the command; the admin still
// presses Send. Blocked dangerous commands are never suggested.
"use client";

import { useMemo, useRef, useState } from "react";
import { Send, Trash2 } from "lucide-react";
import { PageHead, RequireAuth } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useData, type ConsoleEntry } from "@/lib/store";
import { formatConsoleOutput } from "@/lib/console-format";
import { completeWord, getSuggestions } from "@/lib/console-suggest";

const SAFE_COMMANDS = ["list", "tps", "say", "time set day", "weather clear", "save-all"];

export default function ConsolePage() {
  const { user, demoMode } = useAuth();
  const { sendConsoleCommand, consoleHistory, data } = useData();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<ConsoleEntry[]>([]);
  const [sel, setSel] = useState(0);
  const [open, setOpen] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Rank prefixes are glued onto player names in the server's /list
  // output ("OWNERRockyXreal") — formatConsoleOutput inserts the
  // missing space for display only; the stored output is untouched.
  const playerNames = useMemo(() => (data?.players ?? []).map((p) => p.name), [data]);
  const formatOutput = (output: string) => formatConsoleOutput(output, playerNames);

  const suggestions = useMemo(
    () => getSuggestions(input, data?.players ?? []),
    [input, data],
  );
  const showDropdown = open && suggestions.length > 0 && !busy;

  function complete(s: string) {
    setInput(completeWord(input, s));
    setSel(0);
    setOpen(true);
    inputRef.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" && suggestions.length > 0) {
      e.preventDefault();
      setOpen(true);
      setSel((s) => (s + 1) % suggestions.length);
      return;
    }
    if (e.key === "ArrowUp" && suggestions.length > 0) {
      e.preventDefault();
      setOpen(true);
      setSel((s) => (s - 1 + suggestions.length) % suggestions.length);
      return;
    }
    if (e.key === "Tab" && showDropdown) {
      e.preventDefault();
      complete(suggestions[sel] ?? suggestions[0]);
      return;
    }
    if (e.key === "Enter" && showDropdown) {
      e.preventDefault();
      complete(suggestions[sel] ?? suggestions[0]);
      return;
    }
    if (e.key === "Escape") setOpen(false);
  }

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const cmd = input.trim();
    if (!cmd || !user || busy) return;
    setInput("");
    setOpen(false);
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
      <PageHead
        title="Console"
        sub="Commands run on the live server through the VPS relay."
        actions={<span className="badge badge-red">ADMIN ONLY</span>}
      />

      <div className="banner">
        Commands are queued in Supabase (<code>console_commands</code>) and executed by the VPS relay — the panel
        never talks to the Minecraft server directly.{" "}
        {demoMode ? (
          <>
            In demo mode responses are <strong>simulated</strong> and the panel is <strong>not connected to the
            live server</strong>.
          </>
        ) : (
          <>
            Live mode — commands run on the real server and results return in a few seconds.
          </>
        )}{" "}
        Dangerous commands (stop, restart, op, ban, …) are blocked here — use the VPS console for those.
      </div>

      <div className="card">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>Live Console</h2>
          <button className="btn-ghost btn-sm" onClick={() => setLog([])} disabled={log.length === 0} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Trash2 size={14} /> Clear
          </button>
        </div>
        <div className="terminal" ref={logRef}>
          <div className="out">
            Chyrx console — {data?.server.name ?? "Chyrx"} ({data?.server.version ?? "Purpur 26.3"})
          </div>
          <div className="out">Type a command below. Safe commands: {SAFE_COMMANDS.join(", ")}.</div>
          {log.map((entry, i) => (
            <div key={i}>
              <div className="cmd">&gt; {entry.command}</div>
              <div className={entry.status === "blocked" ? "err" : "out"}>{formatOutput(entry.output)}</div>
            </div>
          ))}
          {busy && <div className="out">Waiting for relay…</div>}
        </div>
        <form className="console-input-row" onSubmit={send}>
          <div style={{ position: "relative", flex: 1 }}>
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                setSel(0);
                setOpen(true);
              }}
              onKeyDown={onKeyDown}
              onBlur={() => setOpen(false)}
              placeholder="Type a command, e.g. list — Tab completes"
              aria-label="Console command"
              disabled={busy}
              autoComplete="off"
              spellCheck={false}
            />
            {showDropdown && (
              <ul className="suggest-list" role="listbox" aria-label="Command suggestions">
                {suggestions.map((s, i) => (
                  <li
                    key={s}
                    role="option"
                    aria-selected={i === sel}
                    className={i === sel ? "active" : ""}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      complete(s);
                    }}
                    onMouseEnter={() => setSel(i)}
                  >
                    {s}
                  </li>
                ))}
                <li className="suggest-hint">Tab / Enter to complete · ↑↓ to choose · Esc to close</li>
              </ul>
            )}
          </div>
          <button className="btn-primary" type="submit" disabled={busy || !input.trim()} style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
            <Send size={15} /> Send
          </button>
        </form>
        <div className="mt" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {SAFE_COMMANDS.map((c) => (
            <button
              key={c}
              disabled={busy}
              onClick={() => {
                setInput(c.startsWith("say") ? "say " : c);
                setSel(0);
                setOpen(true);
                inputRef.current?.focus();
              }}
            >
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
          <div className="table-wrap">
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
                      {formatOutput(h.output)}
                    </td>
                    <td className="small">{new Date(h.at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </RequireAuth>
  );
}
