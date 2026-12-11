// Server Rules — the 10 Chyrx rules, numbered. Visible to ALL signed-in
// users. Same exact list as the public landing page and the in-game
// /rules command (lib/rules.ts is the single source of truth — do not
// invent different rules here).
"use client";

import { PageHead, RequireAuth } from "@/components/ui";
import { SERVER_RULES } from "@/lib/rules";

export default function RulesPage() {
  return (
    <RequireAuth>
      <PageHead
        title="Server Rules"
        sub="Play fair, be kind, and keep Chyrx fun for everyone. You can also type /rules in-game to see these rules."
      />
      <div className="card">
        {SERVER_RULES.map((r, i) => (
          <div key={r.title} className="rule-row">
            <div className="rule-num">{i + 1}</div>
            <div>
              <h3>{r.title}</h3>
              <p>{r.text}</p>
            </div>
          </div>
        ))}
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
