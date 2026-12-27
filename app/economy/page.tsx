// Economy — real synced balances only. Shop prices are intentionally
// shown as Not Configured because no price database is synced to the
// panel; inventing a catalog would be fake data.
"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Coins, Crown, Eye, Search, Store, TrendingUp, Users } from "lucide-react";
import { EmptyState, OnlineDot, PageHead, PlayerAvatar, RankBadge, RequireAuth, Skeleton, StatCard } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useData } from "@/lib/store";
import { formatBalance, isAdminRole } from "@/lib/types";
import { getSupabase } from "@/lib/supabase";

const PAGE_SIZE = 10;

// Fallback picker items when the shop catalog has not synced yet. The
// main picker list comes from the live shop_items table (same data as
// the Shop Prices page), so it carries every shop item with images.
const NIGHT_MARKET_FALLBACK_ITEMS = [
  "DEEPSLATE","COBBLESTONE","STONE","DIRT","SAND","GRAVEL","OAK_LOG","SPRUCE_LOG",
  "BIRCH_LOG","IRON_INGOT","GOLD_INGOT","COPPER_INGOT","DIAMOND","EMERALD",
  "NETHERITE_INGOT","COAL","REDSTONE","LAPIS_LAZULI","QUARTZ","AMETHYST_SHARD",
  "OBSIDIAN","NETHERRACK","SOUL_SAND","GLOWSTONE_DUST","BLAZE_ROD","ENDER_PEARL",
  "STRING","BONE","ROTTEN_FLESH","GUNPOWDER","SLIME_BALL","WHEAT","CARROT",
  "POTATO","SUGAR_CANE","BAMBOO","KELP","COCOA_BEANS","HONEYCOMB","LEATHER",
  "FEATHER","EGG","MILK_BUCKET","APPLE","GOLDEN_CARROT","EXPERIENCE_BOTTLE",
];

interface PickerItem { material: string; category: string; sellPrice: number | null }

const prettyItem = (id: string) =>
  id.toLowerCase().replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

// Item icons: local textures first (public/items/), then mcasset.cloud CDN.
const MCASSET_BASE = "https://assets.mcasset.cloud/1.21.11/assets/minecraft/textures";
function PickerIcon({ material }: { material: string }) {
  const name = material.toLowerCase();
  const urls = [
    `/items/item/${name}.png`, `/items/block/${name}.png`,
    `${MCASSET_BASE}/item/${name}.png`, `${MCASSET_BASE}/block/${name}.png`,
  ];
  const [idx, setIdx] = useState(0);
  if (idx >= urls.length) return <div style={{ width: 40, height: 40 }} aria-hidden />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={urls[idx]} alt="" width={40} height={40} loading="lazy" draggable={false}
      style={{ imageRendering: "pixelated" }} onError={() => setIdx((i) => i + 1)} />
  );
}

