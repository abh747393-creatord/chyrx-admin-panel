// Console output formatting — display-only (the stored output is never
// rewritten, so historical entries get the same treatment).
//
// The server's /list output is rank-grouped and the rank prefix is glued
// straight onto the player name, e.g. "Admins: OWNERRockyXreal" and
// "[AFK]OWNERRockyXreal". This inserts the missing spaces so the output
// reads like "Admins: OWNER RockyXreal" / "[AFK] OWNER RockyXreal".
// Bedrock names keep their leading dot: "ROOKIE.NotKyin0" becomes
// "ROOKIE .NotKyin0".

/** Rank prefixes the server prepends to names (LuckPerms/TAB). Longest
 * first so CONTENTCREATOR wins over CREATOR in the alternation. */
const RANK_PREFIXES = [
  "CONTENTCREATOR",
  "OWNER",
  "ADMIN",
  "MOD",
  "VIP",
  "LEGEND",
  "MASTER",
  "ELITE",
  "PRO",
  "NOOB",
  "ROOKIE",
  "CREATOR",
];

const RANKS_PATTERN = RANK_PREFIXES.join("|");

export function formatConsoleOutput(output: string, playerNames: string[] = []): string {
  if (!output) return output;
  let text = output;

  // 1. Space after a bracketed tag: "[AFK]OWNERRockyXreal" ->
  //    "[AFK] OWNERRockyXreal".
  text = text.replace(/\](?=[A-Za-z])/g, "] ");

  // 2. Space between a rank prefix and a KNOWN player name (exact match
  //    — the safest split; handles all-caps names too). Longest names
  //    first so "RockyXreal" wins over a shorter name that is its prefix.
  const names = [...playerNames].filter(Boolean).sort((a, b) => b.length - a.length);
  for (const name of names) {
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`\\b(${RANKS_PATTERN})(${esc})`, "g");
    text = text.replace(re, "$1 $2");
  }

  // 3. Generic fallback for names NOT in the player list: a rank prefix
  //    directly followed by a name-like token (starts with a capital
  //    letter or a dot, 3-16 chars). The token must contain a lowercase
  //    letter or a digit, so all-caps words like "ADMINISTRATOR" or
  //    "OWNERSHIP" are left untouched.
  const generic = new RegExp(`\\b(${RANKS_PATTERN})(\\.?[A-Z][A-Za-z0-9_.]{2,15})`, "g");
  text = text.replace(generic, (m, rank: string, rest: string) =>
    /[a-z0-9]/.test(rest) ? `${rank} ${rest}` : m,
  );

  return text;
}
