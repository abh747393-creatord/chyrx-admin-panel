// Server Logs — ADMIN ONLY. Shows the last 300 lines of the Minecraft
// server log (/opt/minecraft/logs/latest.log), pushed to Supabase
// `server_logs` by the VPS sync every minute. Read-only: no commands,
// no Stop/Restart here — this page is for watching the log, not
// controlling the server. Real log lines only; until the sync writes
// its first row the page shows an honest empty state, never fake lines.
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownToLine, RefreshCw, ScrollText, Search } from "lucide-react";
import { EmptyState, PageHead, RequireAuth, Skeleton } from "@/components/ui";
import { useData } from "@/lib/store";

type Level = "ERROR" | "WARN" | "INFO";

/** Severity of one log line, from the standard format
 * `[HH:MM:SS] [Thread/LEVEL]: message`. Falls back to a plain
 * ERROR/WARN substring match for non-standard lines. */
function lineLevel(line: string): Level {
  const m = line.match(/\[[^\]]+\]\s+\[[^\]]*?\/(ERROR|WARN|INFO|DEBUG|TRACE|FATAL)\]/);
  if (m) {
    const lvl = m[1];
    if (lvl === "ERROR" || lvl === "FATAL") return "ERROR";
    if (lvl === "WARN") return "WARN";
    return "INFO";
  }
  if (line.includes("ERROR")) return "ERROR";
  if (line.includes("WARN")) return "WARN";
  return "INFO";
}

const LEVEL_CLASS: Record<Level, string> = {
  ERROR: "err",
  WARN: "warn",
  INFO: "out",
};

export default function LogsPage() {
  const { data, loading, refresh } = useData();
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState<"ALL" | Level>("ALL");
  const [follow, setFollow] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const viewRef = useRef<HTMLDivElement>(null);

  const logs = data?.serverLogs ?? null;
  const lines = logs?.lines ?? [];

  const counts = useMemo(() => {
    let errors = 0;
    let warns = 0;
    for (const line of lines) {
      const lvl = lineLevel(line);
      if (lvl === "ERROR") errors += 1;
      else if (lvl === "WARN") warns += 1;
    }
    return { errors, warns, total: lines.length };
  }, [lines]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return lines.filter((line) => {
      if (level !== "ALL" && lineLevel(line) !== level) return false;
      if (q && !line.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [lines, query, level]);

  // Follow latest: when the sync writes new lines (and no filter is
  // hiding them), scroll the view to the bottom — but only while the
  // toggle is on, so reading older lines never gets yanked away.
  useEffect(() => {
    if (follow && query.trim() === "" && level === "ALL") {
      viewRef.current?.scrollTo({ top: viewRef.current.scrollHeight });
    }
  }, [lines, follow, query, level]);

  async function onRefresh() {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <RequireAuth adminOnly>
      <PageHead
        title="Server Logs"
        sub="Last 300 lines of latest.log, refreshed by the VPS sync every minute. Read-only — errors and warnings are highlighted."
        actions={<span className="badge badge-red">ADMIN ONLY</span>}
      />

      <div className="banner">
        Logs come from the live server log via Supabase (<code>server_logs</code>) — the panel never reads the
        log file directly. Nothing here is simulated: if the sync has not written yet, this page says so instead
        of showing made-up lines.
      </div>

      {loading || !data ? (
        <div className="card">
          <Skeleton height={18} width="60%" />
          <div style={{ marginTop: 12 }}>
            <Skeleton height={300} />
          </div>
        </div>
      ) : !logs || lines.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<ScrollText size={28} />}
            title="No log data yet"
            text="The VPS sync writes the last 300 lines of latest.log every minute. If this stays empty, check that the server_logs table exists on Supabase (supabase/schema.sql) and that the sync log has no server_logs errors."
          />
        </div>
      ) : (
        <div className="card">
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
            <div style={{ position: "relative", flex: "1 1 240px" }}>
              <Search size={15} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter log lines…"
                aria-label="Filter log lines"
                autoComplete="off"
                spellCheck={false}
                style={{ width: "100%", paddingLeft: 32 }}
              />
            </div>
            <select value={level} onChange={(e) => setLevel(e.target.value as "ALL" | Level)} aria-label="Severity filter">
              <option value="ALL">All levels</option>
              <option value="ERROR">Errors only</option>
              <option value="WARN">Warnings only</option>
              <option value="INFO">Info only</option>
            </select>
            <button className="btn-secondary" onClick={onRefresh} disabled={refreshing} style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
              <RefreshCw size={14} /> {refreshing ? "Refreshing…" : "Refresh"}
            </button>
            <label className="small muted" style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} />
              Follow latest
            </label>
          </div>

          <div className="small muted" style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
            <span>
              <strong style={{ color: "var(--text)" }}>{counts.total}</strong> lines
            </span>
            <span>
              <strong style={{ color: "var(--red)" }}>{counts.errors}</strong> errors
            </span>
            <span>
              <strong style={{ color: "var(--amber)" }}>{counts.warns}</strong> warnings
            </span>
            <span>
              Showing <strong style={{ color: "var(--text)" }}>{filtered.length}</strong>
              {query.trim() || level !== "ALL" ? " matching" : ""}
            </span>
            <span style={{ marginLeft: "auto" }}>
              Last updated: {logs.updatedAt ? new Date(logs.updatedAt).toLocaleString() : "—"}
            </span>
          </div>

          {filtered.length === 0 ? (
            <p className="muted">No log lines match this filter.</p>
          ) : (
            <div className="terminal" ref={viewRef} style={{ maxHeight: "62vh", minHeight: 360 }}>
              {filtered.map((line, i) => (
                <div key={i} className={LEVEL_CLASS[lineLevel(line)]}>
                  {line}
                </div>
              ))}
            </div>
          )}

          <p className="small muted" style={{ margin: "10px 4px 0", display: "flex", gap: 7, alignItems: "center" }}>
            <ArrowDownToLine size={14} />
            Newest lines are at the bottom. The sync keeps the last 300 lines — older lines roll off as new ones arrive.
          </p>
        </div>
      )}
    </RequireAuth>
  );
}
