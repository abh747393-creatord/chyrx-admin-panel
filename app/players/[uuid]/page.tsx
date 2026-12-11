// Player detail: full profile, inventory + ender chest grids, and admin
// edit controls (admin only). Every edit is queued via admin_actions in
// live mode, or applied locally + labelled QUEUED in demo mode.
"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { PlayerAvatar, RankBadge, RequireAuth, OnlineDot } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useData } from "@/lib/store";
import { showToast } from "@/lib/toast";
import { RANK_GROUPS, formatBalance, rankLabel, type AdminActionType, type InventoryItem } from "@/lib/types";

// Item icons from the mcasset.cloud CDN (Minecraft 1.21.11, same as the
// server). Verified 2026-12-11: assets.mcasset.cloud returns real 16x16
// PNGs (image/png). Most items live in textures/item/, blocks in
// textures/block/; the <img> tries item/ then block/, and falls back to the
// text name when neither exists (custom/unknown items).
const MCASSET_BASE = "https://assets.mcasset.cloud/1.21.11/assets/minecraft/textures";

// A few items have no texture named after the item id: stairs/fences reuse
// their material texture, grass block only has side/top textures.
const ITEM_TEXTURE_OVERRIDES: Record<string, string> = {
  grass_block: "block/grass_block_side.png",
  quartz_stairs: "block/quartz_block_side.png",
  oak_stairs: "block/oak_planks.png",
  spruce_stairs: "block/spruce_planks.png",
  polished_andesite_stairs: "block/polished_andesite.png",
  jungle_fence: "block/jungle_planks.png",
  rose_bush: "block/rose_bush_top.png",
  pointed_dripstone: "block/pointed_dripstone_down_tip.png",
};

function itemTextureUrls(id: string): string[] {
  const name = id.replace(/^minecraft:/, "");
  const urls: string[] = [];
  const override = ITEM_TEXTURE_OVERRIDES[name];
  if (override) urls.push(`${MCASSET_BASE}/${override}`);
  urls.push(`${MCASSET_BASE}/item/${name}.png`);
  urls.push(`${MCASSET_BASE}/block/${name}.png`);
  return urls;
}

function ItemIcon({ item }: { item: InventoryItem }) {
  const urls = itemTextureUrls(item.id);
  const [idx, setIdx] = useState(0);
  if (idx >= urls.length) return null;
  return (
    <img
      className="inv-icon"
      src={urls[idx]}
      alt={item.name}
      draggable={false}
      loading="lazy"
      onError={() => setIdx((i) => i + 1)}
    />
  );
}

function ItemCell({ item, onRemove }: { item: InventoryItem | null; onRemove?: (item: InventoryItem) => void }) {
  if (!item) return <div className="inv-slot empty" />;
  const title = `${item.name} ×${item.count}${item.enchantments.length ? `\n${item.enchantments.join(", ")}` : ""}\n${item.id}`;
  return (
    <div className="inv-slot" title={title}>
      <span className="inv-count">×{item.count}</span>
      {onRemove && (
        <button
          type="button"
          className="inv-remove"
          title={`Remove ${item.name} ×${item.count} from inventory`}
          aria-label={`Remove ${item.name}`}
          onClick={(e) => {
            e.stopPropagation();
            onRemove(item);
          }}
        >
          ×
        </button>
      )}
      <ItemIcon key={item.id} item={item} />
      <span className="inv-name">{item.name}</span>
      {item.enchantments.length > 0 && <span className="inv-ench">{item.enchantments.join(", ")}</span>}
    </div>
  );
}

function InventoryGrid({ title, items, slots, onRemoveItem }: { title: string; items: InventoryItem[]; slots: number; onRemoveItem?: (item: InventoryItem) => void }) {
  const bySlot = new Map(items.map((i) => [i.slot, i]));
  // Inventory slots are 0..35, armor 100..103, ender chest 0..26.
  const base = slots === 36 ? 0 : slots === 4 ? 100 : 0;
  return (
    <div>
      <div className="inv-row-label">{title}</div>
      <div className="inv-grid">
        {Array.from({ length: slots }, (_, i) => (
          <ItemCell key={i} item={bySlot.get(base + i) ?? null} onRemove={onRemoveItem} />
        ))}
      </div>
    </div>
  );
}

