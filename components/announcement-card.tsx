// Announcement + Admin Abuse centers — ADMIN ONLY.
// Both use the existing Supabase console_commands + VPS relay path and
// the narrow chyrxboss plugin commands. Raw `execute` remains blocked
// by the store/relay security layer; this redesign does not weaken it.
"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  CloudRain,
  CloudSun,
  Coins,
  Crown,
  Megaphone,
  Moon,
  Send,
  Shield,
  Sparkles,
  Sun,
  Swords,
  Trash2,
  Volume2,
} from "lucide-react";
import { ConfirmModal } from "@/components/ui";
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

const PRESETS: { label: string; title: string; subtitle: string; colour: AnnouncementColour }[] = [
  { label: "Event Start", title: "EVENT START!", subtitle: "Get ready, everyone", colour: "gold" },
  { label: "Arena Fight", title: "ARENA FIGHT!", subtitle: "Join with /warp arena", colour: "red" },
  { label: "Welcome", title: "WELCOME!", subtitle: "Welcome to Nexora", colour: "aqua" },
];

interface AnnouncementHistoryItem {
  title: string;
  subtitle: string;
  colour: AnnouncementColour;
  style: AnnouncementStyle;
  size?: AnnouncementSize;
  sound: boolean;
  sentAt: string;
  recipients: number;
}

const HISTORY_KEY = "chyrx-announcement-history-v1";

function loadHistory(): AnnouncementHistoryItem[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]") as AnnouncementHistoryItem[];
    return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
  } catch {
    return [];
  }
}

function useEventActions() {
  const { user, demoMode } = useAuth();
  const { data, sendConsoleCommand } = useData();
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const onlinePlayerNames = useMemo(
    () => safeOnlinePlayerNames((data?.players ?? []).filter((player) => player.online).map((player) => player.name)),
    [data],
  );

  async function runCommands(commands: string[]): Promise<ConsoleEntry[]> {
    if (!user) throw new Error("Please sign in as an admin first.");
    const entries: ConsoleEntry[] = [];
    for (const command of commands) {
      const entry = await sendConsoleCommand(user, command);
      entries.push(entry);
      if (entry.status !== "done") throw new Error(entry.output || "The command did not complete.");
    }
    return entries;
  }

  async function runAction(action: string, commands: string[], successMessage: string): Promise<ConsoleEntry[] | null> {
    if (busyAction !== null) return null;
    setBusyAction(action);
    try {
      const entries = await runCommands(commands);
      showToast(
        demoMode ? "Demo mode — this action was simulated and was not sent to the live server." : successMessage,
        demoMode ? "warn" : "success",
      );
      return entries;
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Something went wrong while sending the action.", "warn");
      return null;
    } finally {
      setBusyAction(null);
    }
  }

  return { user, demoMode, data, busyAction, busy: busyAction !== null, onlinePlayerNames, runAction };
}

