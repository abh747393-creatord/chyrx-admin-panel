// Announcement command builder — turns the admin panel's announcement
// form into vanilla Minecraft title/actionbar commands for every online
// player (@a). Text is always embedded with JSON.stringify, so quotes,
// backslashes and other special characters in the admin's message can
// never break out of the JSON text component or alter the command.

export type AnnouncementColour =
  | "gold"
  | "red"
  | "aqua"
  | "green"
  | "light_purple"
  | "rainbow";

export type AnnouncementStyle = "title" | "actionbar";

export interface AnnouncementOptions {
  title: string;
  subtitle?: string;
  colour: AnnouncementColour;
  style: AnnouncementStyle;
  sound: boolean;
}

const RAINBOW_COLOURS = [
  "red",
  "gold",
  "yellow",
  "green",
  "aqua",
  "blue",
  "light_purple",
] as const;

/** Single-line, command-safe announcement text. JSON.stringify handles
 * quoting; this additionally collapses whitespace/control characters and
 * removes legacy § formatting codes so the chosen colour stays in charge. */
export function cleanAnnouncementText(value: string): string {
  return value
    .replace(/[§\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function textComponent(text: string, colour: AnnouncementColour, bold = true) {
  if (colour !== "rainbow") {
    return { text, color: colour, bold };
  }

  // Minecraft has no single "rainbow" colour, so colour each character
  // separately in a repeating sequence.
  let colourIndex = 0;
  return {
    text: "",
    bold,
    extra: Array.from(text).map((character) => {
      if (character === " ") return { text: character };
      const component = {
        text: character,
        color: RAINBOW_COLOURS[colourIndex % RAINBOW_COLOURS.length],
        bold,
      };
      colourIndex += 1;
      return component;
    }),
  };
}

/**
 * Build the relay commands in the exact order they must run:
 * title timing, subtitle, big title (or action bar), then sound.
 * The subtitle command is sent even when blank so an old subtitle from
 * a previous announcement cannot reappear under a new title.
 */
export function buildAnnouncementCommands(options: AnnouncementOptions): string[] {
  const title = cleanAnnouncementText(options.title);
  const subtitle = cleanAnnouncementText(options.subtitle ?? "");
  if (!title) return [];

  const commands: string[] = [];

  if (options.style === "title") {
    commands.push("title @a times 10 100 20");
    commands.push(
      `title @a subtitle ${JSON.stringify({ text: subtitle, color: "yellow" })}`,
    );
    commands.push(
      `title @a title ${JSON.stringify(textComponent(title, options.colour))}`,
    );
  } else {
    commands.push(
      `title @a actionbar ${JSON.stringify(textComponent(title, options.colour))}`,
    );
  }

  if (options.sound) {
    // ChyrxBoss plays the sound at each player's own position. The
    // panel blocks raw `execute`, and a bare console playsound would
    // sound at world origin, too far away to hear.
    commands.push("chyrxboss sound");
  }

  return commands;
}
