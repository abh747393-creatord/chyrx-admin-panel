// Player detail: full profile, inventory + ender chest grids, and admin
// edit controls (admin only). Every edit is queued via admin_actions in
// live mode, or applied locally + labelled QUEUED in demo mode.
"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ConfirmModal, PlayerAvatar, RankBadge, RequireAuth, OnlineDot } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useData } from "@/lib/store";
import { showToast } from "@/lib/toast";
import { RANK_GROUPS, formatBalance, isAdminRole, isOwnerRole, rankLabel, type AdminActionType, type InventoryItem } from "@/lib/types";

// Item icons: LOCAL textures first (public/items/, served by Vercel from
// the same origin — fast), then the mcasset.cloud CDN, then the text name.
// The CDN is slow from Rocky's location and some items never load there,
// so common items must load locally; the CDN fallback covers items not
// (yet) bundled. Most items live in textures/item/, blocks in
// textures/block/; the <img> tries each source in order and falls back to
// the text name when none exists (custom/unknown items).
const LOCAL_BASE = "/items";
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
  // oak_wood (bark on all sides) has no texture of its own on the CDN —
  // the log side texture is the right visual.
  oak_wood: "block/oak_log.png",
};

function itemTextureUrls(id: string): string[] {
  const name = id.replace(/^minecraft:/, "");
  const urls: string[] = [];
  const override = ITEM_TEXTURE_OVERRIDES[name];
  // Local first: override target, cushion wool proxy, item/, block/.
  if (override) urls.push(`${LOCAL_BASE}/${override}`);
  // Custom cushion items (e.g. minecraft:black_cushion) have no vanilla
  // texture — a wool block of the same colour is the closest visual proxy
  // (verified 2026-12-11: block/black_wool.png is a real 16x16 PNG).
  // Generic rule so any colour works: <colour>_cushion →
  // block/<colour>_wool.png. If the wool texture ever 404s, the <img>
  // onError chain still falls through to the text name.
  const cushion = /^([a-z_]+)_cushion$/.exec(name);
  if (cushion) urls.push(`${LOCAL_BASE}/block/${cushion[1]}_wool.png`);
  urls.push(`${LOCAL_BASE}/item/${name}.png`);
  urls.push(`${LOCAL_BASE}/block/${name}.png`);
  // CDN fallback (same order) for items not bundled locally.
  if (override) urls.push(`${MCASSET_BASE}/${override}`);
  if (cushion) urls.push(`${MCASSET_BASE}/block/${cushion[1]}_wool.png`);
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
  const { data, loading, refresh, setPanelRole, submitAdminAction } = useData();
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
  // Optional messages shown to the player at the same time as the action:
  // kick/ban reason (shown on the disconnect / rejoin screen) and a
  // message sent with a given item (/tell right after the /give).
  const [kickMessage, setKickMessage] = useState("");
  const [banMessage, setBanMessage] = useState("");
  const [giveMessage, setGiveMessage] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [refreshedAt, setRefreshedAt] = useState<string | null>(null);

  async function onRefresh() {
    setRefreshing(true);
    try {
      await refresh();
      setRefreshedAt(new Date().toLocaleTimeString());
    } finally {
      setRefreshing(false);
    }
  }

  const player = data?.players.find((p) => p.uuid === uuid) ?? null;
  const isAdmin = isAdminRole(user?.role);
  const isOwner = isOwnerRole(user?.role);
  const isOwn = user?.minecraftUuid === uuid;
  /** This player's panel role (owner/admin/player), or undefined when
   * they have no panel account yet. */
  const panelRole = player ? data?.panelRoles[player.uuid] : undefined;

  // Non-admin users may only view their own profile. Users whose
  // profiles.minecraft_uuid is not linked yet have no own profile to go to,
  // so send them to the dashboard instead of stranding them on
  // "Redirecting…" forever.
  useEffect(() => {
    if (!loading && user && !isAdmin && (!user.minecraftUuid || uuid !== user.minecraftUuid)) {
      router.replace(user.minecraftUuid ? `/players/${user.minecraftUuid}` : "/dashboard");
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

  // Pending confirmation for a destructive / money-changing admin action.
  // Shown in the styled ConfirmModal (never the browser's window.confirm).
  // Confirm runs the stored action; Cancel clears it and does nothing.
  interface PendingConfirm {
    title: string;
    message: string;
    confirmLabel: string;
    danger?: boolean;
    // Either an in-game admin_action (action + details) or a direct
    // callback (run) — e.g. a panel-role change, which writes to the
    // profiles table instead of going through the relay.
    action?: AdminActionType;
    details?: Record<string, unknown>;
    run?: () => void | Promise<void>;
  }
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const askConfirm = (p: PendingConfirm) => setPending(p);
  const confirmPending = () => {
    if (!pending) return;
    const p = pending;
    setPending(null);
    // The message was captured in the action details — clear the input so
    // the next kick/ban/give starts clean and can't reuse stale text.
    if (p.action === "kick") setKickMessage("");
    if (p.action === "ban") setBanMessage("");
    if (p.action === "give_item") setGiveMessage("");
    if (p.run) void p.run();
    else if (p.action) void run(p.action, p.details ?? {});
  };

  return (
    <RequireAuth>
      <div className="page-head">
        <h1>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 12 }}>
            <PlayerAvatar uuid={player.uuid} name={player.name} size={48} />
            {player.name}
          </span>
        </h1>
        <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <RankBadge group={player.group} /> <OnlineDot online={player.online} />
          <button className="btn-primary" onClick={onRefresh} disabled={refreshing || loading}>
            {refreshing ? "Refreshing…" : "⟳ Refresh"}
          </button>
          {refreshedAt ? <span className="muted small">Updated {refreshedAt}</span> : null}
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
                ? (item) =>
                    askConfirm({
                      title: "Remove item",
                      message: `Remove ${item.name} ×${item.count} from ${player.name}'s inventory? The player must be online.`,
                      confirmLabel: "Remove",
                      danger: true,
                      action: "remove_item",
                      details: { itemId: item.id, count: item.count, slot: item.slot },
                    })
                : undefined
            }
          />
          {isAdmin && (
            <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <button
                className="btn-danger"
                disabled={busy || player.inventory.length === 0}
                onClick={() =>
                  askConfirm({
                    title: "Clear inventory",
                    message: `Clear ALL items from ${player.name}'s main inventory? This cannot be undone. Armor and ender chest are not touched. The player must be online.`,
                    confirmLabel: "Clear inventory",
                    danger: true,
                    action: "clear_inventory",
                    details: {},
                  })
                }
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
                  const action: AdminActionType =
                    balanceMode === "set" ? "set_balance" : balanceMode === "give" ? "give_balance" : "take_balance";
                  const verb =
                    balanceMode === "set"
                      ? `Set ${player.name}'s balance to $${v}`
                      : balanceMode === "give"
                        ? `Give $${v} to ${player.name}`
                        : `Take $${v} from ${player.name}`;
                  askConfirm({
                    title: "Balance",
                    message: `${verb}?`,
                    confirmLabel: balanceMode === "set" ? "Set balance" : balanceMode === "give" ? "Give" : "Take",
                    action,
                    details: { value: v },
                  });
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
                onClick={() =>
                  askConfirm({
                    title: "Change rank",
                    message: `Change ${player.name}'s rank to ${rankLabel(rankInput)} (${rankInput})?`,
                    confirmLabel: "Set rank",
                    action: "set_rank",
                    details: { value: rankInput, label: rankLabel(rankInput) },
                  })
                }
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
                  askConfirm({
                    title: "Quest points",
                    message: `Set ${player.name}'s quest points to ${v}?`,
                    confirmLabel: "Set quest points",
                    action: "set_quest_points",
                    details: { value: v },
                  });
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
              <div className="field">
                <label>Message to player (optional)</label>
                <input
                  value={giveMessage}
                  onChange={(e) => setGiveMessage(e.target.value)}
                  placeholder="Message shown to the player"
                  maxLength={200}
                />
              </div>
              <button
                disabled={busy}
                onClick={() => {
                  const c = Number(itemCount);
                  if (!itemId.trim() || Number.isNaN(c) || c < 1) return showToast("Enter a valid item id and count.", "warn");
                  const msg = giveMessage.trim();
                  askConfirm({
                    title: "Give item",
                    message: `Give ${itemId.trim()} ×${c} to ${player.name}?${msg ? ` Message shown to the player: "${msg}"` : ""}`,
                    confirmLabel: "Give item",
                    action: "give_item",
                    details: { itemId: itemId.trim(), count: c, message: msg },
                  });
                }}
              >
                Give item
              </button>

              <h3 className="mt">Moderation</h3>
              <div className="field">
                <label>Kick reason (optional)</label>
                <input
                  value={kickMessage}
                  onChange={(e) => setKickMessage(e.target.value)}
                  placeholder="Reason shown to the player"
                  maxLength={200}
                />
              </div>
              <div className="field">
                <label>Ban reason (optional)</label>
                <input
                  value={banMessage}
                  onChange={(e) => setBanMessage(e.target.value)}
                  placeholder="Reason shown to the player"
                  maxLength={200}
                />
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button disabled={busy} onClick={() => void run("heal", {})}>
                  Heal
                </button>
                <button disabled={busy} onClick={() => void run("feed", {})}>
                  Feed
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    askConfirm({
                      title: player.op ? "Remove OP" : "Give OP",
                      message: player.op ? `Remove OP from ${player.name}?` : `Give OP to ${player.name}?`,
                      confirmLabel: player.op ? "Remove OP" : "Give OP",
                      danger: player.op,
                      action: "toggle_op",
                      details: { value: !player.op },
                    })
                  }
                >
                  {player.op ? "Remove OP" : "Give OP"}
                </button>
                <button
                  disabled={busy}
                  onClick={() => {
                    const reason = kickMessage.trim();
                    askConfirm({
                      title: "Kick player",
                      message: `Kick ${player.name} from the server?${reason ? ` Reason shown to the player: "${reason}"` : ""}`,
                      confirmLabel: "Kick",
                      danger: true,
                      action: "kick",
                      details: { reason },
                    });
                  }}
                >
                  Kick
                </button>
                <button
                  className="btn-danger"
                  disabled={busy}
                  onClick={() => {
                    const reason = banMessage.trim();
                    askConfirm({
                      title: player.banned ? "Unban player" : "Ban player",
                      message: `${player.banned ? "Unban" : "Ban"} ${player.name}?${!player.banned && reason ? ` Reason shown to the player: "${reason}"` : ""}`,
                      confirmLabel: player.banned ? "Unban" : "Ban",
                      danger: !player.banned,
                      action: player.banned ? "unban" : "ban",
                      details: { reason },
                    });
                  }}
                >
                  {player.banned ? "Unban" : "Ban"}
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    askConfirm({
                      title: player.muted ? "Unmute player" : "Mute player",
                      message: `${player.muted ? "Unmute" : "Mute"} ${player.name}?`,
                      confirmLabel: player.muted ? "Unmute" : "Mute",
                      action: player.muted ? "unmute" : "mute",
                      details: {},
                    })
                  }
                >
                  {player.muted ? "Unmute" : "Mute"}
                </button>
              </div>
            </div>
          </div>
          {isOwner && panelRole !== "owner" && (
            <div style={{ borderTop: "1px solid var(--border)", marginTop: 16, paddingTop: 16 }}>
              <h3>Panel Access</h3>
              <p className="small muted">
                Only the Owner can grant panel access. The player must have a panel account first — ask them to
                sign up with their Minecraft username, then promote them here. Current panel role:{" "}
                <strong>{panelRole ?? "no account"}</strong>.
              </p>
              {panelRole === "admin" ? (
                <button
                  className="btn-danger"
                  disabled={busy}
                  onClick={() =>
                    askConfirm({
                      title: "Remove Admin",
                      message: `Remove admin panel access from ${player.name}? They will go back to a normal player (own profile only).`,
                      confirmLabel: "Remove Admin",
                      danger: true,
                      run: () => {
                        if (user) void setPanelRole(user, player, "player");
                      },
                    })
                  }
                >
                  Remove Admin
                </button>
              ) : (
                <button
                  className="btn-primary"
                  disabled={busy || !panelRole}
                  onClick={() =>
                    askConfirm({
                      title: "Make Admin",
                      message: `Give ${player.name} admin panel access? They will be able to manage players, use the console and run admin actions.`,
                      confirmLabel: "Make Admin",
                      run: () => {
                        if (user) void setPanelRole(user, player, "admin");
                      },
                    })
                  }
                >
                  Make Admin
                </button>
              )}
              {!panelRole && <p className="small muted">No panel account yet — this player has not signed up.</p>}
            </div>
          )}
        </div>
      )}
      <ConfirmModal
        open={pending !== null}
        title={pending?.title ?? ""}
        message={pending?.message ?? ""}
        confirmLabel={pending?.confirmLabel ?? "Confirm"}
        danger={pending?.danger ?? false}
        busy={busy}
        onConfirm={confirmPending}
        onCancel={() => setPending(null)}
      />
    </RequireAuth>
  );
}
