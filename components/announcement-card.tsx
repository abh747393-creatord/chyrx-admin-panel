// Announcement + Admin Abuse card — ADMIN ONLY. Sends Roblox-style
// screen announcements and live server events through the existing
// Supabase console_commands + VPS relay path. Commands are sent one at
// a time and each is awaited, so multi-command events stay in order.
"use client";

import { useMemo, useState } from "react";
import {
  CloudRain,
  Coins,
  Megaphone,
  Moon,
  Send,
  Sparkles,
  Sun,
  Swords,
  Trash2,
  Volume2,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useData, type ConsoleEntry } from "@/lib/store";
import { showToast } from "@/lib/toast";
import { isAdminRole } from "@/lib/types";
import {
  buildAnnouncementCommands,
  cleanAnnouncementText,
  formatAnnouncementText,
  type AnnouncementColour,
  type AnnouncementSize,
  type AnnouncementStyle,
} from "@/lib/announcement";
import {
  buildBossClearCommands,
  buildBossCommands,
  buildFireworksCommands,
  buildGiveAllMoneyCommands,
  buildWeatherCommand,
  safeOnlinePlayerNames,
  type BossAction,
  type WeatherAction,
} from "@/lib/admin-abuse";

const COLOURS: { value: AnnouncementColour; label: string; css: string }[] = [
  { value: "gold", label: "Gold", css: "#fbbf24" },
  { value: "red", label: "Red", css: "#ef4444" },
  { value: "aqua", label: "Aqua", css: "#22d3ee" },
  { value: "green", label: "Green", css: "#22c55e" },
  { value: "light_purple", label: "Purple", css: "#e879f9" },
  {
    value: "rainbow",
    label: "Rainbow",
    css: "linear-gradient(90deg,#ef4444,#f59e0b,#eab308,#22c55e,#06b6d4,#3b82f6,#d946ef)",
  },
];

const PRESETS: {
  label: string;
  title: string;
  subtitle: string;
  colour: AnnouncementColour;
}[] = [
  {
    label: "Event Start",
    title: "EVENT START!",
    subtitle: "Get ready, everyone",
    colour: "gold",
  },
  {
    label: "Arena Fight",
    title: "ARENA FIGHT!",
    subtitle: "Join with /warp arena",
    colour: "red",
  },
  {
    label: "Welcome",
    title: "WELCOME!",
    subtitle: "Welcome to Chyrx",
    colour: "aqua",
  },
];