export function AnnouncementCenter() {
  const { user, busy, busyAction, onlinePlayerNames, runAction } = useEventActions();
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [colour, setColour] = useState<AnnouncementColour>("gold");
  const [style, setStyle] = useState<AnnouncementStyle>("title");
  const [size, setSize] = useState<AnnouncementSize>("small");
  const [sound, setSound] = useState(true);
  const [history, setHistory] = useState<AnnouncementHistoryItem[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => setHistory(loadHistory()), []);

  const cleanTitle = cleanAnnouncementText(title);
  const cleanSubtitle = cleanAnnouncementText(subtitle);
  const selectedColour = COLOURS.find((item) => item.value === colour) ?? COLOURS[0];
  const formattedPreview = formatAnnouncementText({ title, subtitle, colour, style, size, sound });
  const previewTitleStyle = useMemo<React.CSSProperties>(() => {
    if (colour === "rainbow") {
      return { backgroundImage: selectedColour.css, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" };
    }
    return { color: selectedColour.css };
  }, [colour, selectedColour]);

  if (!isAdminRole(user?.role)) return null;

  function requestSend(event: React.FormEvent) {
    event.preventDefault();
    if (!cleanTitle) {
      showToast("Enter an announcement title first.", "warn");
      return;
    }
    setConfirmOpen(true);
  }

  async function sendAnnouncement() {
    setConfirmOpen(false);
    const entries = await runAction(
      "announcement",
      buildAnnouncementCommands({ title, subtitle, colour, style, size, sound }),
      `Announcement sent to ${onlinePlayerNames.length} online player(s).`,
    );
    if (!entries) return;
    const item: AnnouncementHistoryItem = {
      title: cleanTitle,
      subtitle: style === "title" ? cleanSubtitle : "",
      colour,
      style,
      size,
      sound,
      sentAt: new Date().toISOString(),
      recipients: onlinePlayerNames.length,
    };
    const next = [item, ...history].slice(0, 8);
    setHistory(next);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    } catch {
      // History is a convenience only; broadcast success is unaffected.
    }
  }

  function reuse(item: AnnouncementHistoryItem) {
    setTitle(item.title);
    setSubtitle(item.subtitle);
    setColour(item.colour);
    setStyle(item.style);
    setSize(item.size ?? "small");
    setSound(item.sound);
    showToast("Announcement loaded into the composer. Check the preview before sending.", "success");
  }

  return (
    <div className="announcement-layout">
      <section className="card" aria-label="Recent announcements">
        <div className="card-head">
          <div>
            <div className="eyebrow">History</div>
            <h2>Recent Announcements</h2>
            <p className="muted small" style={{ margin: 0 }}>Announcements successfully sent from this browser.</p>
          </div>
          <span className="badge badge-violet">{history.length}</span>
        </div>
        {history.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon"><Megaphone size={28} /></div>
            <div style={{ fontWeight: 700, color: "var(--text)" }}>No announcement sent yet</div>
            <div className="small" style={{ marginTop: 4 }}>Your first successful broadcast will appear here with its real send time.</div>
          </div>
        ) : (
          <div className="history-list">
            {history.map((item, index) => {
              const itemColour = COLOURS.find((option) => option.value === item.colour);
              return (
                <article className="history-item" key={`${item.sentAt}-${index}`}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start" }}>
                    <strong>{item.title}</strong>
                    <span className="announcement-swatch" style={{ background: itemColour?.css ?? "#fff", marginTop: 3 }} aria-hidden="true" />
                  </div>
                  {item.subtitle ? <div className="muted small">{item.subtitle}</div> : null}
                  <div className="small muted" style={{ marginTop: 7 }}>
                    {itemColour?.label ?? item.colour} · {item.style === "title" ? (item.size === "large" ? "Large Title" : "Small Title") : "Action Bar"} · {item.sound ? "Sound on" : "Sound off"}
                  </div>
                  <div className="small muted">{new Date(item.sentAt).toLocaleString()} · {item.recipients} online</div>
                  <button type="button" className="btn-ghost btn-sm" style={{ marginTop: 8 }} disabled={busy} onClick={() => reuse(item)}>Reuse in composer</button>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="card announcement-card" aria-label="Announcement composer">
        <div className="announcement-head">
          <div>
            <div className="eyebrow">Live broadcast</div>
            <h2 style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}><Megaphone size={19} /> Announcement Composer</h2>
            <p className="muted small" style={{ margin: 0 }}>{onlinePlayerNames.length} player(s) online now. Preview updates instantly.</p>
          </div>
          <span className="badge badge-red">ADMIN ONLY</span>
        </div>

        <form onSubmit={requestSend}>
          <div className="announcement-grid">
            <div className="announcement-fields">
              <label className="announcement-label" htmlFor="announcement-title">Message title</label>
              <input id="announcement-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. EVENT START!" maxLength={48} disabled={busy} autoComplete="off" />

              <label className="announcement-label" htmlFor="announcement-subtitle">Subtitle (optional)</label>
              <input id="announcement-subtitle" value={subtitle} onChange={(event) => setSubtitle(event.target.value)} placeholder="e.g. Get ready, everyone" maxLength={48} disabled={busy || style === "actionbar"} autoComplete="off" />
              {style === "actionbar" && <p className="muted small" style={{ margin: "5px 0 0" }}>The Action Bar shows one short line only; the subtitle is not used.</p>}
              {style === "title" && size === "small" && <p className="muted small" style={{ margin: "5px 0 0" }}>Small Title is the default: a short NEXORA header appears above your message in Minecraft’s smaller subtitle line, so it stays clear of the scoreboard.</p>}

              <span className="announcement-label">Colour</span>
              <div className="announcement-options" role="group" aria-label="Announcement colour">
                {COLOURS.map((option) => (
                  <button key={option.value} type="button" className={`announcement-choice${colour === option.value ? " active" : ""}`} onClick={() => setColour(option.value)} disabled={busy} aria-pressed={colour === option.value}>
                    <span className="announcement-swatch" style={{ background: option.css }} aria-hidden="true" />{option.label}
                  </button>
                ))}
              </div>

              <span className="announcement-label">Display mode</span>
              <div className="announcement-options" role="group" aria-label="Announcement display mode">
                <button type="button" className={`announcement-choice${style === "title" && size === "small" ? " active" : ""}`} onClick={() => { setStyle("title"); setSize("small"); }} disabled={busy} aria-pressed={style === "title" && size === "small"}>Small Title (Default)</button>
                <button type="button" className={`announcement-choice${style === "title" && size === "large" ? " active" : ""}`} onClick={() => { setStyle("title"); setSize("large"); }} disabled={busy} aria-pressed={style === "title" && size === "large"}>Large Title</button>
                <button type="button" className={`announcement-choice${style === "actionbar" ? " active" : ""}`} onClick={() => setStyle("actionbar")} disabled={busy} aria-pressed={style === "actionbar"}>Action Bar</button>
                <label className="announcement-sound">
                  <input type="checkbox" checked={sound} onChange={(event) => setSound(event.target.checked)} disabled={busy} />
                  <Volume2 size={15} /> Play sound
                </label>
              </div>

              <div className="announcement-presets">
                <span className="muted small">Quick presets:</span>
                {PRESETS.map((preset) => (
                  <button key={preset.label} type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => { setTitle(preset.title); setSubtitle(preset.subtitle); setColour(preset.colour); setStyle("title"); setSize("small"); }}>
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="announcement-preview" aria-label="Live announcement preview">
              <span className="announcement-preview-label">Minecraft Preview · {style === "title" ? (size === "small" ? "Small Title" : "Large Title") : "Action Bar"}</span>
              {style === "title" && size === "small" ? (
                <>
                  <div className="announcement-preview-title" style={{ ...previewTitleStyle, fontSize: "clamp(20px, 2.6vw, 28px)" }}>{formattedPreview.header}</div>
                  <div className="announcement-preview-subtitle" style={{ ...previewTitleStyle, fontSize: "clamp(15px, 2vw, 20px)" }}>
                    {formattedPreview.message || "Your message will appear here"}
                  </div>
                </>
              ) : style === "title" ? (
                <>
                  <div className="announcement-preview-title" style={previewTitleStyle}>{formattedPreview.header || "NEXORA"}</div>
                  <div className="announcement-preview-subtitle">{formattedPreview.message || "Your subtitle will appear here"}</div>
                </>
              ) : (
                <div className="announcement-preview-actionbar" style={previewTitleStyle}>{formattedPreview.actionBar || "NEXORA"}</div>
              )}
            </div>
          </div>

          <div className="announcement-actions">
            <button className="btn-primary" type="submit" disabled={busy || !cleanTitle} style={{ display: "inline-flex", alignItems: "center", gap: 7, minHeight: 46, paddingInline: 20 }}>
              <Send size={16} />{busyAction === "announcement" ? "Sending…" : "Broadcast Announcement"}
            </button>
            <span className="muted small">You will confirm before the live broadcast is sent.</span>
          </div>
        </form>
      </section>

      <ConfirmModal
        open={confirmOpen}
        title="Broadcast announcement?"
        message={`“${cleanTitle}” will be sent in ${selectedColour.label} ${style === "title" ? (size === "small" ? "Small Title" : "Large Title") : "Action Bar"} mode to ${onlinePlayerNames.length} online player(s).${sound ? " A sound will also play." : ""}`}
        confirmLabel="Broadcast Announcement"
        busy={busy}
        onConfirm={() => void sendAnnouncement()}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}

interface PendingEvent {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  run: () => Promise<void>;
}

const BOSSES: { action: BossAction; name: string; pool: string; health: string; description: string; icon: React.ReactNode }[] = [
  { action: "wither", name: "Wither", pool: "$100,000 pool", health: "300 HP", description: "Spawns a Wither in the sealed Arena. Rewards are split by damage percentage; the Wither may break some Arena blocks.", icon: <Crown size={24} /> },
  { action: "warden", name: "Warden", pool: "$75,000 pool", health: "500 HP", description: "Spawns a Warden in the sealed Arena. Every fighter earns a reward based on their damage percentage.", icon: <Swords size={24} /> },
  { action: "golems", name: "Iron Golem Army", pool: "5 × $10,000 pools", health: "5 × 100 HP", description: "Spawns five Iron Golems in the Arena. Each golem’s reward is split by the damage dealt to it.", icon: <Shield size={24} /> },
];

export function AdminEventCenter() {
  const { user, busy, busyAction, onlinePlayerNames, runAction } = useEventActions();
  const [moneyAmount, setMoneyAmount] = useState("1000");
  const [announceMoney, setAnnounceMoney] = useState(true);
  const [sound, setSound] = useState(true);
  const [pending, setPending] = useState<PendingEvent | null>(null);

  if (!isAdminRole(user?.role)) return null;

  const amount = Number(moneyAmount);
  const validAmount = Number.isInteger(amount) && amount >= 1 && amount <= 1_000_000;
  const totalMoney = validAmount ? amount * onlinePlayerNames.length : 0;

  async function giveAllMoney() {
    if (!validAmount) {
      showToast("Enter a whole-number amount between 1 and 1,000,000.", "warn");
      return;
    }
    if (onlinePlayerNames.length === 0) {
      showToast("No players are online right now.", "warn");
      return;
    }
    const commands = [
      ...buildGiveAllMoneyCommands(onlinePlayerNames, amount),
      ...(announceMoney
        ? buildAnnouncementCommands({
            title: `Everyone received $${amount.toLocaleString("en-US")}`,
            colour: "gold",
            style: "title",
            sound,
          })
        : []),
    ];
    const entries = await runAction("money", commands, `Sent $${amount.toLocaleString("en-US")} to ${onlinePlayerNames.length} online player(s).`);
    if (entries) {
      const failedMoney = entries.slice(0, onlinePlayerNames.length).filter((entry) => /error|not found|invalid|unknown/i.test(entry.output));
      if (failedMoney.length > 0) showToast(`${failedMoney.length} player(s) may not have received the money. Check Console → Recent Commands.`, "warn");
    }
  }

  async function launchFireworks() {
    await runAction(
      "fireworks",
      [...buildAnnouncementCommands({ title: "FIREWORKS SHOW!", colour: "rainbow", style: "actionbar", sound: false }), ...buildFireworksCommands()],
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
    await runAction(`weather-${action}`, [buildWeatherCommand(action), ...buildAnnouncementCommands({ title: `Survival: ${action === "clear" ? "Clear Weather" : action[0].toUpperCase() + action.slice(1)}`, colour: "aqua", style: "actionbar", sound })], labels[action]);
  }

  async function spawnBoss(action: BossAction) {
    const bossName = action === "wither" ? "Wither" : action === "warden" ? "Warden" : "Iron Golem Army";
    const bossAnnouncement = action === "wither" ? "Wither — $100k pool — /warp arena" : action === "warden" ? "Warden — $75k pool — /warp arena" : "Golems — $10k each — /warp arena";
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
    await runAction("boss-clear", [...buildBossClearCommands(), ...buildAnnouncementCommands({ title: "Arena bosses cleared", colour: "aqua", style: "actionbar", sound })], "Tagged Arena bosses cleared. Admin clears pay no reward.");
  }

  const ask = (event: PendingEvent) => setPending(event);

  return (
    <>
      <section className="card event-hero">
        <div className="card-head" style={{ marginBottom: 0 }}>
          <div>
            <div className="eyebrow" style={{ color: "#fca5a5" }}>Separate high-impact control center</div>
            <h2 style={{ fontSize: 24 }}>Live Admin Abuse Events</h2>
            <p className="muted" style={{ margin: 0 }}>{onlinePlayerNames.length} player(s) online. Every action requires confirmation and runs through the real relay; double submission is blocked.</p>
          </div>
          <label className="announcement-sound">
            <input type="checkbox" checked={sound} onChange={(event) => setSound(event.target.checked)} disabled={busy} />
            <Volume2 size={15} /> Event announcement sound
          </label>
        </div>
      </section>

      <div className="admin-abuse-grid" style={{ marginTop: 0 }}>
        <section className="card admin-abuse-panel" style={{ marginBottom: 0 }}>
          <h4><Coins size={17} /> Give All Money</h4>
          <p>Every online player receives the amount{announceMoney ? ", followed by a short screen announcement" : ""}.</p>
          <label className="announcement-label" htmlFor="admin-abuse-money">Amount per player ($)</label>
          <input id="admin-abuse-money" type="number" min={1} max={1000000} step={1} value={moneyAmount} onChange={(event) => setMoneyAmount(event.target.value)} disabled={busy} />
          <div className="small muted" style={{ margin: "10px 0" }}>
            Affected: <strong style={{ color: "var(--text)" }}>{onlinePlayerNames.length} online</strong> · Total distributed: <strong style={{ color: "var(--text)" }}>{validAmount ? `$${totalMoney.toLocaleString("en-US")}` : "enter a valid amount"}</strong>
          </div>
          <label className="announcement-sound" style={{ marginBottom: 12 }}>
            <input type="checkbox" checked={announceMoney} onChange={(event) => setAnnounceMoney(event.target.checked)} disabled={busy} />
            Also send a screen announcement
          </label>
          <button
            type="button"
            className="btn-primary"
            disabled={busy || onlinePlayerNames.length === 0 || !validAmount}
            onClick={() => ask({
              title: "Give money to everyone online?",
              message: `${onlinePlayerNames.length} online player(s) will each receive $${amount.toLocaleString("en-US")}. Total distributed: $${totalMoney.toLocaleString("en-US")}.${announceMoney ? " A short screen announcement will also be sent." : ""}`,
              confirmLabel: "Give Money to All",
              run: giveAllMoney,
            })}
          >
            {busyAction === "money" ? "Sending…" : "Give Money to All"}
          </button>
        </section>

        <section className="card admin-abuse-panel" style={{ marginBottom: 0 }}>
          <h4><Sparkles size={17} /> Fireworks</h4>
          <p>Launches eight colourful fireworks above the Lobby spawn, with a short Action Bar announcement.</p>
          <button
            type="button"
            className="btn-primary"
            disabled={busy}
            onClick={() => ask({
              title: "Launch fireworks?",
              message: "Eight colourful fireworks will launch above the Lobby spawn and everyone will see a short Action Bar announcement.",
              confirmLabel: "LAUNCH FIREWORKS",
              run: launchFireworks,
            })}
          >
            <Sparkles size={15} /> {busyAction === "fireworks" ? "Launching…" : "LAUNCH FIREWORKS"}
          </button>
        </section>
      </div>

      <section className="card" style={{ marginTop: 16 }}>
        <div className="card-head">
          <div>
            <h2 style={{ display: "flex", gap: 8, alignItems: "center" }}><CloudRain size={19} /> Weather Control — Survival</h2>
            <p className="muted small" style={{ margin: 0 }}>Only the Survival world’s time and weather will change. The Lobby and Arena are unaffected. Current weather is not synced, so no fake current state is shown.</p>
          </div>
          <span className="badge badge-cyan">SURVIVAL ONLY</span>
        </div>
        <div className="weather-grid">
          {([
            ["day", "Day", <Sun key="day" size={18} />],
            ["night", "Night", <Moon key="night" size={18} />],
            ["rain", "Rain", <CloudRain key="rain" size={18} />],
            ["clear", "Clear", <CloudSun key="clear" size={18} />],
          ] as [WeatherAction, string, React.ReactNode][]).map(([action, label, icon]) => (
            <button
              key={action}
              type="button"
              disabled={busy}
              onClick={() => ask({
                title: `Set Survival to ${label}?`,
                message: `${label} will be applied in the Survival world. The Lobby and Arena will be unaffected. A short Action Bar announcement will be sent.`,
                confirmLabel: `Set ${label}`,
                run: () => setWeather(action),
              })}
            >
              {icon} {busyAction === `weather-${action}` ? "Applying…" : label}
            </button>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div>
            <div className="eyebrow" style={{ color: "#fca5a5" }}>Damage-based rewards</div>
            <h2 style={{ display: "flex", gap: 8, alignItems: "center" }}><Swords size={20} /> Boss Spawn — Arena</h2>
            <p className="muted small" style={{ margin: 0 }}>Bosses spawn in the sealed Arena; the Lobby stays safe. Rewards are based on damage percentage, not the final hit.</p>
          </div>
          <button
            type="button"
            className="btn-danger"
            disabled={busy}
            onClick={() => ask({
              title: "Clear all tagged bosses?",
              message: "Tagged Arena bosses will be removed. Admin clears pay no reward. A short Action Bar announcement will be sent.",
              confirmLabel: "Boss Clear",
              danger: true,
              run: clearBosses,
            })}
          >
            <Trash2 size={15} /> {busyAction === "boss-clear" ? "Clearing…" : "Boss Clear"}
          </button>
        </div>
        <div className="boss-grid">
          {BOSSES.map((boss) => (
            <article className="boss-card" key={boss.action}>
              <div className="boss-icon">{boss.icon}</div>
              <h4>{boss.name}</h4>
              <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
                <span className="badge badge-amber">{boss.pool}</span>
                <span className="badge">{boss.health}</span>
              </div>
              <p className="muted small" style={{ marginTop: 12 }}>{boss.description}</p>
              <div className="spacer" />
              <button
                type="button"
                className="btn-primary"
                disabled={busy}
                onClick={() => ask({
                  title: `Spawn ${boss.name}?`,
                  message: `${boss.name} will spawn in the sealed Arena. Pool: ${boss.pool}. A short screen announcement will be sent, and rewards will be split by damage percentage.`,
                  confirmLabel: `Spawn ${boss.name}`,
                  danger: true,
                  run: () => spawnBoss(boss.action),
                })}
              >
                {busyAction === `boss-${boss.action}` ? "Spawning…" : `Spawn ${boss.name}`}
              </button>
            </article>
          ))}
        </div>
      </section>

      <ConfirmModal
        open={pending !== null}
        title={pending?.title ?? ""}
        message={pending?.message ?? ""}
        confirmLabel={pending?.confirmLabel ?? "Confirm"}
        danger={pending?.danger ?? false}
        busy={busy}
        onConfirm={() => {
          const event = pending;
          setPending(null);
          if (event) void event.run();
        }}
        onCancel={() => setPending(null)}
      />
    </>
  );
}

export function AnnouncementSummaryCard() {
  const [history, setHistory] = useState<AnnouncementHistoryItem[]>([]);
  useEffect(() => setHistory(loadHistory()), []);
  const latest = history[0];
  const colour = latest ? COLOURS.find((item) => item.value === latest.colour) : null;
  return (
    <section className="card summary-card" style={{ marginBottom: 0 }}>
      <div className="card-head">
        <div>
          <div className="eyebrow">Broadcast</div>
          <h2 style={{ display: "flex", gap: 8, alignItems: "center" }}><Megaphone size={19} /> Announcements</h2>
        </div>
        <span className="badge badge-violet">CONTROL CENTER</span>
      </div>
      {latest ? (
        <>
          <strong style={{ fontSize: 18, overflowWrap: "anywhere" }}>{latest.title}</strong>
          {latest.subtitle ? <div className="muted small">{latest.subtitle}</div> : null}
          <div className="small muted" style={{ marginTop: 10, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span className="announcement-swatch" style={{ background: colour?.css ?? "#fff" }} /> {colour?.label ?? latest.colour}
            <span>· {latest.style === "title" ? (latest.size === "large" ? "Large Title" : "Small Title") : "Action Bar"}</span>
            <span>· {new Date(latest.sentAt).toLocaleString()}</span>
          </div>
        </>
      ) : (
        <p className="muted">No announcement has been sent from this browser yet. Open the composer to preview and send your first broadcast.</p>
      )}
      <div className="spacer" />
      <Link href="/announcements" className="btn-primary" style={{ display: "inline-flex", alignItems: "center", gap: 7, alignSelf: "flex-start", padding: "9px 16px", borderRadius: 8, textDecoration: "none" }}>
        <Megaphone size={15} /> Create Announcement
      </Link>
    </section>
  );
}

export function AdminEventSummaryCard() {
  const { data } = useData();
  const online = (data?.players ?? []).filter((player) => player.online).length;
  return (
    <section className="card summary-card event-hero" style={{ marginBottom: 0 }}>
      <div className="card-head">
        <div>
          <div className="eyebrow" style={{ color: "#fca5a5" }}>High impact</div>
          <h2 style={{ display: "flex", gap: 8, alignItems: "center" }}><Swords size={19} /> Admin Abuse Events</h2>
        </div>
        <span className="badge badge-red">{online} ONLINE</span>
      </div>
      <p className="muted">Give All Money, Fireworks, Survival Weather and damage-reward Boss Spawns live in a separate control center — never mixed with normal player management.</p>
      <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
        <span className="badge">Money</span><span className="badge">Fireworks</span><span className="badge">Weather</span><span className="badge">Bosses</span>
      </div>
      <div className="spacer" />
      <Link href="/admin-events" className="btn-danger" style={{ display: "inline-flex", alignItems: "center", gap: 7, alignSelf: "flex-start", padding: "9px 16px", borderRadius: 8, textDecoration: "none", fontWeight: 700 }}>
        <Swords size={15} /> Open Event Control Center
      </Link>
    </section>
  );
}

/** Backwards-compatible export for any older import path. */
export function AnnouncementCard() {
  return <AnnouncementCenter />;
}
