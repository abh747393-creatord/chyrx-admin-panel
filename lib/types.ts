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
  seed: string;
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

export interface PanelData {
  server: ServerInfo;
  players: Player[];
  social: SocialInfo;
}

export type Role = "admin" | "player";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  /** Linked Minecraft UUID (for non-admin users this is their own player). */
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
  | "feed";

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
