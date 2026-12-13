// Admin Abuse command builders — money, fireworks, weather and boss
// events for the admin panel. Every command is returned in relay order;
// the UI sends them one at a time through the existing console relay.

export type WeatherAction = "day" | "night" | "rain" | "clear";
export type BossAction = "wither" | "warden" | "golems";

const SAFE_PLAYER_NAME = /^[A-Za-z0-9_.-]{1,32}$/;

/** Keep only names that are safe to place in an Essentials eco command. */
export function safeOnlinePlayerNames(names: string[]): string[] {
  return Array.from(new Set(names.filter((name) => SAFE_PLAYER_NAME.test(name))));
}

export function buildGiveAllMoneyCommands(
  playerNames: string[],
  amount: number,
): string[] {
  if (!Number.isInteger(amount) || amount < 1 || amount > 1_000_000) return [];
  return safeOnlinePlayerNames(playerNames).map(
    (name) => `eco give ${name} ${amount}`,
  );
}

interface FireworkSpec {
  x: number;
  y: number;
  z: number;
  lifeTime: number;
  shape: "small_ball" | "large_ball" | "star" | "burst";
  colors: number[];
  fadeColors: number[];
}

// Lobby spawn is 1725.5, 79, -1194.5. Rockets start above the plaza
// and burst well below the lobby barrier ceiling.
const FIREWORKS: FireworkSpec[] = [
  { x: 1725.5, y: 86, z: -1194.5, lifeTime: 38, shape: "large_ball", colors: [16711680, 16753920], fadeColors: [16776960] },
  { x: 1717.5, y: 85, z: -1201.5, lifeTime: 34, shape: "star", colors: [65280, 16776960], fadeColors: [16777215] },
  { x: 1733.5, y: 85, z: -1201.5, lifeTime: 36, shape: "burst", colors: [255, 16711935], fadeColors: [65535] },
  { x: 1717.5, y: 85, z: -1187.5, lifeTime: 35, shape: "large_ball", colors: [16711935, 16711680], fadeColors: [16753920] },
  { x: 1733.5, y: 85, z: -1187.5, lifeTime: 37, shape: "star", colors: [65535, 16777215], fadeColors: [65280] },
  { x: 1725.5, y: 88, z: -1205.5, lifeTime: 42, shape: "burst", colors: [16776960, 16753920], fadeColors: [16711680] },
  { x: 1713.5, y: 87, z: -1194.5, lifeTime: 40, shape: "small_ball", colors: [16777215, 255], fadeColors: [16711935] },
  { x: 1737.5, y: 87, z: -1194.5, lifeTime: 41, shape: "large_ball", colors: [65280, 65535], fadeColors: [16776960] },
];

function fireworkCommand(spec: FireworkSpec): string {
  const nbt =
    `{LifeTime:${spec.lifeTime},FireworksItem:{id:"minecraft:firework_rocket",count:1,` +
    `components:{"minecraft:fireworks":{flight_duration:2,explosions:[{` +
    `shape:"${spec.shape}",colors:[I;${spec.colors.join(",")}],` +
    `fade_colors:[I;${spec.fadeColors.join(",")}],has_trail:true,has_twinkle:true}]}}}}`;
  return (
    `execute in minecraft:lobby run summon minecraft:firework_rocket ` +
    `${spec.x} ${spec.y} ${spec.z} ${nbt}`
  );
}

export function buildFireworksCommands(): string[] {
  return FIREWORKS.map(fireworkCommand);
}

export function buildWeatherCommand(action: WeatherAction): string {
  switch (action) {
    case "day":
      return "execute in minecraft:overworld run time set day";
    case "night":
      return "execute in minecraft:overworld run time set night";
    case "rain":
      return "execute in minecraft:overworld run weather rain";
    case "clear":
      return "execute in minecraft:overworld run weather clear";
  }
}

/**
 * Bosses spawn inside the sealed Arena, never in the safe Lobby.
 * Every boss carries the `chyrx_boss` scoreboard tag so ChyrxBoss can
 * track player damage and split the prize pool by damage percentage:
 * Wither $100,000, Warden $75,000, each Iron Golem $10,000.
 */
export function buildBossCommands(action: BossAction): string[] {
  if (action === "wither") {
    return [
      "execute in minecraft:arenas run summon minecraft:wither 1009.5 124 1005.5 " +
        '{Tags:["chyrx_boss"],CustomName:{text:"CHYRX WITHER BOSS",color:"red",bold:true},CustomNameVisible:1b,PersistenceRequired:1b}',
    ];
  }

  if (action === "warden") {
    return [
      "execute in minecraft:arenas run summon minecraft:warden 1014.5 121 1005.5 " +
        '{Tags:["chyrx_boss"],CustomName:{text:"CHYRX BOSS",color:"red",bold:true},CustomNameVisible:1b,PersistenceRequired:1b,Glowing:1b}',
    ];
  }

  const positions: [number, number][] = [
    [1009.5, 999.5],
    [1003.5, 1003.5],
    [1015.5, 1003.5],
    [1003.5, 1011.5],
    [1015.5, 1011.5],
  ];
  return positions.map(
    ([x, z], index) =>
      `execute in minecraft:arenas run summon minecraft:iron_golem ${x} 121 ${z} ` +
      `{Tags:["chyrx_boss"],CustomName:{text:"CHYRX GUARD ${index + 1}",color:"gold",bold:true},CustomNameVisible:1b,PersistenceRequired:1b}`,
  );
}

/** Remove only the boss types this panel can spawn, and only in arenas. */
export function buildBossClearCommands(): string[] {
  return [
    "execute in minecraft:arenas run kill @e[type=minecraft:wither,tag=chyrx_boss]",
    "execute in minecraft:arenas run kill @e[type=minecraft:warden,tag=chyrx_boss]",
    "execute in minecraft:arenas run kill @e[type=minecraft:iron_golem,tag=chyrx_boss]",
  ];
}
