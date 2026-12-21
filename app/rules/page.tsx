// Server Rules — exact 10 rules from lib/rules.ts, shared with the
// public landing page and in-game /rules.
"use client";

import { BookOpenCheck, MessageCircle } from "lucide-react";
import { PageHead, RequireAuth } from "@/components/ui";
import { SERVER_RULES } from "@/lib/rules";

export default function RulesPage() {
  return (
    <RequireAuth>
      <PageHead
        title="Server Rules"
        sub="Play fair, be kind, and keep Nexora fun for everyone. You can also type /rules in game to see these rules."
        actions={<span className="badge badge-violet">10 RULES</span>}
      />
      <div className="rules-grid">
        {SERVER_RULES.map((rule, index) => (
          <article key={rule.title} className="card rule-card" style={{ marginBottom: 0 }}>
            <div className="rule-num">{index + 1}</div>
            <div>
              <h2>{rule.title}</h2>
              <p>{rule.text}</p>
            </div>
          </article>
        ))}
      </div>
      <div className="banner info mt" style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
        <BookOpenCheck size={19} style={{ flexShrink: 0, marginTop: 2 }} />
        <span>
          Breaking the rules may result in a mute, kick or ban. Staff decisions are final — to appeal, contact us on{" "}
          <a href="https://discord.gg/MjNAgXJQA" target="_blank" rel="noreferrer"><MessageCircle size={14} style={{ verticalAlign: "-2px" }} /> Discord</a> .
        </span>
      </div>
    </RequireAuth>
  );
}
