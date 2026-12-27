// Shop Prices — live EconomyShopGUI catalog synced from the VPS
// (shops/*.yml prices + transactions.db buy/sell counts). Admin stock
// and sell toggles queue a shop_actions row; the VPS relay applies it
// to the real in-game shop (buy:-1 / sell:-1) and reloads the shop.
// Real data only — no invented prices or stats.
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PackageX, Search, ShoppingCart, Store, TrendingDown, TrendingUp } from "lucide-react";
import { EmptyState, PageHead, RequireAuth, Skeleton, StatCard } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import { showToast } from "@/lib/toast";
import { isAdminRole } from "@/lib/types";

interface ShopItem {
  id: string;
  file: string;
  item_key: string;
  material: string | null;
  buy_price: number | null;
  sell_price: number | null;
  bought_count: number;
  sold_count: number;
}
interface ShopMeta { tx_count: number; tx_from: string | null; tx_to: string | null; synced_at: string | null }

const PAGE_SIZE = 25;
// Quantity per buy/sell from EconomyShopGUI stack-size (Rocky order
// 2026-12-27). Items not listed are x1. Regenerate from shop configs
// when stack sizes change.
const STACK_SIZES: Record<string, number> = {"resources.yml|copper_ingot": 9, "resources.yml|redstone": 9, "resources.yml|iron_ingot": 9, "resources.yml|gold_ingot": 9, "resources.yml|diamond": 9, "resources.yml|emerald": 9, "resources.yml|netherite_ingot": 9, "resources.yml|quartz": 9, "resources.yml|coal": 9, "resources.yml|lapis_lazuli": 9, "resources.yml|amethyst_shard": 9, "resources.yml|resin_brick": 9, "Farming/crops.yml|melon": 4, "Farming/crops.yml|pumpkin": 4, "Farming/crops.yml|cactus": 4, "Farming/crops.yml|wheat": 4, "Farming/crops.yml|carrot": 4, "Farming/crops.yml|potato": 4, "Farming/crops.yml|kelp": 4, "Farming/crops.yml|sugar_cane": 4, "Farming/crops.yml|nether_wart": 4, "Farming/crops.yml|beetroot": 4, "Farming/crops.yml|sweet_berries": 4, "Farming/crops.yml|glow_berries": 4, "Farming/crops.yml|honeycomb": 4, "Farming/crops.yml|sugar": 4, "Farming/crops.yml|chorus_fruit": 4, "Farming/crops.yml|bamboo": 4, "Farming/crops.yml|egg": 4, "Farming/crops.yml|bone_meal": 32, "Farming/food.yml|cookie": 16, "Farming/food.yml|bread": 16, "Farming/food.yml|baked_potato": 16, "Farming/food.yml|cooked_beef": 8, "Farming/food.yml|cooked_mutton": 8, "Farming/food.yml|cooked_porkchop": 8, "Farming/food.yml|cooked_chicken": 8, "Farming/food.yml|cooked_cod": 8, "Farming/food.yml|cooked_salmon": 8, "Farming/food.yml|cooked_rabbit": 4, "Farming/food.yml|apple": 4, "Farming/food.yml|pumpkin_pie": 4, "Farming/food.yml|golden_carrot": 4, "Magic/potions.yml|glass_bottle": 3, "Magic/potions.yml|nether_wart": 4, "Magic/potions.yml|blaze_powder": 16, "Magic/potions.yml|glowstone_dust": 8, "Decoration/dyes.yml|white_dye": 4, "Decoration/dyes.yml|light_gray_dye": 4, "Decoration/dyes.yml|gray_dye": 4, "Decoration/dyes.yml|black_dye": 4, "Decoration/dyes.yml|brown_dye": 4, "Decoration/dyes.yml|red_dye": 4, "Decoration/dyes.yml|orange_dye": 4, "Decoration/dyes.yml|yellow_dye": 4, "Decoration/dyes.yml|lime_dye": 4, "Decoration/dyes.yml|green_dye": 4, "Decoration/dyes.yml|cyan_dye": 4, "Decoration/dyes.yml|light_blue_dye": 4, "Decoration/dyes.yml|blue_dye": 4, "Decoration/dyes.yml|purple_dye": 4, "Decoration/dyes.yml|magenta_dye": 4, "Decoration/dyes.yml|pink_dye": 4, "Mobs/mob_drops.yml|rotten_flesh": 16, "Mobs/mob_drops.yml|gunpowder": 16, "Mobs/mob_drops.yml|string": 16, "Mobs/mob_drops.yml|feather": 16, "Mobs/mob_drops.yml|bone": 16, "Mobs/mob_drops.yml|wind_charge": 8, "Mobs/mob_drops.yml|spider_eye": 8, "Mobs/mob_drops.yml|ink_sac": 4, "Mobs/mob_drops.yml|leather": 4, "Mobs/mob_drops.yml|phantom_membrane": 4, "Mobs/mob_drops.yml|shulker_shell": 4, "Mobs/mob_drops.yml|blaze_rod": 4, "Mobs/mob_drops.yml|breeze_rod": 4, "Mobs/mob_drops.yml|fermented_spider_eye": 4, "Mobs/mob_drops.yml|magma_cream": 4, "Mobs/mob_drops.yml|slime_ball": 4, "Mobs/mob_drops.yml|ender_pearl": 4, "Building/wood.yml|oak_planks": 4, "Building/wood.yml|oak_stairs": 4, "Building/wood.yml|oak_slab": 6, "Building/wood.yml|oak_fence": 3, "Building/wood.yml|spruce_planks": 4, "Building/wood.yml|spruce_stairs": 4, "Building/wood.yml|spruce_slab": 6, "Building/wood.yml|spruce_fence": 3, "Building/wood.yml|birch_planks": 4, "Building/wood.yml|birch_stairs": 4, "Building/wood.yml|birch_slab": 6, "Building/wood.yml|birch_fence": 3, "Building/wood.yml|jungle_planks": 4, "Building/wood.yml|jungle_stairs": 4, "Building/wood.yml|jungle_slab": 6, "Building/wood.yml|jungle_fence": 3, "Building/wood.yml|acacia_planks": 4, "Building/wood.yml|acacia_stairs": 4, "Building/wood.yml|acacia_slab": 6, "Building/wood.yml|acacia_fence": 3, "Building/wood.yml|dark_oak_planks": 4, "Building/wood.yml|dark_oak_stairs": 4, "Building/wood.yml|dark_oak_slab": 6, "Building/wood.yml|dark_oak_fence": 3, "Building/wood.yml|mangrove_planks": 4, "Building/wood.yml|mangrove_stairs": 4, "Building/wood.yml|mangrove_slab": 6, "Building/wood.yml|mangrove_fence": 3, "Building/wood.yml|cherry_planks": 4, "Building/wood.yml|cherry_stairs": 4, "Building/wood.yml|cherry_slab": 6, "Building/wood.yml|cherry_fence": 3, "Building/wood.yml|pale_oak_planks": 4, "Building/wood.yml|pale_oak_stairs": 4, "Building/wood.yml|pale_oak_slab": 6, "Building/wood.yml|pale_oak_fence": 3, "Building/wood.yml|bamboo_planks": 4, "Building/wood.yml|bamboo_stairs": 4, "Building/wood.yml|bamboo_slab": 6, "Building/wood.yml|bamboo_fence": 3, "Building/wood.yml|crimson_planks": 4, "Building/wood.yml|crimson_stairs": 4, "Building/wood.yml|crimson_slab": 6, "Building/wood.yml|crimson_fence": 3, "Building/wood.yml|warped_planks": 4, "Building/wood.yml|warped_stairs": 4, "Building/wood.yml|warped_slab": 6, "Building/wood.yml|warped_fence": 3};
const qtyOf = (i: ShopItem) => STACK_SIZES[i.id] ?? 1;
const nameOf = (key: string) => key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
const money = (v: number | null) => {
  if (v === null || v < 0) return "—";
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1000) return `$${Math.round(v).toLocaleString()}`;
  return `$${v.toFixed(2)}`;
};