function NightMarketCard() {
  const { user } = useAuth();
  const { submitNightMarket, submitNightMarketRandom, submitNightMarketTime } = useData();
  const [current, setCurrent] = useState<{ item: string; price: number }>({ item: "DEEPSLATE", price: 2 });
  const [item, setItem] = useState("DEEPSLATE");
  const [price, setPrice] = useState("2");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [randomizing, setRandomizing] = useState(false);
  const [startHour, setStartHour] = useState("0");
  const [endHour, setEndHour] = useState("24");
  const [savingTime, setSavingTime] = useState(false);
  const [picker, setPicker] = useState<PickerItem[]>([]);
  const [pickerQuery, setPickerQuery] = useState("");
  const [pickerCategory, setPickerCategory] = useState("all");

  // Picker catalog: every item from the live shop sync (Shop Prices data).
  useEffect(() => {
    const sb = getSupabase();
    if (!sb) return;
    void sb.from("shop_items").select("material,file,sell_price").limit(3000)
      .then(({ data }) => {
        const seen = new Map<string, PickerItem>();
        for (const row of (data ?? []) as { material: string | null; file: string; sell_price: number | null }[]) {
          const material = (row.material ?? "").trim().toUpperCase();
          if (!/^[A-Z0-9_]+$/.test(material) || seen.has(material)) continue;
          const category = row.file.replace(/\.yml$/i, "").split("/").pop() ?? "Shop";
          seen.set(material, { material, category, sellPrice: row.sell_price });
        }
        if (seen.size > 0) {
          setPicker(Array.from(seen.values()).sort((a, b) => a.material.localeCompare(b.material)));
        }
      });
  }, []);

  const pickerItems = picker.length > 0 ? picker
    : NIGHT_MARKET_FALLBACK_ITEMS.map((material) => ({ material, category: "Common", sellPrice: null }));
  const categories = useMemo(
    () => Array.from(new Set(pickerItems.map((i) => i.category))).sort(),
    [pickerItems],
  );
  const visibleItems = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase().replace(/\s+/g, "_");
    return pickerItems.filter((i) =>
      (pickerCategory === "all" || i.category === pickerCategory) &&
      (!q || i.material.toLowerCase().includes(q)));
  }, [pickerItems, pickerQuery, pickerCategory]);
  const RENDER_CAP = 400;

  useEffect(() => {
    const sb = getSupabase();
    if (!sb) return;
    void sb.from("admin_actions").select("details,status,created_at")
      .in("action", ["nightmarket_set", "nightmarket_random"]).eq("status", "done")
      .order("created_at", { ascending: false }).limit(1)
      .then(({ data }) => {
        const d = (data?.[0]?.details ?? null) as { item?: string; price?: number } | null;
        if (d?.item && typeof d.price === "number") {
          setCurrent({ item: d.item, price: d.price });
          setItem(d.item); setPrice(String(d.price));
        }
      });
  }, []);

  async function save() {
    if (!user) return;
    const normalized = item.trim().toUpperCase().replace(/\s+/g, "_");
    const value = Number(price);
    if (!/^[A-Z0-9_]+$/.test(normalized)) {
      setError("Invalid item name. Use a Minecraft item ID like DEEPSLATE or IRON_INGOT.");
      return;
    }
    if (!Number.isFinite(value) || value <= 0) {
      setError("Price must be a number above zero.");
      return;
    }
    setError(""); setSaving(true);
    try {
      await submitNightMarket(user, normalized, value);
      setCurrent({ item: normalized, price: value });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not queue the change.");
    } finally { setSaving(false); }
  }

  async function randomize() {
    if (!user) return;
    setError(""); setRandomizing(true);
    try {
      await submitNightMarketRandom(user);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not queue the random change.");
    } finally { setRandomizing(false); }
  }

  async function saveTime() {
    if (!user) return;
    const start = Number(startHour);
    const end = Number(endHour);
    if (!Number.isInteger(start) || !Number.isInteger(end) ||
        start < 0 || start > 23 || end < 1 || end > 24 || start === end) {
      setError("Open hours: start 0-23, end 1-24, and different. Use 0 and 24 for always open.");
      return;
    }
    setError(""); setSavingTime(true);
    try {
      await submitNightMarketTime(user, start, end);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not queue the hours change.");
    } finally { setSavingTime(false); }
  }

  return (
    <section className="card" style={{ marginBottom: 16 }}>
      <div className="card-head">
        <div>
          <h2>Night Market</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Players sell this item to the Night Merchant NPC in the lobby. No per-player limit.
            The item also rotates automatically every 2 hours to a random common item at a
            random price (capped at $25).
            Currently: <strong>{current.item}</strong> at <strong>${current.price}</strong> each.
          </p>
        </div>
      </div>
      <div className="toolbar" style={{ marginBottom: 10 }}>
        <div className="search-box">
          <Search size={16} />
          <input placeholder={`Search ${pickerItems.length.toLocaleString()} items…`} value={pickerQuery}
            onChange={(e) => setPickerQuery(e.target.value)} aria-label="Search Night Market items" />
        </div>
        <select value={pickerCategory} onChange={(e) => setPickerCategory(e.target.value)}
          aria-label="Night Market item category">
          <option value="all">All Categories</option>
          {categories.map((c) => <option key={c} value={c}>{prettyItem(c)}</option>)}
        </select>
      </div>
      <div
        style={{
          display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(104px, 1fr))",
          gap: 8, maxHeight: 440, overflowY: "auto", padding: 4, marginBottom: 10,
          border: "1px solid var(--border, rgba(255,255,255,0.08))", borderRadius: 12,
        }}
        role="listbox" aria-label="Night Market item picker"
      >
        {visibleItems.slice(0, RENDER_CAP).map((entry) => {
          const selected = item.trim().toUpperCase() === entry.material;
          return (
            <button
              key={entry.material} type="button" role="option" aria-selected={selected}
              onClick={() => setItem(entry.material)}
              title={`${prettyItem(entry.material)} (${entry.material})`}
              style={{
                display: "flex", flexDirection: "column", alignItems: "center", gap: 4,
                padding: "10px 6px", borderRadius: 10, cursor: "pointer", textAlign: "center",
                background: selected ? "var(--elevated, rgba(255,255,255,0.08))" : "transparent",
                border: selected
                  ? "2px solid var(--amber, #f5a623)"
                  : "1px solid var(--border, rgba(255,255,255,0.08))",
                color: "inherit",
              }}
            >
              <PickerIcon material={entry.material} />
              <span className="small" style={{ lineHeight: 1.25 }}>{prettyItem(entry.material)}</span>
              {entry.sellPrice !== null && entry.sellPrice >= 0 ? (
                <span className="muted small">Shop sell ${entry.sellPrice.toFixed(2)}</span>
              ) : null}
            </button>
          );
        })}
        {visibleItems.length === 0 ? (
          <p className="muted small" style={{ margin: 12 }}>
            No items match. You can still type any exact item ID below.
          </p>
        ) : null}
      </div>
      {visibleItems.length > RENDER_CAP ? (
        <p className="muted small" style={{ margin: "0 0 10px" }}>
          Showing first {RENDER_CAP} of {visibleItems.length.toLocaleString()} items — search or pick a category to narrow it down.
        </p>
      ) : null}
      <div className="toolbar" style={{ marginBottom: 10 }}>
        <div className="search-box">
          <Search size={16} />
          <input placeholder="Selected item ID, e.g. DEEPSLATE" value={item}
            onChange={(e) => setItem(e.target.value)} aria-label="Night Market item" />
        </div>
        <input type="number" min="0.01" step="0.01" placeholder="Price ($)" value={price}
          onChange={(e) => setPrice(e.target.value)} aria-label="Night Market price"
          style={{ width: 130 }} />
        <button type="button" onClick={() => void save()} disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={() => void randomize()} disabled={randomizing}
          title="Pick a random common item at a random price (capped)">
          {randomizing ? "Randomizing…" : "🎲 Random"}
        </button>
      </div>
      <div className="toolbar" style={{ marginBottom: 10 }}>
        <span className="small">Open hours (PKT):</span>
        <input type="number" min="0" max="23" step="1" value={startHour}
          onChange={(e) => setStartHour(e.target.value)} aria-label="Night Market start hour"
          style={{ width: 80 }} />
        <span className="small">:00 to</span>
        <input type="number" min="1" max="24" step="1" value={endHour}
          onChange={(e) => setEndHour(e.target.value)} aria-label="Night Market end hour"
          style={{ width: 80 }} />
        <span className="small">:00</span>
        <button type="button" onClick={() => void saveTime()} disabled={savingTime}>
          {savingTime ? "Saving…" : "Save Hours"}
        </button>
        <span className="muted small">0 to 24 = always open. Example: 20 to 2 = 8 PM to 2 AM.</span>
      </div>
      {error ? <p className="small" style={{ color: "var(--red, #e5484d)", margin: "0 0 10px" }}>{error}</p> : null}
      <p className="muted small" style={{ margin: 0 }}>
        Scroll the item grid and click an item to select it, then set the price and Save.
        Any Minecraft item works — if it is not in the grid, type the exact item ID. An unknown item is
        rejected by the server and nothing changes. You can also use the in-game command
        (OP/admin only): <code>/nightmarket set &lt;item&gt; &lt;price&gt;</code> — for example{" "}
        <code>/nightmarket set DEEPSLATE 2</code>, or <code>/nightmarket random</code> for a
        random item and price right now.
      </p>
    </section>
  );
}

