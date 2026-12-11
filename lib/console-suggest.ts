// Console autocomplete engine (Minecraft-style tab-completion).
// Pure functions — no React — so they can be unit-tested directly.
// Blocked dangerous commands (DANGEROUS in lib/store.tsx: stop, restart,
// reload, kill, op, deop, ban, pardon, whitelist, save-off, execute) are
// deliberately never suggested, so a suggestion can't bypass the block.
import type { Player } from "./types";

// Commands the panel may run.
export const RUNNABLE_COMMANDS = [
  "list", "tps", "plugins", "version", "help", "say", "kick", "gamemode",
  "give", "clear", "tp", "locate", "time", "weather", "difficulty",
  "save-all", "eco", "lp", "warp", "spawn", "rtp", "shop", "ah", "bounty",
  "questmenu", "skin", "clan", "quests", "seed", "gc",
];

export const LOCATE_STRUCTURES = [
  "#minecraft:village", "#minecraft:desert_pyramid", "#minecraft:jungle_pyramid",
  "#minecraft:swamp_hut", "#minecraft:igloo", "#minecraft:ocean_monument",
  "#minecraft:woodland_mansion", "#minecraft:end_city", "#minecraft:nether_fortress",
  "#minecraft:bastion_remnant", "#minecraft:stronghold", "#minecraft:shipwreck",
  "#minecraft:buried_treasure", "#minecraft:mineshaft", "#minecraft:ancient_city",
  "#minecraft:trial_chambers",
];
export const LOCATE_BIOMES = [
  "minecraft:plains", "minecraft:desert", "minecraft:forest", "minecraft:jungle",
  "minecraft:swamp", "minecraft:ocean", "minecraft:mountains", "minecraft:savanna",
  "minecraft:taiga", "minecraft:nether_wastes", "minecraft:the_end",
];
export const LOCATE_POI = [
  "minecraft:armorer", "minecraft:butcher", "minecraft:cartographer", "minecraft:cleric",
  "minecraft:farmer", "minecraft:fisherman", "minecraft:fletcher", "minecraft:leatherworker",
  "minecraft:librarian", "minecraft:mason", "minecraft:shepherd", "minecraft:toolsmith",
  "minecraft:weaponsmith", "minecraft:meeting", "minecraft:home", "minecraft:beehive",
  "minecraft:nether_portal",
];
export const COMMON_ITEMS = [
  "minecraft:stone_sword", "minecraft:iron_sword", "minecraft:diamond_sword",
  "minecraft:netherite_sword", "minecraft:bow", "minecraft:arrow",
  "minecraft:diamond", "minecraft:iron_ingot", "minecraft:gold_ingot",
  "minecraft:emerald", "minecraft:cooked_beef", "minecraft:cooked_chicken",
  "minecraft:bread", "minecraft:apple", "minecraft:golden_apple",
  "minecraft:ender_pearl", "minecraft:totem_of_undying", "minecraft:shield",
  "minecraft:diamond_pickaxe", "minecraft:diamond_axe", "minecraft:torch",
  "minecraft:oak_planks", "minecraft:cobblestone", "minecraft:stone",
  "minecraft:dirt", "minecraft:iron_chestplate", "minecraft:diamond_chestplate",
  "minecraft:netherite_chestplate", "minecraft:elytra", "minecraft:bucket",
  "minecraft:water_bucket", "minecraft:experience_bottle", "minecraft:firework_rocket",
  "minecraft:obsidian", "minecraft:tnt", "minecraft:ender_chest",
  "minecraft:crafting_table", "minecraft:furnace", "minecraft:chest",
  "minecraft:leather", "minecraft:stick", "minecraft:string", "minecraft:feather",
];
export const WARPS = ["lobby", "kitpvp"];

export function playerNames(players: Player[]): string[] {
  return [...players]
    .sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name))
    .map((p) => p.name);
}

