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
  type AnnouncementColour,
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
    subtitle: "Sab players tayyar ho jao",
    colour: "gold",
  },
  {
    label: "Arena Fight",
    title: "ARENA FIGHT!",
    subtitle: "/warp arena — abhi join karo",
    colour: "red",
  },
  {
    label: "Welcome",
    title: "WELCOME TO CHYRX!",
    subtitle: "Java + Bedrock Crossplay",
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
  const [sound, setSound] = useState(true);
  const [moneyAmount, setMoneyAmount] = useState("1000");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [lastSent, setLastSent] = useState<string | null>(null);

  const busy = busyAction !== null;
  const cleanTitle = cleanAnnouncementText(title);
  const cleanSubtitle = cleanAnnouncementText(subtitle);
  const selectedColour = COLOURS.find((c) => c.value === colour) ?? COLOURS[0];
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
    if (!user) throw new Error("Pehle admin login karo.");
    const entries: ConsoleEntry[] = [];
    // Await every relay command before queueing the next one. This
    // guarantees event order and prevents same-timestamp rows from
    // being processed out of order.
    for (const command of commands) {
      const entry = await sendConsoleCommand(user, command);
      entries.push(entry);
      if (entry.status !== "done") {
        throw new Error(entry.output || "Command complete nahi hua.");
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
          ? "Demo mode — action simulate ho gaya, live server par nahi gaya."
          : successMessage,
        demoMode ? "warn" : "success",
      );
      return entries;
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Action bhejne mein masla ho gaya.",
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
      showToast("Pehle announcement ka title likho.", "warn");
      return;
    }
    const entries = await runAction(
      "announcement",
      buildAnnouncementCommands({ title, subtitle, colour, style, sound }),
      "Announcement bhej diya — sab online players ki screen par show ho gaya hoga.",
    );
    if (entries) setLastSent(new Date().toLocaleTimeString());
  }

  async function giveAllMoney() {
    const amount = Number(moneyAmount);
    if (!Number.isInteger(amount) || amount < 1 || amount > 1_000_000) {
      showToast("Amount 1 se 1,000,000 ke darmiyan poora number rakho.", "warn");
      return;
    }
    if (onlinePlayerNames.length === 0) {
      showToast("Abhi koi player online nahi hai — paisa kisko dun?", "warn");
      return;
    }

    const commands = [
      ...buildGiveAllMoneyCommands(onlinePlayerNames, amount),
      ...buildAnnouncementCommands({
        title: `SAB KO $${amount.toLocaleString("en-US")} MILA!`,
        subtitle: "Admin Abuse — online players ko paisa mil gaya",
        colour: "gold",
        style: "title",
        sound,
      }),
    ];
    const entries = await runAction(
      "money",
      commands,
      `${onlinePlayerNames.length} online player(s) ko $${amount.toLocaleString("en-US")} bhej diya.`,
    );
    if (entries) {
      const failedMoney = entries
        .slice(0, onlinePlayerNames.length)
        .filter((entry) => /error|not found|invalid|unknown/i.test(entry.output));
      if (failedMoney.length > 0) {
        showToast(
          `${failedMoney.length} player(s) ko paisa nahi mila — Console Recent Commands mein output check karo.`,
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
      "Fireworks show lobby spawn ke upar chala diya.",
    );
  }

  async function setWeather(action: WeatherAction) {
    const labels: Record<WeatherAction, string> = {
      day: "Survival mein Day kar diya.",
      night: "Survival mein Night kar diya.",
      rain: "Survival mein Rain shuru kar diya.",
      clear: "Survival weather Clear kar diya.",
    };
    await runAction(`weather-${action}`, [buildWeatherCommand(action)], labels[action]);
  }

  async function spawnBoss(action: BossAction) {
    const bossName =
      action === "wither"
        ? "WITHER BOSS — $100,000 pool"
        : action === "warden"
          ? "WARDEN BOSS — $75,000 pool"
          : "IRON GOLEM ARMY — $10,000 per golem";
    await runAction(
      `boss-${action}`,
      [
        ...buildBossCommands(action),
        ...buildAnnouncementCommands({
          title: "BOSS SPAWN HO GAYA!",
          subtitle: `${bossName} — /warp arena, damage % par reward milega`,
          colour: "red",
          style: "title",
          sound,
        }),
      ],
      `${bossName} Arena mein spawn kar diya — announcement bhi bhej diya.`,
    );
  }

  async function clearBosses() {
    await runAction(
      "boss-clear",
      buildBossClearCommands(),
      "Arena ke tagged boss clear kar diye — admin kill par reward nahi milta.",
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
            Message sab ki screen par bhejo, paisa do, fireworks chalao, weather badlo ya Arena mein boss spawn karo.
          </p>
        </div>
        <span className="badge badge-red">ADMIN ONLY</span>
      </div>

      <form onSubmit={sendAnnouncement}>
        <div className="announcement-grid">
          <div className="announcement-fields">
            <label className="announcement-label" htmlFor="announcement-title">
              Title — bada text
            </label>
            <input
              id="announcement-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. EVENT START!"
              maxLength={80}
              disabled={busy}
              autoComplete="off"
            />

            <label className="announcement-label" htmlFor="announcement-subtitle">
              Subtitle — chhota text (optional)
            </label>
            <input
              id="announcement-subtitle"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="e.g. Sab players tayyar ho jao"
              maxLength={120}
              disabled={busy || style === "actionbar"}
              autoComplete="off"
            />
            {style === "actionbar" && (
              <p className="muted small" style={{ margin: "5px 0 0" }}>
                Action Bar mein sirf ek line show hoti hai, subtitle nahi.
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

            <span className="announcement-label">Style</span>
            <div className="announcement-options" role="group" aria-label="Announcement style">
              <button
                type="button"
                className={`announcement-choice${style === "title" ? " active" : ""}`}
                onClick={() => setStyle("title")}
                disabled={busy}
                aria-pressed={style === "title"}
              >
                Bada Title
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
                <Volume2 size={15} /> Sound bajao
              </label>
            </div>

            <div className="announcement-presets">
              <span className="muted small">Quick:</span>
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
                  }}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="announcement-preview" aria-label="Announcement preview">
            <span className="announcement-preview-label">Preview</span>
            {style === "title" ? (
              <>
                <div className="announcement-preview-title" style={previewTitleStyle}>
                  {cleanTitle || "CHYRX"}
                </div>
                <div className="announcement-preview-subtitle">
                  {cleanSubtitle || "Announcement yahan show hoga"}
                </div>
              </>
            ) : (
              <div className="announcement-preview-actionbar" style={previewTitleStyle}>
                {cleanTitle || "CHYRX"}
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
            {busyAction === "announcement" ? "Bhej raha hai…" : "Sab ki Screen Par Bhejo"}
          </button>
          {lastSent && <span className="muted small">Last announcement: {lastSent}</span>}
        </div>
      </form>

      <div className="admin-abuse-divider" />
      <h3 style={{ margin: "0 0 4px" }}>Admin Abuse Events</h3>
      <p className="muted small" style={{ marginTop: 0 }}>
        Abhi {onlinePlayerNames.length} player(s) online hain. Har button live server par action karega.
      </p>

      <div className="admin-abuse-grid">
        <section className="admin-abuse-panel">
          <h4><Coins size={16} /> Give All Money</h4>
          <p>Sab online players ko paisa milega, phir screen par announcement aayega.</p>
          <label className="announcement-label" htmlFor="admin-abuse-money">
            Amount ($)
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
              {busyAction === "money" ? "De raha hai…" : "Sab Ko Paisa Do"}
            </button>
          </div>
        </section>

        <section className="admin-abuse-panel">
          <h4><Sparkles size={16} /> Fireworks</h4>
          <p>Lobby spawn ke upar 8 rang-birange fireworks ka show hoga.</p>
          <button
            type="button"
            className="btn-primary"
            onClick={launchFireworks}
            disabled={busy}
            style={{ display: "inline-flex", alignItems: "center", gap: 7 }}
          >
            <Sparkles size={15} />
            {busyAction === "fireworks" ? "Show chal raha hai…" : "Fireworks Show Chalao"}
          </button>
        </section>

        <section className="admin-abuse-panel">
          <h4><CloudRain size={16} /> Weather — Survival</h4>
          <p>Sirf survival world ka time/weather badlega. Lobby aur Arena waisay hi rahenge.</p>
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
            Boss sealed Arena mein spawn hoga, Lobby safe rahegi. Reward akhri shot par nahi —
            har player ko uske damage % ke hisaab se milega. Wither Arena ke kuch blocks tod sakta hai.
          </p>
          <div className="announcement-options">
            <button
              type="button"
              className="btn-primary"
              onClick={() => spawnBoss("wither")}
              disabled={busy}
            >
              {busyAction === "boss-wither" ? "Spawn ho raha hai…" : "Wither Boss ($100k)"}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => spawnBoss("warden")}
              disabled={busy}
            >
              {busyAction === "boss-warden" ? "Spawn ho raha hai…" : "Warden Boss ($75k)"}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => spawnBoss("golems")}
              disabled={busy}
            >
              {busyAction === "boss-golems" ? "Spawn ho rahe hain…" : "Iron Golem Army (5 × $10k)"}
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={clearBosses}
              disabled={busy}
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <Trash2 size={14} /> Boss Clear
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