export default function EconomyPage() {
  const { data, loading } = useData();
  const { user } = useAuth();
  const router = useRouter();
  const isAdmin = isAdminRole(user?.role);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"all" | "online" | "offline">("all");
  const [sort, setSort] = useState<"desc" | "asc" | "name">("desc");
  const [page, setPage] = useState(1);

  const players = data?.players ?? [];
  const total = players.reduce((sum, player) => sum + player.balance, 0);
  const average = players.length ? total / players.length : 0;
  const richest = useMemo(() => [...players].sort((a, b) => b.balance - a.balance)[0] ?? null, [players]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = players.filter((player) => {
      if (q && !(player.name.toLowerCase().includes(q) || (player.clan ?? "").toLowerCase().includes(q))) return false;
      if (status === "online" && !player.online) return false;
      if (status === "offline" && player.online) return false;
      return true;
    });
    return [...list].sort((a, b) => sort === "name" ? a.name.localeCompare(b.name) : sort === "asc" ? a.balance - b.balance : b.balance - a.balance);
  }, [players, query, sort, status]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  useEffect(() => setPage(1), [query, status, sort]);
  useEffect(() => { if (page > pageCount) setPage(pageCount); }, [page, pageCount]);

  return (
    <RequireAuth>
      <PageHead title="Economy" sub="Live Vault + EssentialsX balances from the server sync." />
      {loading || !data ? (
        <div className="grid grid-4">{[0,1,2,3].map((i) => <div key={i} className="card"><Skeleton height={26} /><div style={{ marginTop: 12 }}><Skeleton height={14} width="60%" /></div></div>)}</div>
      ) : (
        <>
          <div className="grid grid-4" style={{ marginBottom: 16 }}>
            <StatCard icon={<Coins size={20} />} tone="amber" value={formatBalance(total)} label="Total Economy" sub="Money in circulation" status="neutral" />
            <StatCard icon={<TrendingUp size={20} />} tone="green" value={formatBalance(average)} label="Average Balance" sub="Across registered players" status="neutral" />
            <StatCard icon={<Crown size={20} />} tone="violet" value={richest?.name ?? "—"} label="Richest Player" sub={richest ? formatBalance(richest.balance) : "No players yet"} status={richest?.online ? "online" : "neutral"} />
            <StatCard icon={<Users size={20} />} tone="cyan" value={players.length} label="Total Players" sub={`${players.filter((player) => player.online).length} online now`} status={data.server.online ? "online" : "offline"} />
          </div>

          {isAdmin ? <NightMarketCard /> : null}

          <section className="card">
            <div className="card-head">
              <div><h2>Player Balances</h2><p className="muted small" style={{ margin: 0 }}>{filtered.length} matching players · sorted by {sort === "name" ? "name" : sort === "asc" ? "lowest balance" : "highest balance"}</p></div>
            </div>
            <div className="toolbar" style={{ marginBottom: 14 }}>
              <div className="search-box"><Search size={16} /><input placeholder="Search player or clan…" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search economy players" /></div>
              <div className="segmented" role="group" aria-label="Economy status filter">
                {(["all", "online", "offline"] as const).map((item) => <button key={item} type="button" className={status === item ? "active" : ""} aria-pressed={status === item} onClick={() => setStatus(item)}>{item === "all" ? "All" : item === "online" ? "Online" : "Offline"}</button>)}
              </div>
              <select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)} aria-label="Sort balances">
                <option value="desc">Balance: High → Low</option>
                <option value="asc">Balance: Low → High</option>
                <option value="name">Name A–Z</option>
              </select>
            </div>
            {filtered.length === 0 ? (
              <EmptyState icon={<Search size={28} />} title="No balances match" text="Try a different search or status filter." />
            ) : (
              <>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>#</th><th>Player</th><th>Rank</th><th>Balance</th><th>Share</th><th>Status</th><th>Action</th></tr></thead>
                    <tbody>
                      {pageRows.map((player, index) => (
                        <tr key={player.uuid} onClick={() => { if (isAdmin) router.push(`/players/${player.uuid}`); }} style={{ cursor: isAdmin ? "pointer" : "default" }}>
                          <td><span className="rank-number">#{(safePage - 1) * PAGE_SIZE + index + 1}</span></td>
                          <td><span className="player-cell"><PlayerAvatar uuid={player.uuid} name={player.name} size={34} /><strong>{player.name}</strong></span></td>
                          <td><RankBadge group={player.group} /></td>
                          <td><strong>{formatBalance(player.balance)}</strong></td>
                          <td>{total > 0 ? `${((player.balance / total) * 100).toFixed(1)}%` : "—"}</td>
                          <td><OnlineDot online={player.online} /></td>
                          <td>{isAdmin ? <button type="button" className="icon-link-btn" onClick={(event) => { event.stopPropagation(); router.push(`/players/${player.uuid}`); }}><Eye size={15} /> Detail</button> : <span className="muted small">—</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="pagination">
                  <span>Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filtered.length)} of {filtered.length}</span>
                  <div className="pagination-actions">
                    <button type="button" disabled={safePage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button>
                    <span>Page {safePage} / {pageCount}</span>
                    <button type="button" disabled={safePage >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>Next</button>
                  </div>
                </div>
              </>
            )}
          </section>

          <section className="card not-configured">
            <Store size={34} color="var(--amber)" />
            <h2 style={{ marginTop: 12 }}>Shop Prices Not Configured</h2>
            <p className="muted" style={{ maxWidth: 720, margin: "0 auto" }}>
              In-game <code>/shop</code> prices fluctuate every 2 hours (±10%, clamped to 50–200% of base), but the current
              The VPS sync does not send a real price catalog to this panel, so no fake prices or invented catalog are shown here.
            </p>
            <p className="small muted" style={{ marginBottom: 0 }}>When the shop price database is added to the sync, this section will show real prices.</p>
          </section>
        </>
      )}
    </RequireAuth>
  );
}
