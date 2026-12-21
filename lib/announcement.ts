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
export type AnnouncementSize = "small" | "large";

export interface AnnouncementOptions {
  title: string;
  subtitle?: string;
  colour: AnnouncementColour;
  style: AnnouncementStyle;
  /** Title size. Small is the default: Minecraft cannot scale title
   * text server-side, so the main message moves to the smaller
   * subtitle line under a short CHYRX header. */
  size?: AnnouncementSize;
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

export const ANNOUNCEMENT_LIMITS = {
  /** Large Minecraft titles overflow quickly, especially beside the scoreboard. */
  largeTitle: 14,
  /** Small-mode message and large-mode subtitle share Minecraft's subtitle line. */
  subtitle: 38,
  actionBar: 34,
} as const;

/** Keep one screen line inside the safe width; preview uses this exact helper. */
export function fitAnnouncementLine(value: string, maxLength: number): string {
  const clean = cleanAnnouncementText(value);
  if (clean.length <= maxLength) return clean;
  const cut = clean.slice(0, Math.max(1, maxLength - 1));
  const lastSpace = cut.lastIndexOf(" ");
  const fitted = (lastSpace >= Math.floor(maxLength * 0.55) ? cut.slice(0, lastSpace) : cut).trim();
  return `${fitted}…`;
}

export interface AnnouncementPreviewText {
  header: string;
  message: string;
  actionBar: string;
}

/** Exact text Minecraft will receive, shared by the builder and site preview. */
export function formatAnnouncementText(options: AnnouncementOptions): AnnouncementPreviewText {
  const title = cleanAnnouncementText(options.title);
  const subtitle = cleanAnnouncementText(options.subtitle ?? "");
  if (options.style === "actionbar") {
    return {
      header: "",
      message: "",
      actionBar: fitAnnouncementLine(title, ANNOUNCEMENT_LIMITS.actionBar),
    };
  }
  if ((options.size ?? "small") === "small") {
    const message = subtitle ? `${title} — ${subtitle}` : title;
    return {
      header: "NEXORA",
      message: fitAnnouncementLine(message, ANNOUNCEMENT_LIMITS.subtitle),
      actionBar: "",
    };
  }
  return {
    header: fitAnnouncementLine(title, ANNOUNCEMENT_LIMITS.largeTitle),
    message: fitAnnouncementLine(subtitle, ANNOUNCEMENT_LIMITS.subtitle),
    actionBar: "",
  };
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
  if (!title) return [];

  const formatted = formatAnnouncementText(options);
  const commands: string[] = [];

  if (options.style === "title") {
    commands.push("title @a times 10 100 20");
    if ((options.size ?? "small") === "small") {
      // Rocky reported large announcements being cut off and overlapping
      // the scoreboard. Vanilla title text cannot be scaled by the
      // server, so the default uses a short CHYRX header and puts the
      // fitted message on Minecraft's smaller subtitle line.
      commands.push(
        `title @a subtitle ${JSON.stringify(textComponent(formatted.message, options.colour))}`,
      );
      commands.push(
        `title @a title ${JSON.stringify(textComponent(formatted.header, options.colour))}`,
      );
    } else {
      commands.push(
        `title @a subtitle ${JSON.stringify({ text: formatted.message, color: "yellow" })}`,
      );
      commands.push(
        `title @a title ${JSON.stringify(textComponent(formatted.header, options.colour))}`,
      );
    }
  } else {
    commands.push(
      `title @a actionbar ${JSON.stringify(textComponent(formatted.actionBar, options.colour))}`,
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
