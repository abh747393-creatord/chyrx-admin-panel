// Economy — totals, richest players, and shop notes. All values are
// live player balances from Supabase.
"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Coins, Search, TrendingUp, Users } from "lucide-react";
import { PageHead, PlayerAvatar, RankBadge, RequireAuth, StatCard } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useData } from "@/lib/store";
import { formatBalance, isAdminRole } from "@/lib/types";

export default function EconomyPage() {
  const { data, loading } = useData();
  const { user } = useAuth();
  const router = useRouter();
  const isAdmin = isAdminRole(user?.role);
  const [query, setQuery] = useState("");

  const total = data?.players.reduce((s, p) => s + p.balance, 0) ?? 0;
  const richest = useMemo(
    () => [...(data?.players ?? [])].sort((a, b) => b.balance - a.balance),
    [data],
  );
  const avg = data?.players.length ? total / data.players.length : 0;
  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    if (!q) return richest;
    return richest.filter((p) => p.name.toLowerCase().includes(q) || (p.clan ?? "").toLowerCase().includes(q));
  }, [richest, query]);

  return (
    <RequireAuth>
      <PageHead title="Economy" sub="Live balances from the server — Vault + EssentialsX." />

      {loading || !data ? (
        <div className="grid grid-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="card"><div className="skeleton" style={{ height: 26 }}>&nbsp;</div><div className="skeleton mt" style={{ height: 14, width: "60%" }}>&nbsp;</div></div>
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-3">
            <StatCard icon={<Coins size={20} />} tone="amber" value={formatBalance(total)} label="Total money in circulation" sub={`${data.players.length} players`} />
            <StatCard icon={<TrendingUp size={20} />} tone="green" value={formatBalance(avg)} label="Average balance per player" sub="Across all registered players" />
            <StatCard icon={<Users size={20} />} tone="violet" value={data.players.length} label="Players with a balance" sub={`Richest: ${richest[0]?.name ?? "—"}`} />
          </div>

          <div className="card">
            <h2>Richest Players — Top 10</h2>
            <div style={{ position: "relative", maxWidth: 320, marginBottom: 12 }}>
              <Search size={16} style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", color: "var(--muted-2)", pointerEvents: "none" }} />
              <input
                placeholder="Search players…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search players"
                style={{ paddingLeft: 34 }}
              />
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Player</th>
                    <th>Rank</th>
                    <th>Balance</th>
                    <th>Share</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.slice(0, 10).map((p, i) => (
                    <tr
                      key={p.uuid}
                      onClick={() => {
                        if (isAdmin) router.push(`/players/${p.uuid}`);
                      }}
                      style={{ cursor: isAdmin ? "pointer" : "default" }}
                    >
                      <td>{i + 1}</td>
                      <td>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                          <PlayerAvatar uuid={p.uuid} name={p.name} size={28} />
                          {p.name}
                        </span>
                      </td>
                      <td>
                        <RankBadge group={p.group} />
                      </td>
                      <td>{formatBalance(p.balance)}</td>
                      <td>{total > 0 ? `${((p.balance / total) * 100).toFixed(1)}%` : "—"}</td>
                    </tr>
                  ))}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={5} className="muted center">No players match “{query}”.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <h2>Shop Prices</h2>
            <p>
              The in-game shop (/shop) prices fluctuate every 2 hours (±10% per step, clamped to 50–200% of base).
              Rare items (DonutSMP base ≥ $10,000) are priced at half the DonutSMP list, with sell at 45% of buy.
              Daily buy limits on rare items are currently disabled.
            </p>
            <p className="small muted" style={{ marginBottom: 0 }}>
              Shop prices are managed on the server (ChyrxShopLimit / fluctuation script on the VPS). This panel
              shows balances only — price editing is not part of the panel yet.
            </p>
          </div>
        </>
      )}
    </RequireAuth>
  );
}
