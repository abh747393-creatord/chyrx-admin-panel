"use client";

import { PageHead, RequireAuth } from "@/components/ui";
import { AdminEventCenter } from "@/components/announcement-card";

export default function AdminEventsPage() {
  return (
    <RequireAuth adminOnly>
      <PageHead
        title="Admin Abuse Event Control Center"
        sub="High-impact live events are isolated here from normal player management. Every action asks for confirmation and reports the real relay result."
        actions={<span className="badge badge-red">HIGH IMPACT</span>}
      />
      <AdminEventCenter />
    </RequireAuth>
  );
}