export default function PlayerDetailPage() {
  const params = useParams();
  const uuid = String(params.uuid);
  const { user } = useAuth();
  const { data, loading, submitAdminAction } = useData();
  const router = useRouter();

  const [balanceInput, setBalanceInput] = useState("");
  const [balanceMode, setBalanceMode] = useState<"set" | "give" | "take">("set");
  const [rankInput, setRankInput] = useState("");
  const [playtimeInput, setPlaytimeInput] = useState("");
  const [killsInput, setKillsInput] = useState("");
  const [questInput, setQuestInput] = useState("");
  const [itemId, setItemId] = useState("minecraft:diamond");
  const [itemCount, setItemCount] = useState("1");
  const [busy, setBusy] = useState(false);

  const player = data?.players.find((p) => p.uuid === uuid) ?? null;
  const isAdmin = user?.role === "admin";
  const isOwn = user?.minecraftUuid === uuid;

  // Non-admin users may only view their own profile. Users whose
  // profiles.minecraft_uuid is not linked yet have no own profile to go to,
  // so send them to the dashboard instead of stranding them on
  // "Redirecting…" forever.
  useEffect(() => {
    if (!loading && user && !isAdmin && (!user.minecraftUuid || uuid !== user.minecraftUuid)) {
      router.replace(user.minecraftUuid ? `/players/${user.minecraftUuid}` : "/");
    }
  }, [loading, user, isAdmin, uuid, router]);

  useEffect(() => {
    if (player) {
      setBalanceInput(String(player.balance));
      setRankInput(player.group);
      setPlaytimeInput(String(player.playtimeTicks));
      setKillsInput(String(player.kills));
      setQuestInput(String(player.questPoints));
    }
  }, [player]);

  if (loading || !data) {
    return (
      <RequireAuth>
        <p className="muted">Loading player…</p>
      </RequireAuth>
    );
  }
  if (!player) {
    return (
      <RequireAuth>
        <h1>Player not found</h1>
        <p className="muted">No player with UUID {uuid} in the current data.</p>
      </RequireAuth>
    );
  }
  if (!isAdmin && !isOwn) return <RequireAuth><p className="muted">Redirecting…</p></RequireAuth>;

  async function run(action: AdminActionType, details: Record<string, unknown>) {
    if (!user) return;
    setBusy(true);
    try {
      await submitAdminAction(user, player!, action, details);
    } catch (e) {
      showToast(`Failed to queue action: ${e instanceof Error ? e.message : "unknown error"}`, "warn");
    } finally {
      setBusy(false);
    }
  }

  const confirm = (msg: string) => window.confirm(msg);

  return (
    <RequireAuth>
      <div className="page-head">
        <h1>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 12 }}>
            <PlayerAvatar uuid={player.uuid} name={player.name} size={48} />
            {player.name}
          </span>
        </h1>
        <span>
          <RankBadge group={player.group} /> <OnlineDot online={player.online} />
        </span>
      </div>

      {!isAdmin && (
        <div className="banner demo">
          You are viewing your own profile. Admin edit controls are hidden — only admins can change player data.
        </div>
      )}

      <div className="grid grid-2">
        <div className="card">
          <h2>Overview</h2>
          <dl className="kv">
            <dt>UUID</dt>
            <dd>
              <code className="small">{player.uuid}</code>
            </dd>
            <dt>Rank</dt>
            <dd>
              {player.rank} ({player.group})
            </dd>
            <dt>Balance</dt>
            <dd>{formatBalance(player.balance)}</dd>
            <dt>Playtime</dt>
            <dd>
              {player.playtimeFormatted} ({player.playtimeTicks.toLocaleString()} ticks)
            </dd>
            <dt>Kills / Deaths</dt>
            <dd>
              {player.kills} / {player.deaths} (KDR{" "}
              {player.deaths === 0 ? player.kills.toFixed(1) : (player.kills / player.deaths).toFixed(2)})
            </dd>
            <dt>Quest points</dt>
            <dd>{player.questPoints}</dd>
            <dt>Completed quests</dt>
            <dd>{player.questsCompleted.length ? player.questsCompleted.join(", ") : "None yet"}</dd>
            <dt>Clan</dt>
            <dd>{player.clan ?? "—"}</dd>
            <dt>Flags</dt>
            <dd>
              {player.op ? <span className="badge badge-aqua">OP</span> : <span className="badge badge-grey">not OP</span>}{" "}
              {player.banned && <span className="badge badge-red">BANNED</span>}{" "}
              {player.muted && <span className="badge badge-blue">MUTED</span>}
            </dd>
            <dt>Last seen</dt>
            <dd>{player.lastSeen ? new Date(player.lastSeen).toLocaleString() : "—"}</dd>
            <dt>Location</dt>
            <dd>
              {player.location.world} — X {player.location.x}, Y {player.location.y}, Z {player.location.z}
            </dd>
          </dl>
        </div>

        <div className="card">
          <h2>Inventory</h2>
          <InventoryGrid title="Armor" items={player.armor} slots={4} />
          <InventoryGrid
            title="Inventory (36 slots)"
            items={player.inventory}
            slots={36}
            // Remove buttons only on the main inventory: /clear cannot
            // touch armor or the ender chest, so those grids have none.
            onRemoveItem={
              isAdmin
                ? (item) => {
                    if (
                      confirm(
                        `Remove ${item.name} ×${item.count} from ${player.name}'s inventory? The player must be online.`,
                      )
                    )
                      void run("remove_item", { itemId: item.id, count: item.count, slot: item.slot });
                  }
                : undefined
            }
          />
          {isAdmin && (
            <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <button
                className="btn-danger"
                disabled={busy || player.inventory.length === 0}
                onClick={() => {
                  if (
                    confirm(
                      `Clear ALL items from ${player.name}'s main inventory? This cannot be undone. Armor and ender chest are not touched. The player must be online.`,
                    )
                  )
                    void run("clear_inventory", {});
                }}
              >
                Clear inventory
              </button>
              <span className="small muted">
                Removal works on the main inventory only — /clear cannot touch armor or the ender chest, and the
                player must be online.
              </span>
            </div>
          )}
          <InventoryGrid title="Ender Chest (27 slots)" items={player.enderChest} slots={27} />
        </div>
      </div>

      {isAdmin && (
        <div className="card">
          <h2>Admin Controls</h2>
          <p className="small muted">
            Every action is written to Supabase (<code>admin_actions</code>, status <code>queued</code>) for the VPS
            relay to apply. In demo mode it is applied to the local demo state and labelled{" "}
            <strong>Queued — will apply when the VPS relay is connected</strong>. Nothing here silently pretends to
            be live.
          </p>

          <div className="grid grid-2">
            <div>
              <h3>Balance</h3>
              <div className="field">
                <label>Mode</label>
                <select value={balanceMode} onChange={(e) => setBalanceMode(e.target.value as "set" | "give" | "take")}>
                  <option value="set">Set balance</option>
                  <option value="give">Give (+)</option>
                  <option value="take">Take (−)</option>
                </select>
              </div>
              <div className="field">
                <label>Amount ($)</label>
                <input type="number" step="0.01" value={balanceInput} onChange={(e) => setBalanceInput(e.target.value)} />
              </div>
              <button
                className="btn-primary"
                disabled={busy}
                onClick={() => {
                  const v = Number(balanceInput);
                  if (Number.isNaN(v)) return showToast("Enter a valid amount.", "warn");
                  const action: AdminActionType = balanceMode === "set" ? "set_balance" : balanceMode === "give" ? "give_balance" : "take_balance";
                  void run(action, { value: v });
                }}
              >
                Apply balance
              </button>
            </div>

            <div>
              <h3>Rank</h3>
              <div className="field">
                <label>Group</label>
                <select value={rankInput} onChange={(e) => setRankInput(e.target.value)}>
                  {RANK_GROUPS.map((g) => (
                    <option key={g} value={g}>
                      {rankLabel(g)}
                    </option>
                  ))}
                </select>
              </div>
              <button
                className="btn-primary"
                disabled={busy}
                onClick={() => {
                  if (confirm(`Change ${player.name}'s rank to ${rankLabel(rankInput)} (${rankInput})?`))
                    void run("set_rank", { value: rankInput, label: rankLabel(rankInput) });
                }}
              >
                Set rank
              </button>

              <h3 className="mt">Clan</h3>
              <p className="small muted">
                Current clan: {player.clan ?? "—"}. Changing clan from the panel isn&apos;t supported yet — clan
                membership lives in SimpleClans and has no safe admin command, so use /clan commands in-game.
              </p>
            </div>

            <div>
              <h3>Stats</h3>
              <div className="field">
                <label>Playtime (ticks, 20 ticks = 1s)</label>
                <input type="number" value={playtimeInput} disabled readOnly />
              </div>
              <div className="field mt">
                <label>Kills</label>
                <input type="number" value={killsInput} disabled readOnly />
              </div>
              <p className="small muted">
                Playtime and kills are tracked in player statistics — there is no safe in-game command to set them,
                so they are read-only here.
              </p>
              <div className="field mt">
                <label>Quest points</label>
                <input type="number" value={questInput} onChange={(e) => setQuestInput(e.target.value)} />
              </div>
              <button
                disabled={busy}
                onClick={() => {
                  const v = Number(questInput);
                  if (Number.isNaN(v)) return showToast("Enter a valid number.", "warn");
                  void run("set_quest_points", { value: v });
                }}
              >
                Set quest points
              </button>
            </div>

            <div>
              <h3>Give Item</h3>
              <div className="field">
                <label>Item ID</label>
                <input value={itemId} onChange={(e) => setItemId(e.target.value)} placeholder="minecraft:diamond" />
              </div>
              <div className="field">
                <label>Count</label>
                <input type="number" min="1" max="64" value={itemCount} onChange={(e) => setItemCount(e.target.value)} />
              </div>
              <button
                disabled={busy}
                onClick={() => {
                  const c = Number(itemCount);
                  if (!itemId.trim() || Number.isNaN(c) || c < 1) return showToast("Enter a valid item id and count.", "warn");
                  void run("give_item", { itemId: itemId.trim(), count: c });
                }}
              >
                Give item
              </button>

              <h3 className="mt">Moderation</h3>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button disabled={busy} onClick={() => void run("heal", {})}>
                  Heal
                </button>
                <button disabled={busy} onClick={() => void run("feed", {})}>
                  Feed
                </button>
                <button disabled={busy} onClick={() => void run("toggle_op", { value: !player.op })}>
                  {player.op ? "Remove OP" : "Give OP"}
                </button>
                <button
                  disabled={busy}
                  onClick={() => {
                    if (confirm(`Kick ${player.name} from the server?`)) void run("kick", {});
                  }}
                >
                  Kick
                </button>
                <button
                  className="btn-danger"
                  disabled={busy}
                  onClick={() => {
                    if (confirm(`${player.banned ? "Unban" : "Ban"} ${player.name}?`))
                      void run(player.banned ? "unban" : "ban", {});
                  }}
                >
                  {player.banned ? "Unban" : "Ban"}
                </button>
                <button
                  disabled={busy}
                  onClick={() => void run(player.muted ? "unmute" : "mute", {})}
                >
                  {player.muted ? "Unmute" : "Mute"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </RequireAuth>
  );
}
