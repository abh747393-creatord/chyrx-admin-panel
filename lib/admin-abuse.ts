/**
 * Admin Abuse event command builders.
 *
 * The panel deliberately blocks the raw `execute` command. Boss,
 * fireworks and weather therefore go through the ChyrxBoss plugin's
 * own narrow commands instead of weakening that security rule.
 */

export type WeatherAction = "day" | "night" | "rain" | "clear";
export type BossAction = "wither" | "warden" | "golems";

const PLAYER_NAME = /^[A-Za-z0-9_.]{1,32}$/;

/** Online player names safe to place in an `eco give` command. */
export function safeOnlinePlayerNames(names: string[]): string[] {
  return Array.from(new Set(names.map((name) => name.trim()))).filter((name) =>
    PLAYER_NAME.test(name),
  );
}

export function buildGiveAllMoneyCommands(
  playerNames: string[],
  amount: number,
): string[] {
  if (!Number.isInteger(amount) || amount < 1 || amount > 1_000_000) {
    return [];
  }
  return safeOnlinePlayerNames(playerNames).map(
    (playerName) => `eco give ${playerName} ${amount}`,
  );
}

/** Eight coloured rockets above lobby spawn, launched by ChyrxBoss. */
export function buildFireworksCommands(): string[] {
  return ["chyrxboss fireworks"];
}

/** Survival-world time/weather through ChyrxBoss. */
export function buildWeatherCommand(action: WeatherAction): string {
  return `chyrxboss weather ${action}`;
}

/**
 * Bosses spawn inside the sealed Arena, never in the safe Lobby.
 * ChyrxBoss tags and tracks them for damage-split rewards:
 * Wither $100,000, Warden $75,000, each Iron Golem $10,000.
 */
export function buildBossCommands(action: BossAction): string[] {
  return [`chyrxboss spawn ${action}`];
}

/** Remove tagged Arena bosses; admin clear pays no reward. */
export function buildBossClearCommands(): string[] {
  return ["chyrxboss clear"];
}
