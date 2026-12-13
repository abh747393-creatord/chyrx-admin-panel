// Server Logs — ADMIN ONLY. Last 300 real lines from Supabase
// server_logs, written by the 30-second VPS sync. Read-only.
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownToLine, Copy, Pause, Play, RefreshCw, ScrollText, Search } from "lucide-react";
import { EmptyState, PageHead, RequireAuth, Skeleton } from "@/components/ui";
import { useData } from "@/lib/store";
import { showToast } from "@/lib/toast";

type Level = "ERROR" | "WARN" | "INFO" | "SUCCESS";

function lineLevel(line: string): Level {
  const match = line.match(/\[[^\]]+\]\s+\[[^\]]*?\/(ERROR|WARN|INFO|DEBUG|TRACE|FATAL)\]/);
  if (match) {
    if (match[1] === "ERROR" || match[1] === "FATAL") return "ERROR";
    if (match[1] === "WARN") return "WARN";
    return "INFO";
  }
  if (line.includes("ERROR") || line.includes("FATAL")) return "ERROR";
  if (line.includes("WARN")) return "WARN";
  if (/\b(done|success|enabled|started)\b/i.test(line)) return "SUCCESS";
  return "INFO";
}

const LEVEL_CLASS: Record<Level, string> = { ERROR: "err", WARN: "warn", INFO: "out", SUCCESS: "out" };
const LEVEL_COLOR: Record<Level, string> = { ERROR: "var(--red)", WARN: "var(--amber)", INFO: "var(--cyan)", SUCCESS: "var(--green)" };