export function AnnouncementCard() {
  const { user, demoMode } = useAuth();
  const { data, sendConsoleCommand } = useData();
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [colour, setColour] = useState<AnnouncementColour>("gold");
  const [style, setStyle] = useState<AnnouncementStyle>("title");
  const [size, setSize] = useState<AnnouncementSize>("small");
  const [sound, setSound] = useState(true);
  const [moneyAmount, setMoneyAmount] = useState("1000");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [lastSent, setLastSent] = useState<string | null>(null);

  const busy = busyAction !== null;
  const cleanTitle = cleanAnnouncementText(title);
  const cleanSubtitle = cleanAnnouncementText(subtitle);
  const selectedColour = COLOURS.find((c) => c.value === colour) ?? COLOURS[0];
  const formattedPreview = formatAnnouncementText({ title, subtitle, colour, style, size, sound });
  const onlinePlayerNames = useMemo(
    () =>
      safeOnlinePlayerNames(
        (data?.players ?? []).filter((player) => player.online).map((player) => player.name),
      ),
    [data],
  );

  const previewTitleStyle = useMemo<React.CSSProperties>(() => {
    if (colour === "rainbow") {
      return {
        backgroundImage: selectedColour.css,
        WebkitBackgroundClip: "text",
        backgroundClip: "text",
        color: "transparent",
      };
    }
    return { color: selectedColour.css };
  }, [colour, selectedColour]);

  if (!isAdminRole(user?.role)) return null;

  async function runCommands(commands: string[]): Promise<ConsoleEntry[]> {
    if (!user) throw new Error("Please sign in as an admin first.");
    const entries: ConsoleEntry[] = [];
    // Await every relay command before queueing the next one. This
    // guarantees event order and prevents same-timestamp rows from
    // being processed out of order.
    for (const command of commands) {
      const entry = await sendConsoleCommand(user, command);
      entries.push(entry);
      if (entry.status !== "done") {
        throw new Error(entry.output || "The command did not complete.");
      }
    }
    return entries;
  }

  async function runAction(
    action: string,
    commands: string[],
    successMessage: string,
  ): Promise<ConsoleEntry[] | null> {
    if (busy) return null;
    setBusyAction(action);
    try {
      const entries = await runCommands(commands);
      showToast(
        demoMode
          ? "Demo mode — this action was simulated and was not sent to the live server."
          : successMessage,
        demoMode ? "warn" : "success",
      );
      return entries;
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Something went wrong while sending the action.",
        "warn",
      );
      return null;
    } finally {
      setBusyAction(null);
    }
  }

  async function sendAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    if (!cleanTitle) {
      showToast("Enter an announcement title first.", "warn");
      return;
    }
    const entries = await runAction(
      "announcement",
      buildAnnouncementCommands({ title, subtitle, colour, style, size, sound }),
      "Announcement sent to all online players.",
    );
    if (entries) setLastSent(new Date().toLocaleTimeString());
  }

  async function giveAllMoney() {
    const amount = Number(moneyAmount);
    if (!Number.isInteger(amount) || amount < 1 || amount > 1_000_000) {
      showToast("Enter a whole-number amount between 1 and 1,000,000.", "warn");
      return;
    }
    if (onlinePlayerNames.length === 0) {
      showToast("No players are online right now.", "warn");
      return;
    }

    const commands = [
      ...buildGiveAllMoneyCommands(onlinePlayerNames, amount),
      ...buildAnnouncementCommands({
        title: `Everyone received $${amount.toLocaleString("en-US")}`,
        colour: "gold",
        style: "title",
        sound,
      }),
    ];
    const entries = await runAction(
      "money",
      commands,
      `Sent $${amount.toLocaleString("en-US")} to ${onlinePlayerNames.length} online player(s).`,
    );
    if (entries) {
      const failedMoney = entries
        .slice(0, onlinePlayerNames.length)
        .filter((entry) => /error|not found|invalid|unknown/i.test(entry.output));
      if (failedMoney.length > 0) {
        showToast(
          `${failedMoney.length} player(s) may not have received the money. Check Console → Recent Commands.`,
          "warn",
        );
      }
    }
  }

  async function launchFireworks() {
    await runAction(
      "fireworks",
      [
        ...buildAnnouncementCommands({
          title: "FIREWORKS SHOW!",
          colour: "rainbow",
          style: "actionbar",
          sound: false,
        }),
        ...buildFireworksCommands(),
      ],
      "Fireworks launched above the Lobby spawn.",
    );
  }

  async function setWeather(action: WeatherAction) {
    const labels: Record<WeatherAction, string> = {
      day: "Survival set to Day.",
      night: "Survival set to Night.",
      rain: "Rain started in Survival.",
      clear: "Survival weather cleared.",
    };
    await runAction(
      `weather-${action}`,
      [
        buildWeatherCommand(action),
        ...buildAnnouncementCommands({
          title: `Survival: ${action === "clear" ? "Clear Weather" : action[0].toUpperCase() + action.slice(1)}`,
          colour: "aqua",
          style: "actionbar",
          sound,
        }),
      ],
      labels[action],
    );
  }

  async function spawnBoss(action: BossAction) {
    const bossName =
      action === "wither" ? "Wither" : action === "warden" ? "Warden" : "Iron Golem Army";
    const bossAnnouncement =
      action === "wither"
        ? "Wither — $100k pool — /warp arena"
        : action === "warden"
          ? "Warden — $75k pool — /warp arena"
          : "Golems — $10k each — /warp arena";
    await runAction(
      `boss-${action}`,
      [
        ...buildBossCommands(action),
        ...buildAnnouncementCommands({
          title: bossAnnouncement,
          colour: "red",
          style: "title",
          sound,
        }),
      ],
      `${bossName} spawned in the Arena and the announcement was sent.`,
    );
  }

  async function clearBosses() {
    await runAction(
      "boss-clear",
      [
        ...buildBossClearCommands(),
        ...buildAnnouncementCommands({
          title: "Arena bosses cleared",
          colour: "aqua",
          style: "actionbar",
          sound,
        }),
      ],
      "Tagged Arena bosses cleared. Admin clears pay no reward.",
    );
  }

  return (
    <div className="card announcement-card">
      <div className="announcement-head">
        <div>
          <h2 style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <Megaphone size={19} /> Admin Abuse — Announcement + Events
          </h2>
          <p className="muted small" style={{ margin: 0 }}>
            Send a screen announcement, give money, launch fireworks, change the weather or spawn an Arena boss.
          </p>
        </div>
        <span className="badge badge-red">ADMIN ONLY</span>
      </div>

      <form onSubmit={sendAnnouncement}>
        <div className="announcement-grid">
          <div className="announcement-fields">
            <label className="announcement-label" htmlFor="announcement-title">
              Message title
            </label>
            <input
              id="announcement-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. EVENT START!"
              maxLength={48}
              disabled={busy}
              autoComplete="off"
            />

            <label className="announcement-label" htmlFor="announcement-subtitle">
              Subtitle (optional)
            </label>
            <input
              id="announcement-subtitle"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="e.g. Get ready, everyone"
              maxLength={48}
              disabled={busy || style === "actionbar"}
              autoComplete="off"
            />
            {style === "title" && size === "small" && (
              <p className="muted small" style={{ margin: "5px 0 0" }}>
                Small Title is the default: a short CHYRX header appears above your message in Minecraft’s smaller subtitle line, so it stays clear of the scoreboard.
              </p>
            )}
            {style === "actionbar" && (
              <p className="muted small" style={{ margin: "5px 0 0" }}>
                The Action Bar shows one short line only; the subtitle is not used.
              </p>
            )}

            <span className="announcement-label">Colour</span>
            <div className="announcement-options" role="group" aria-label="Announcement colour">
              {COLOURS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={`announcement-choice${colour === option.value ? " active" : ""}`}
                  onClick={() => setColour(option.value)}
                  disabled={busy}
                  aria-pressed={colour === option.value}
                >
                  <span
                    className="announcement-swatch"
                    style={{ background: option.css }}
                    aria-hidden="true"
                  />
                  {option.label}
                </button>
              ))}
            </div>

            <span className="announcement-label">Display mode</span>
            <div className="announcement-options" role="group" aria-label="Announcement display mode">
              <button
                type="button"
                className={`announcement-choice${style === "title" && size === "small" ? " active" : ""}`}
                onClick={() => { setStyle("title");
                    setSize("small"); setSize("small"); }}
                disabled={busy}
                aria-pressed={style === "title" && size === "small"}
              >
                Small Title (Default)
              </button>
              <button
                type="button"
                className={`announcement-choice${style === "title" && size === "large" ? " active" : ""}`}
                onClick={() => { setStyle("title");
                    setSize("small"); setSize("large"); }}
                disabled={busy}
                aria-pressed={style === "title" && size === "large"}
              >
                Large Title
              </button>
              <button
                type="button"
                className={`announcement-choice${style === "actionbar" ? " active" : ""}`}
                onClick={() => setStyle("actionbar")}
                disabled={busy}
                aria-pressed={style === "actionbar"}
              >
                Action Bar
              </button>
              <label className="announcement-sound">
                <input
                  type="checkbox"
                  checked={sound}
                  onChange={(e) => setSound(e.target.checked)}
                  disabled={busy}
                />
                <Volume2 size={15} /> Play sound
              </label>
            </div>

            <div className="announcement-presets">
              <span className="muted small">Quick presets:</span>
              {PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className="btn-ghost btn-sm"
                  disabled={busy}
                  onClick={() => {
                    setTitle(preset.title);
                    setSubtitle(preset.subtitle);
                    setColour(preset.colour);
                    setStyle("title");
                    setSize("small");
                  }}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="announcement-preview" aria-label="Announcement preview">
            <span className="announcement-preview-label">Minecraft Preview · {style === "title" ? (size === "small" ? "Small Title" : "Large Title") : "Action Bar"}</span>
            {style === "title" && size === "small" ? (
              <>
                <div className="announcement-preview-title" style={{ ...previewTitleStyle, fontSize: "clamp(20px, 2.6vw, 28px)" }}>
                  {formattedPreview.header}
                </div>
                <div className="announcement-preview-subtitle" style={{ ...previewTitleStyle, fontSize: "clamp(15px, 2vw, 20px)" }}>
                  {formattedPreview.message || "Your message will appear here"}
                </div>
              </>
            ) : style === "title" ? (
              <>
                <div className="announcement-preview-title" style={previewTitleStyle}>
                  {formattedPreview.header || "CHYRX"}
                </div>
                <div className="announcement-preview-subtitle">
                  {formattedPreview.message || "Your subtitle will appear here"}
                </div>
              </>
            ) : (
              <div className="announcement-preview-actionbar" style={previewTitleStyle}>
                {formattedPreview.actionBar || "CHYRX"}
              </div>
            )}
          </div>
        </div>

        <div className="announcement-actions">
          <button
            className="btn-primary"
            type="submit"
            disabled={busy || !cleanTitle}
            style={{ display: "inline-flex", alignItems: "center", gap: 7 }}
          >
            <Send size={15} />
            {busyAction === "announcement" ? "Sending…" : "Broadcast Announcement"}
          </button>
          {lastSent && <span className="muted small">Last announcement: {lastSent}</span>}
        </div>
      </form>

      <div className="admin-abuse-divider" />
      <h3 style={{ margin: "0 0 4px" }}>Admin Abuse Events</h3>
      <p className="muted small" style={{ marginTop: 0 }}>
        {onlinePlayerNames.length} player(s) are online. Every button performs a live server action.
      </p>

      <div className="admin-abuse-grid">
        <section className="admin-abuse-panel">
          <h4><Coins size={16} /> Give All Money</h4>
          <p>Every online player receives the amount, followed by a short screen announcement.</p>
          <label className="announcement-label" htmlFor="admin-abuse-money">
            Amount per player ($)
          </label>
          <div className="admin-abuse-inline">
            <input
              id="admin-abuse-money"
              type="number"
              min={1}
              max={1000000}
              step={1}
              value={moneyAmount}
              onChange={(e) => setMoneyAmount(e.target.value)}
              disabled={busy}
            />
            <button
              type="button"
              className="btn-primary"
              onClick={giveAllMoney}
              disabled={busy || onlinePlayerNames.length === 0}
            >
              {busyAction === "money" ? "Sending…" : "Give Money to All"}
            </button>
          </div>
        </section>

        <section className="admin-abuse-panel">
          <h4><Sparkles size={16} /> Fireworks</h4>
          <p>Launches eight colourful fireworks above the Lobby spawn, with a short Action Bar announcement.</p>
          <button
            type="button"
            className="btn-primary"
            onClick={launchFireworks}
            disabled={busy}
            style={{ display: "inline-flex", alignItems: "center", gap: 7 }}
          >
            <Sparkles size={15} />
            {busyAction === "fireworks" ? "Launching…" : "Launch Fireworks"}
          </button>
        </section>

        <section className="admin-abuse-panel">
          <h4><CloudRain size={16} /> Weather — Survival</h4>
          <p>Only the Survival world’s time and weather will change. The Lobby and Arena are unaffected. A short Action Bar announcement will be sent.</p>
          <div className="announcement-options">
            <button type="button" onClick={() => setWeather("day")} disabled={busy}>
              <Sun size={15} /> Day
            </button>
            <button type="button" onClick={() => setWeather("night")} disabled={busy}>
              <Moon size={15} /> Night
            </button>
            <button type="button" onClick={() => setWeather("rain")} disabled={busy}>
              <CloudRain size={15} /> Rain
            </button>
            <button type="button" onClick={() => setWeather("clear")} disabled={busy}>
              <Sun size={15} /> Clear
            </button>
          </div>
        </section>

        <section className="admin-abuse-panel">
          <h4><Swords size={16} /> Boss Spawn — Arena</h4>
          <p>
            Bosses spawn in the sealed Arena; the Lobby stays safe. Rewards are based on damage
            percentage, not the final hit. The Wither may break some Arena blocks.
          </p>
          <div className="announcement-options">
            <button
              type="button"
              className="btn-primary"
              onClick={() => spawnBoss("wither")}
              disabled={busy}
            >
              {busyAction === "boss-wither" ? "Spawning…" : "Wither Boss ($100k)"}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => spawnBoss("warden")}
              disabled={busy}
            >
              {busyAction === "boss-warden" ? "Spawning…" : "Warden Boss ($75k)"}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => spawnBoss("golems")}
              disabled={busy}
            >
              {busyAction === "boss-golems" ? "Spawning…" : "Iron Golem Army (5 × $10k)"}
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={clearBosses}
              disabled={busy}
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <Trash2 size={14} /> {busyAction === "boss-clear" ? "Clearing…" : "Boss Clear"}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
