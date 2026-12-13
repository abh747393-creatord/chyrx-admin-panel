// Announcement card — ADMIN ONLY. Sends a Roblox-admin-abuse-style big
// screen announcement to every online Minecraft player through the
// existing Supabase console_commands + VPS relay path. Commands are
// sent one at a time and each is awaited, so timing/subtitle/title/
// sound always run in the intended order.
"use client";

import { useMemo, useState } from "react";
import { Megaphone, Send, Volume2 } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useData } from "@/lib/store";
import { showToast } from "@/lib/toast";
import { isAdminRole } from "@/lib/types";
import {
  buildAnnouncementCommands,
  cleanAnnouncementText,
  type AnnouncementColour,
  type AnnouncementStyle,
} from "@/lib/announcement";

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
  const { sendConsoleCommand } = useData();
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [colour, setColour] = useState<AnnouncementColour>("gold");
  const [style, setStyle] = useState<AnnouncementStyle>("title");
  const [sound, setSound] = useState(true);
  const [busy, setBusy] = useState(false);
  const [lastSent, setLastSent] = useState<string | null>(null);

  const cleanTitle = cleanAnnouncementText(title);
  const cleanSubtitle = cleanAnnouncementText(subtitle);
  const selectedColour = COLOURS.find((c) => c.value === colour) ?? COLOURS[0];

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

  async function sendAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    if (!user || busy) return;
    if (!cleanTitle) {
      showToast("Pehle announcement ka title likho.", "warn");
      return;
    }

    const commands = buildAnnouncementCommands({
      title,
      subtitle,
      colour,
      style,
      sound,
    });

    setBusy(true);
    try {
      // Await every relay command before queueing the next one. This
      // guarantees the subtitle is set before the title appears and
      // prevents same-timestamp rows from being processed out of order.
      for (const command of commands) {
        const entry = await sendConsoleCommand(user, command);
        if (entry.status !== "done") {
          throw new Error(entry.output || "Announcement command complete nahi hua.");
        }
      }
      setLastSent(new Date().toLocaleTimeString());
      showToast(
        demoMode
          ? "Demo mode — announcement simulate ho gaya, live server par nahi gaya."
          : "Announcement bhej diya — sab online players ki screen par show ho gaya hoga.",
        demoMode ? "warn" : "success",
      );
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Announcement bhejne mein masla ho gaya.",
        "warn",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card announcement-card">
      <div className="announcement-head">
        <div>
          <h2 style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <Megaphone size={19} /> Announcement — Sab ki Screen Par
          </h2>
          <p className="muted small" style={{ margin: 0 }}>
            Message likho aur bhejo — sab online players ki screen par bada show hoga.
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
            {busy ? "Bhej raha hai…" : "Sab ki Screen Par Bhejo"}
          </button>
          {lastSent && <span className="muted small">Last announcement: {lastSent}</span>}
        </div>
      </form>
    </div>
  );
}
