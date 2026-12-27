// Shared types for the Chyrx Admin Panel.
// Shape matches public/demo-data.json and the Supabase tables in supabase/schema.sql.

export interface PluginInfo {
  name: string;
  version: string;
}

export interface ServerInfo {
  name: string;
  motd: string;
  version: string;
  java: string;
  bedrock: string;
  online: boolean;
  tps: number[];
  playersOnline: number;
  maxPlayers: number;
  uptime: string;
  plugins: PluginInfo[];
  lastSync: string;
}

export interface InventoryItem {
  slot: number;
  id: string;
  count: number;
  name: string;
  enchantments: string[];
}

export interface PlayerLocation {
  world: string;
  x: number;
  y: number;
  z: number;
}

export interface Player {
  uuid: string;
  name: string;
  online: boolean;
  rank: string;
  group: string;
  balance: number;
  playtimeTicks: number;
  playtimeFormatted: string;
  kills: number;
  deaths: number;
  questPoints: number;
  questsCompleted: string[];
  clan: string | null;
  op: boolean;
  banned: boolean;
  muted: boolean;
  lastSeen: string;
  location: PlayerLocation;
  inventory: InventoryItem[];
  armor: InventoryItem[];
  enderChest: InventoryItem[];
}

export interface SocialInfo {
  discord: { name: string; id: string; invite: string; members?: number };
  youtube: { handle: string; url: string; subscribers: number; videos: number };
  instagram: { handle: string; url: string };
  kick: { handle: string; url: string };
}

/** One panel account (Supabase Auth user + `profiles` row). The Admins
 * page lists these so the Owner can manage who can log in. Role
 * 'player' means a REVOKED admin — they cannot log in (see lib/auth.tsx).
 * The Admins page itself is owner-only; role changes are enforced by
 * the profiles_role_guard trigger + RLS. */
export interface PanelAccount {
  id: string;
  minecraftName: string;
  minecraftUuid: string | null;
  role: Role;
}

/** The last 300 lines of the server log, upserted by the VPS sync into
 * the `server_logs` table (single row id = 1). Null until the sync has
 * written at least once — the /logs page shows an honest empty state
 * then, never fabricated lines. */
export interface ServerLogs {
  lines: string[];
  lineCount: number;
  updatedAt: string;
}

export interface PanelData {
  server: ServerInfo;
  players: Player[];
  social: SocialInfo;
  /** Last 300 lines of latest.log (Admin/Owner only). Null in demo mode
   * and until the VPS sync has written its first server_logs row. */
  serverLogs: ServerLogs | null;
  /** Panel role per Minecraft UUID (from `profiles`, keyed by
   * minecraft_uuid). Admins/owner see all rows. Empty in demo mode
   * except the demo owner's own entry. */
  panelRoles: Record<string, Role>;
  /** All panel accounts (from `profiles`). Owner-only; empty for
   * non-owners and in demo mode except the demo owner. */
  panelAccounts: PanelAccount[];
}

export type Role = "owner" | "admin" | "player";

/** Owners can do everything admins can, plus grant/revoke admin access. */
export function isAdminRole(role: Role | null | undefined): boolean {
  return role === "admin" || role === "owner";
}

/** Only the Owner (RockyXreal) can grant/revoke admin panel access. */
export function isOwnerRole(role: Role | null | undefined): boolean {
  return role === "owner";
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  /** Linked Minecraft UUID (the admin's in-game player, when known). */
  minecraftUuid: string | null;
}

export type AdminActionType =
  | "set_balance"
  | "give_balance"
  | "take_balance"
  | "set_rank"
  | "set_playtime"
  | "set_kills"
  | "set_quest_points"
  | "set_clan"
  | "toggle_op"
  | "kick"
  | "ban"
  | "unban"
  | "mute"
  | "unmute"
  | "give_item"
  | "remove_item"
  | "clear_inventory"
  | "heal"
  | "feed"
  | "temp_ban"
  | "temp_mute"
  | "warn"
  | "freeze"
  | "unfreeze"
  | "jail"
  | "unjail"
  | "teleport"
  | "gamemode"
  | "kit_reset"
  | "quest_reset"
  | "remove_ender_item"
  | "rank_temp"
  | "potion_effect"
  | "clear_effects"
  | "alt_check";

/** Server power actions — NOT player actions and NOT console commands.
 * They go through their own admin_action types that only the relay
 * handles (systemctl), so the console's `stop`/`restart` blocklist is
 * never bypassed by a typed command. */
export type ServerActionType = "server_stop" | "server_restart" | "server_start";

export const RANK_GROUPS = [
  "owner",
  "admin",
  "contentcreator",
  "mod",
  "vip",
  "legend",
  "master",
  "elite",
  "pro",
  "noob",
  "rookie",
  "default",
] as const;

/** Human display label for a LuckPerms group name. */
export function rankLabel(group: string): string {
  const map: Record<string, string> = {
    owner: "Owner",
    admin: "Admin",
    contentcreator: "Content Creator",
    mod: "Moderator",
    vip: "VIP",
    legend: "Legend",
    master: "Master",
    elite: "Elite",
    pro: "Pro",
    noob: "Noob",
    rookie: "Rookie",
    default: "Default",
  };
  return map[group.toLowerCase()] ?? group;
}

/** Short form of a UUID for table display. */
export function shortUuid(uuid: string): string {
  return uuid.length > 13 ? `${uuid.slice(0, 8)}…${uuid.slice(-4)}` : uuid;
}

export function formatBalance(n: number): string {
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
