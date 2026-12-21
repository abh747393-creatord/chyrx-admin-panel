// Console — ADMIN ONLY. Commands use the existing Supabase
// console_commands + VPS relay path. Dangerous commands remain blocked
// in the store and relay; autocomplete never suggests them.
"use client";

import { useMemo, useRef, useState } from "react";
import { Copy, Send, ShieldAlert, Terminal, Trash2 } from "lucide-react";
import { EmptyState, PageHead, RequireAuth } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useData, type ConsoleEntry } from "@/lib/store";
import { formatConsoleOutput } from "@/lib/console-format";
import { completeWord, getSuggestions } from "@/lib/console-suggest";
import { showToast } from "@/lib/toast";

const SAFE_COMMANDS = ["list", "tps", "say", "time set day", "weather clear", "save-all", "locate structure village"];

async function copyText(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(`${label} copied.`, "success");
  } catch {
    showToast("Clipboard unavailable in this browser.", "warn");
  }
}

export default function ConsolePage() {
  const { user, demoMode } = useAuth();
  const { sendConsoleCommand, consoleHistory, data } = useData();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<ConsoleEntry[]>([]);
  const [sel, setSel] = useState(0);
  const [open, setOpen] = useState(false);
  const [suggestionNavigated, setSuggestionNavigated] = useState(false);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const playerNames = useMemo(() => (data?.players ?? []).map((player) => player.name), [data]);
  const formatOutput = (output: string) => formatConsoleOutput(output, playerNames);
  const suggestions = useMemo(() => getSuggestions(input, data?.players ?? []), [input, data]);
  const showDropdown = open && suggestions.length > 0 && !busy;
  const commandHistory = useMemo(
    () => Array.from(new Set(consoleHistory.map((entry) => entry.command).filter(Boolean))),
    [consoleHistory],
  );

  function complete(suggestion: string) {
    setInput(completeWord(input, suggestion));
    setSel(0);
    setSuggestionNavigated(false);
    setHistoryIndex(-1);
    setOpen(true);
    inputRef.current?.focus();
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (suggestions.length > 0 && input.trim()) {
        setOpen(true);
        setSuggestionNavigated(true);
        setSel((value) => (value + 1) % suggestions.length);
      } else if (historyIndex > 0) {
        const next = historyIndex - 1;
        setHistoryIndex(next);
        setInput(commandHistory[next] ?? "");
      } else if (historyIndex === 0) {
        setHistoryIndex(-1);
        setInput("");
      }
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (suggestions.length > 0 && input.trim() && open) {
        setSuggestionNavigated(true);
        setSel((value) => (value - 1 + suggestions.length) % suggestions.length);
      } else if (commandHistory.length > 0) {
        const next = Math.min(historyIndex + 1, commandHistory.length - 1);
        setHistoryIndex(next);
        setInput(commandHistory[next] ?? "");
        setOpen(false);
      }
      return;
    }
    if (event.key === "Tab" && showDropdown) {
      event.preventDefault();
      complete(suggestions[sel] ?? suggestions[0]);
      return;
    }
    // Enter sends the command. It only completes a suggestion when the
    // admin explicitly navigated the dropdown with arrow keys; this
    // fixes the old surprise where Enter appeared not to submit.
    if (event.key === "Enter" && showDropdown && suggestionNavigated) {
      event.preventDefault();
      complete(suggestions[sel] ?? suggestions[0]);
      return;
    }
    if (event.key === "Escape") setOpen(false);
  }

  async function send(event?: React.FormEvent) {
    event?.preventDefault();
    const command = input.trim();
    if (!command || !user || busy) return;
    setInput("");
    setOpen(false);
    setSuggestionNavigated(false);
    setHistoryIndex(-1);
    setBusy(true);
    try {
      const entry = await sendConsoleCommand(user, command);
      setLog((previous) => [...previous, entry]);
      window.setTimeout(() => logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" }), 50);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  const terminalText = log.map((entry) => `> ${entry.command}\n${formatOutput(entry.output)}`).join("\n\n");

  return (
    <RequireAuth adminOnly>
      <PageHead
        title="Server Console"
        sub="Premium terminal for the live VPS relay — results normally return in a few seconds."
        actions={<span className="badge badge-red">ADMIN ONLY</span>}
      />

      <div className="banner">
        <ShieldAlert size={16} style={{ verticalAlign: "-3px", marginRight: 7 }} />
        Commands queue in Supabase (<code>console_commands</code>) and execute through the VPS relay. Dangerous commands
        including raw <code>execute</code>, stop, restart, op and ban remain blocked here.
        {demoMode ? " Demo responses are simulated and clearly labelled." : " Live mode runs on the real server."}
      </div>

      <section className="card terminal-shell">
        <div className="terminal-head">
          <span className="window-dots" aria-hidden="true"><span /><span /><span /></span>
          <strong style={{ display: "inline-flex", gap: 7, alignItems: "center" }}><Terminal size={16} /> Live Console</strong>
          <span className={`status-pill ${data?.server.online ? "on" : "off"}`}><span className={`dot ${data?.server.online ? "dot-on" : "dot-off"}`} />{data?.server.online ? "Online" : "Offline"}</span>
          <span className="small muted">{data?.server.name ?? "Nexora"} · {data?.server.version ?? "Purpur 26.3"}</span>
          <span style={{ flex: 1 }} />
          <button type="button" className="btn-ghost btn-sm" disabled={log.length === 0} onClick={() => void copyText(terminalText, "Terminal output")}><Copy size={14} /> Copy output</button>
          <button type="button" className="btn-ghost btn-sm" disabled={log.length === 0} onClick={() => setLog([])}><Trash2 size={14} /> Clear</button>
        </div>
        <div className="terminal" ref={logRef} aria-live="polite">
          <div className="out">Nexora console — {data?.server.name ?? "Nexora"} ({data?.server.version ?? "Purpur 26.3"})</div>
          <div className="out">Type a command below. Tab completes · Enter sends · ↑ recalls history when suggestions are closed.</div>
          {log.map((entry, index) => (
            <div key={`${entry.id ?? entry.at}-${index}`} style={{ marginTop: 12 }}>
              <div className="cmd">&gt; {entry.command} <span style={{ color: "var(--muted-2)" }}>[{new Date(entry.at).toLocaleTimeString()}]</span></div>
              <div className={entry.status === "blocked" ? "err" : "out"}>{formatOutput(entry.output)}</div>
              <button type="button" className="btn-ghost btn-sm" style={{ minHeight: 28, padding: "2px 7px", marginTop: 4 }} onClick={() => void copyText(formatOutput(entry.output), "Response")}>
                <Copy size={12} /> Copy response
              </button>
            </div>
          ))}
          {busy && <div className="warn" style={{ marginTop: 12 }}>Waiting for VPS relay…</div>}
        </div>
        <div style={{ padding: "0 14px 14px" }}>
          <form className="console-input-row" onSubmit={send}>
            <div style={{ position: "relative", flex: 1 }}>
              <input
                ref={inputRef}
                value={input}
                onChange={(event) => { setInput(event.target.value); setSel(0); setSuggestionNavigated(false); setHistoryIndex(-1); setOpen(true); }}
                onKeyDown={onKeyDown}
                onBlur={() => window.setTimeout(() => setOpen(false), 120)}
                placeholder="Type a command, e.g. list or locate structure village"
                aria-label="Console command"
                disabled={busy}
                autoComplete="off"
                spellCheck={false}
              />
              {showDropdown && (
                <ul className="suggest-list" role="listbox" aria-label="Command suggestions">
                  {suggestions.map((suggestion, index) => (
                    <li
                      key={suggestion}
                      role="option"
                      aria-selected={index === sel}
                      className={index === sel ? "active" : ""}
                      onMouseDown={(event) => { event.preventDefault(); complete(suggestion); }}
                      onMouseEnter={() => { setSel(index); setSuggestionNavigated(true); }}
                    >
                      {suggestion}
                    </li>
                  ))}
                  <li className="suggest-hint">Tab completes · Enter sends · ↑↓ choose suggestion · Esc closes</li>
                </ul>
              )}
            </div>
            <button className="btn-primary" type="submit" disabled={busy || !input.trim()} style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
              <Send size={15} /> {busy ? "Running…" : "Execute"}
            </button>
          </form>
          <div className="mt" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {SAFE_COMMANDS.map((command) => (
              <button
                key={command}
                type="button"
                disabled={busy}
                onClick={() => { setInput(command.startsWith("say") ? "say " : command); setSel(0); setSuggestionNavigated(false); setOpen(true); inputRef.current?.focus(); }}
              >
                {command}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div><h2>Recent Commands</h2><p className="muted small" style={{ margin: 0 }}>Real relay history from Supabase, newest first.</p></div>
          <span className="badge">{consoleHistory.length}</span>
        </div>
        {consoleHistory.length === 0 ? (
          <EmptyState icon={<Terminal size={28} />} title="No commands yet" text="Executed commands and their real relay status will appear here." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Command</th><th>Status</th><th>Output</th><th>When</th><th>Action</th></tr></thead>
              <tbody>
                {consoleHistory.map((entry, index) => (
                  <tr key={entry.id ?? `${entry.at}-${index}`} style={{ cursor: "default" }}>
                    <td><code>{entry.command}</code></td>
                    <td><span className={`badge ${entry.status === "done" ? "badge-green" : entry.status === "blocked" ? "badge-red" : "badge-cyan"}`}>{entry.status}</span></td>
                    <td className="small" style={{ maxWidth: 420, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={formatOutput(entry.output)}>{formatOutput(entry.output)}</td>
                    <td className="small">{new Date(entry.at).toLocaleString()}</td>
                    <td><button type="button" className="icon-link-btn" onClick={() => void copyText(formatOutput(entry.output), "Response")}><Copy size={14} /> Copy</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </RequireAuth>
  );
}
