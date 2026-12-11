// Server Rules — the 10 Chyrx rules, numbered. Visible to ALL signed-in
// users (admin + normal) — rules are public. Same list as the public
// landing page and the in-game /rules command.
"use client";

import { RequireAuth } from "@/components/ui";
import { SERVER_RULES } from "@/lib/rules";

export default function RulesPage() {
  return (
    <RequireAuth>
      <div className="page-head">
        <h1>Server Rules</h1>
      </div>
      <p className="muted">
        Play fair, be kind, and keep Chyrx fun for everyone. You can also type{" "}
        <code>/rules</code> in-game to see these rules.
      </p>
      <div className="card">
        <ol style={{ margin: 0, paddingLeft: 22, lineHeight: 1.9 }}>
          {SERVER_RULES.map((r) => (
            <li key={r.title} style={{ marginBottom: 10 }}>
              <strong style={{ color: "#55FFFF" }}>{r.title}</strong> — {r.text}
            </li>
          ))}
        </ol>
      </div>
      <p className="small muted mt">
        Breaking the rules can lead to a mute, kick or ban. Staff decisions are final — appeal on{" "}
        <a href="https://discord.gg/MjNAgXJQA" target="_blank" rel="noreferrer">
          Discord
        </a>
        .
      </p>
    </RequireAuth>
  );
}