export default function ShopPage() {
  const { user } = useAuth();
  const isAdmin = isAdminRole(user?.role);
  const [items, setItems] = useState<ShopItem[]>([]);
  const [meta, setMeta] = useState<ShopMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"name" | "buy" | "sell" | "bought" | "sold">("name");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured) { setLoading(false); return; }
    const sb = getSupabase();
    if (!sb) { setLoading(false); return; }
    const [itemsRes, metaRes] = await Promise.all([
      sb.from("shop_items").select("*").limit(3000),
      sb.from("shop_meta").select("*").eq("id", 1).maybeSingle(),
    ]);
    if (itemsRes.data) setItems(itemsRes.data as ShopItem[]);
    if (metaRes.data) setMeta(metaRes.data as ShopMeta);
    setLoading(false);
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);
  useEffect(() => setPage(1), [query, sort]);

  const act = async (item: ShopItem, action: string, label: string) => {
    setBusy(item.id + action);
    const { error } = await getSupabase()!.from("shop_actions")
      .insert({ item_id: item.id, action, created_by: user?.name ?? "admin" });
    setBusy(null);
    if (error) showToast(`Could not queue: ${error.message}`, "warn");
    else showToast(`${nameOf(item.item_key)}: ${label} queued — applies to the in-game shop within seconds.`, "success");
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = items.filter((i) => !q || i.item_key.includes(q) || (i.material ?? "").toLowerCase().includes(q));
    const by = {
      name: (a: ShopItem, b: ShopItem) => a.item_key.localeCompare(b.item_key),
      buy: (a: ShopItem, b: ShopItem) => (b.buy_price ?? 0) - (a.buy_price ?? 0),
      sell: (a: ShopItem, b: ShopItem) => (b.sell_price ?? 0) - (a.sell_price ?? 0),
      bought: (a: ShopItem, b: ShopItem) => b.bought_count - a.bought_count,
      sold: (a: ShopItem, b: ShopItem) => b.sold_count - a.sold_count,
    }[sort];
    return [...list].sort(by);
  }, [items, query, sort]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const rows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const topSold = useMemo(() => [...items].sort((a, b) => b.sold_count - a.sold_count).slice(0, 5), [items]);
  const topBought = useMemo(() => [...items].sort((a, b) => b.bought_count - a.bought_count).slice(0, 5), [items]);
  const outCount = items.filter((i) => (i.buy_price ?? 0) < 0).length;
  const txRange = meta?.tx_from && meta?.tx_to
    ? `${new Date(meta.tx_from).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – ${new Date(meta.tx_to).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`
    : "No data yet";

  const bars = (list: ShopItem[], field: "sold_count" | "bought_count", color: string) => {
    const max = Math.max(1, ...list.map((i) => i[field]));
    return list.map((i) => (
      <div key={i.id} style={{ display: "grid", gridTemplateColumns: "150px 1fr 60px", gap: 10, alignItems: "center", margin: "10px 0", fontSize: 14 }}>
        <span>{nameOf(i.item_key)}</span>
        <div style={{ height: 10, background: "var(--elevated)", borderRadius: 99, overflow: "hidden" }}>
          <div style={{ height: "100%", width: `${Math.max(3, (i[field] / max) * 100)}%`, background: color }} />
        </div>
        <strong>{i[field].toLocaleString()}</strong>
      </div>
    ));
  };

  return (
    <RequireAuth>
      <PageHead title="Shop Prices" sub="Live buy and sell prices from the in-game shop. Prices update with every server sync." />
      {loading ? (
        <div className="grid grid-4">{[0, 1, 2, 3].map((i) => <div key={i} className="card"><Skeleton height={26} /></div>)}</div>
      ) : items.length === 0 ? (
        <EmptyState icon={<Store size={28} />} title="No shop data synced yet"
          text="The VPS sync has not sent the shop catalog yet. It appears here automatically once the sync runs." />
      ) : (
        <>
          <div className="grid grid-4" style={{ marginBottom: 16 }}>
            <StatCard icon={<Store size={20} />} tone="violet" value={items.length.toLocaleString()} label="Shop Items" sub="Across all sections" status="neutral" />
            <StatCard icon={<ShoppingCart size={20} />} tone="cyan" value={(meta?.tx_count ?? 0).toLocaleString()} label="Recorded Transactions" sub={txRange} status="neutral" />
            <StatCard icon={<PackageX size={20} />} tone="amber" value={outCount} label="Out of Stock" sub="Buy disabled by admin" status={outCount ? "offline" : "online"} />
            <StatCard icon={<TrendingUp size={20} />} tone="green" value="Every 2h" label="Price Fluctuation" sub="±10%, clamped 50–200% of base" status="neutral" />
          </div>
          <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
            <section className="card"><h2><TrendingDown size={16} /> Most Sold to Shop</h2>{bars(topSold, "sold_count", "var(--green)")}</section>
            <section className="card"><h2><TrendingUp size={16} /> Most Bought from Shop</h2>{bars(topBought, "bought_count", "var(--cyan)")}</section>
          </div>
          <p className="small" style={{ color: "var(--amber)" }}>
            Transaction stats are real recorded shop data ({txRange}). They grow as players buy and sell.
          </p>
          <section className="card">
            <div className="card-head"><div><h2>All Items</h2>
              <p className="muted small" style={{ margin: 0 }}>{filtered.length.toLocaleString()} items · toggles apply directly to the in-game shop</p></div></div>
            <div className="toolbar" style={{ marginBottom: 14 }}>
              <div className="search-box"><Search size={16} /><input placeholder="Search item…" value={query}
                onChange={(e) => setQuery(e.target.value)} aria-label="Search shop items" /></div>
              <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort items">
                <option value="name">Name A–Z</option><option value="buy">Buy Price: High → Low</option>
                <option value="sell">Sell Price: High → Low</option><option value="bought">Most Bought</option>
                <option value="sold">Most Sold</option>
              </select>
            </div>
            <div className="table-wrap"><table>
              <thead><tr><th>Item</th><th>Buy Price</th><th>Sell Price</th><th>Bought</th><th>Sold</th><th>Status</th>{isAdmin && <th>Sell</th>}{isAdmin && <th>Action</th>}</tr></thead>
              <tbody>
                {rows.map((i) => {
                  const out = (i.buy_price ?? 0) < 0;
                  const sellOff = (i.sell_price ?? 0) < 0;
                  return (
                    <tr key={i.id}>
                      <td><strong>{nameOf(i.item_key)}</strong><div className="muted small">{i.file.replace(".yml", "")}</div></td>
                      <td>{money(i.buy_price)} <span className="muted small">for x{qtyOf(i)}</span></td><td>{money(i.sell_price)} <span className="muted small">for x{qtyOf(i)}</span></td>
                      <td>{i.bought_count.toLocaleString()}</td><td>{i.sold_count.toLocaleString()}</td>
                      <td><span className={`badge ${out ? "badge-red" : "badge-green"}`}>{out ? "Out of Stock" : "In Stock"}</span></td>
                      {isAdmin && <td>
                        <button type="button" className="icon-link-btn" disabled={!!busy}
                          onClick={() => act(i, sellOff ? "sell_on" : "sell_off", sellOff ? "selling enabled" : "selling disabled")}>
                          {sellOff ? "Sell: Off" : "Sell: On"}
                        </button></td>}
                      {isAdmin && <td>
                        <button type="button" className="icon-link-btn" disabled={!!busy}
                          onClick={() => act(i, out ? "in_stock" : "out_of_stock", out ? "back in stock" : "out of stock")}>
                          {out ? "Back in Stock" : "Out of Stock"}
                        </button></td>}
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
            <div className="pagination">
              <span>Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length.toLocaleString()}</span>
              <div className="pagination-actions">
                <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
                <span>Page {page} / {pageCount}</span>
                <button type="button" disabled={page >= pageCount} onClick={() => setPage(page + 1)}>Next</button>
              </div>
            </div>
          </section>
        </>
      )}
    </RequireAuth>
  );
}
