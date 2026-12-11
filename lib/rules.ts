// Chyrx server rules — the exact 10 rules (Rocky, 2026-12-11). Used by
// the Rules page (/rules, signed-in) and the public landing page (/).
// Do not invent different rules — edit this list only when Rocky changes
// a rule. Also shown in-game via the /rules command.
export interface ServerRule {
  title: string;
  text: string;
}

export const SERVER_RULES: ServerRule[] = [
  { title: "No Hacking", text: "No hacked clients, X-ray, fly, kill aura, or any unfair advantage." },
  { title: "No Griefing", text: "Don't break or steal from others' builds. Claim your land with /claim." },
  { title: "Respect Everyone", text: "No harassment, racism, hate speech, or bullying." },
  { title: "No Spam or Ads", text: "No spamming chat, no advertising other servers, IPs, or links." },
  { title: "No Scamming", text: "Be fair in trades, /ah, and shops. No scamming." },
  { title: "No Bug Abuse", text: "Don't exploit glitches or dupes. Report bugs to staff." },
  { title: "No NSFW", text: "No inappropriate builds, names, or skins." },
  { title: "Follow Staff", text: "Staff decisions are final. Appeal on Discord, don't argue in chat." },
  { title: "No Alt Abuse", text: "Don't use alt accounts to evade a ban or farm rewards." },
  { title: "Fair PvP", text: "PvP only in arenas (/warp pvp, /warp kitpvp). No spawn-killing." },
];