export default function LogsPage() {
  const { data, loading, refresh } = useData();
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState<"ALL" | Level>("ALL");
  const [follow, setFollow] = useState(true);
  const [paused, setPaused] = useState(false);
  const [frozenLines, setFrozenLines] = useState<string[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const viewRef = useRef<HTMLDivElement>(null);

  const logs = data?.serverLogs ?? null;
  const liveLines = logs?.lines ?? [];
  const lines = paused && frozenLines ? frozenLines : liveLines;

  const counts = useMemo(() => {
    const result = { errors: 0, warns: 0, infos: 0, successes: 0, total: lines.length };
    for (const line of lines) {
      const current = lineLevel(line);
      if (current === "ERROR") result.errors += 1;
      else if (current === "WARN") result.warns += 1;
      else if (current === "SUCCESS") result.successes += 1;
      else result.infos += 1;
    }
    return result;
  }, [lines]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return lines.filter((line) => {
      if (level !== "ALL" && lineLevel(line) !== level) return false;
      if (q && !line.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [lines, query, level]);

  useEffect(() => {
    if (!paused && follow && query.trim() === "" && level === "ALL") {
      viewRef.current?.scrollTo({ top: viewRef.current.scrollHeight });
    }
  }, [liveLines, paused, follow, query, level]);

  async function onRefresh() {
    setRefreshing(true);
    try {
      await refresh();
      if (paused) setFrozenLines(data?.serverLogs?.lines ?? []);
    } finally {
      setRefreshing(false);
    }
  }

  function togglePause() {
    if (paused) {
      setPaused(false);
      setFrozenLines(null);
    } else {
      setFrozenLines(liveLines);
      setPaused(true);
    }
  }

  async function copyLine(line: string) {
    try {
      await navigator.clipboard.writeText(line);
      showToast("Log line copied.", "success");
    } catch {
      showToast("Clipboard unavailable in this browser.", "warn");
    }
  }

  return (
    <RequireAuth adminOnly>
      <PageHead
        title="Server Logs"
        sub="Last 300 lines of latest.log from the 30-second VPS sync. Read-only, searchable and severity coloured."
        actions={<span className="badge badge-red">ADMIN ONLY</span>}
      />

      <div className="banner">
        Real log lines only from Supabase (<code>server_logs</code>). Pause freezes this view for reading; it does not pause the Minecraft server or VPS sync.
      </div>

      {loading || !data ? (
        <div className="card"><Skeleton height={18} width="60%" /><div style={{ marginTop: 12 }}><Skeleton height={320} /></div></div>
      ) : !logs || liveLines.length === 0 ? (
        <div className="card">
          <EmptyState icon={<ScrollText size={28} />} title="No log data yet" text="The VPS sync writes the last 300 lines every 30 seconds. If this stays empty, check the server_logs table and sync log." />
        </div>
      ) : (
        <section className="card terminal-shell">
          <div className="terminal-head">
            <span className="window-dots" aria-hidden="true"><span /><span /><span /></span>
            <strong style={{ display: "inline-flex", gap: 7, alignItems: "center" }}><ScrollText size={16} /> latest.log</strong>
            <span className={`badge ${paused ? "badge-amber" : "badge-green"}`}>{paused ? "VIEW PAUSED" : "LIVE VIEW"}</span>
            <span style={{ flex: 1 }} />
            <span className="small muted">Updated {logs.updatedAt ? new Date(logs.updatedAt).toLocaleString() : "—"}</span>
          </div>
          <div style={{ padding: 14 }}>
            <div className="toolbar">
              <div className="search-box">
                <Search size={15} />
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search log lines…" aria-label="Search log lines" autoComplete="off" spellCheck={false} />
              </div>
              <div className="segmented" role="group" aria-label="Severity filter">
                {(["ALL", "ERROR", "WARN", "INFO", "SUCCESS"] as const).map((item) => (
                  <button key={item} type="button" className={level === item ? "active" : ""} aria-pressed={level === item} onClick={() => setLevel(item)}>{item}</button>
                ))}
              </div>
              <button type="button" onClick={togglePause}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? "Resume view" : "Pause view"}</button>
              <button type="button" className="btn-secondary" onClick={onRefresh} disabled={refreshing}><RefreshCw size={14} /> {refreshing ? "Refreshing…" : "Refresh"}</button>
              <label className="small muted" style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                <input type="checkbox" checked={follow} onChange={(event) => setFollow(event.target.checked)} style={{ width: "auto", minHeight: 0 }} />
                Auto-scroll
              </label>
            </div>

            <div className="small muted" style={{ display: "flex", gap: 14, flexWrap: "wrap", margin: "13px 0 10px" }}>
              <span><strong style={{ color: "var(--text)" }}>{counts.total}</strong> lines</span>
              <span><strong style={{ color: "var(--red)" }}>{counts.errors}</strong> errors</span>
              <span><strong style={{ color: "var(--amber)" }}>{counts.warns}</strong> warnings</span>
              <span><strong style={{ color: "var(--cyan)" }}>{counts.infos}</strong> info</span>
              <span><strong style={{ color: "var(--green)" }}>{counts.successes}</strong> success</span>
              <span>Showing <strong style={{ color: "var(--text)" }}>{filtered.length}</strong>{query.trim() || level !== "ALL" ? " matching" : ""}</span>
              {paused && <span style={{ color: "var(--amber)" }}>New sync lines are hidden until Resume.</span>}
            </div>

            {filtered.length === 0 ? (
              <EmptyState icon={<Search size={26} />} title="No matching log lines" text="Try a different search or severity filter." />
            ) : (
              <div className="terminal" ref={viewRef} style={{ maxHeight: "64dvh", minHeight: 380, border: "1px solid var(--border)", borderRadius: 10 }}>
                {filtered.map((line, index) => {
                  const current = lineLevel(line);
                  return (
                    <div key={`${index}-${line.slice(0, 40)}`} className={`log-line ${LEVEL_CLASS[current]}`} style={current === "SUCCESS" ? { color: "var(--green)" } : undefined}>
                      <span className="severity" style={{ color: LEVEL_COLOR[current] }}>{current}</span>
                      <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{line}</span>
                      <button type="button" className="btn-ghost copy-line" aria-label="Copy log line" onClick={() => void copyLine(line)}><Copy size={12} /> Copy</button>
                    </div>
                  );
                })}
              </div>
            )}
            <p className="small muted" style={{ margin: "10px 4px 0", display: "flex", gap: 7, alignItems: "center" }}>
              <ArrowDownToLine size={14} /> Newest lines are at the bottom. Older lines roll off after the latest 300.
            </p>
          </div>
        </section>
      )}
    </RequireAuth>
  );
}
