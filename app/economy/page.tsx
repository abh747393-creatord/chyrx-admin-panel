// Economy — totals, richest players, and shop notes.
"use client";

import { useRouter } from "next/navigation";
import { PlayerAvatar, RankBadge, RequireAuth } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useData } from "@/lib/store";
import { formatBalance, isAdminRole } from "@/lib/types";

export default function EconomyPage() {
  const { data, loading } = useData();
  const { user } = useAuth();
  const router = useRouter();
  const isAdmin = isAdminRole(user?.role);

  const total = data?.players.reduce((s, p) => s + p.balance, 0) ?? 0;
  const richest = [...(data?.players ?? [])].sort((a, b) => b.balance - a.balance);
  const avg = data?.players.length ? total / data.players.length : 0;

  return (
    <RequireAuth>
      <div className="page-head">
        <h1>Economy</h1>
      </div>
      {loading || !data ? (
        <p className="muted">Loading economy data…</p>
      ) : (
        <>
          <div className="grid grid-3">
            <div className="card">
              <div className="stat-num">{formatBalance(total)}</div>
              <div className="stat-label">Total money in circulation</div>
            </div>
            <div className="card">
              <div className="stat-num">{formatBalance(avg)}</div>
              <div className="stat-label">Average balance per player</div>
            </div>
            <div className="card">
              <div className="stat-num">{data.players.length}</div>
              <div className="stat-label">Players with a balance</div>
            </div>
          </div>

          <div className="card">
            <h2>Richest Players — Top 10</h2>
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
                  {richest.slice(0, 10).map((p, i) => (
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
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <h2>Shop Info</h2>
            <p>
              The in-game shop (/shop) prices fluctuate every 2 hours (±10% per step, clamped to 50–200% of base).
              Rare items (DonutSMP base ≥ $10,000) are priced at half the DonutSMP list, with sell at 45% of buy.
              Daily buy limits on rare items are currently disabled.
            </p>
            <p className="small muted">
              Shop prices are managed on the server (ChyrxShopLimit / fluctuation script on the VPS). This panel
              shows balances only — price editing is not part of the panel yet.
            </p>
          </div>
        </>
      )}
    </RequireAuth>
  );
}