/** Candidate completions for the word currently being typed.
 * `words` are the space-split input words (last one is being typed);
 * returns null when this command takes no suggestions at this position. */
export function argSuggestions(cmd: string, words: string[], players: Player[]): string[] | null {
  const idx = words.length - 1; // index of the word being typed
  switch (cmd) {
    case "locate": {
      if (idx === 1) return ["structure", "biome", "poi"];
      if (idx === 2) {
        if (words[1] === "structure") return LOCATE_STRUCTURES;
        if (words[1] === "biome") return LOCATE_BIOMES;
        if (words[1] === "poi") return LOCATE_POI;
      }
      return null;
    }
    case "gamemode":
      return idx === 1 ? ["survival", "creative", "adventure", "spectator"] : null;
    case "eco": {
      if (idx === 1) return ["give", "set", "take"];
      if (idx === 2 && ["give", "set", "take"].includes(words[1])) return playerNames(players);
      return null;
    }
    case "time": {
      if (idx === 1) return ["set", "add", "query"];
      if (idx === 2 && words[1] === "set")
        return ["day", "night", "noon", "midnight", "0", "6000", "12000", "18000"];
      return null;
    }
    case "weather":
      return idx === 1 ? ["clear", "rain", "thunder"] : null;
    case "difficulty":
      return idx === 1 ? ["peaceful", "easy", "normal", "hard"] : null;
    case "lp": {
      if (idx === 1) return ["user", "group", "listgroups"];
      if (idx === 2 && words[1] === "user") return playerNames(players);
      return null;
    }
    case "kick":
      return idx === 1 ? playerNames(players) : null;
    case "tp":
      return idx === 1 || idx === 2 ? playerNames(players) : null;
    case "give": {
      if (idx === 1) return playerNames(players);
      if (idx === 2) return COMMON_ITEMS;
      return null;
    }
    case "clear": {
      if (idx === 1) return playerNames(players);
      if (idx === 2) return COMMON_ITEMS;
      return null;
    }
    case "warp":
      return idx === 1 ? WARPS : null;
    case "bounty": {
      if (idx === 1) return ["set", "list", "remove", "help"];
      if (idx === 2 && ["set", "remove"].includes(words[1])) return playerNames(players);
      return null;
    }
    case "skin": {
      if (idx === 1) return ["set", "clear", "update"];
      if (idx === 2 && words[1] === "set") return playerNames(players);
      return null;
    }
    case "clan": {
      if (idx === 1) return ["create", "invite", "kick", "leave", "home", "list", "info"];
      return null;
    }
    default:
      return null;
  }
}

/** Suggestions for the current input, filtered by the word being typed.
 * A leading "/" is stripped for matching and re-added to command
 * suggestions, so "/loc" and "loc" both complete. */
export function getSuggestions(input: string, players: Player[]): string[] {
  const hasSlash = input.startsWith("/");
  const body = hasSlash ? input.slice(1) : input;
  if (!body) return [];
  const words = body.replace(/\s+/g, " ").split(" ");
  const current = (words[words.length - 1] ?? "").toLowerCase();
  let candidates: string[] | null;
  if (words.length === 1) {
    candidates = RUNNABLE_COMMANDS;
  } else {
    candidates = argSuggestions(words[0].toLowerCase(), words, players);
  }
  if (!candidates) return [];
  const matches = candidates.filter((c) => c.toLowerCase().startsWith(current)).slice(0, 8);
  return matches.map((m) => (words.length === 1 && hasSlash ? `/${m}` : m));
}

/** Replace the word being typed with `suggestion`, add a trailing space
 * so the next word can be typed, and keep the leading "/" style. */
export function completeWord(input: string, suggestion: string): string {
  const hasSlash = input.startsWith("/");
  const body = hasSlash ? input.slice(1) : input;
  const words = body.replace(/\s+/g, " ").split(" ");
  words[words.length - 1] = suggestion.replace(/^\//, "");
  return (hasSlash ? "/" : "") + words.join(" ") + " ";
}
