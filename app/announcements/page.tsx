"use client";

import { PageHead, RequireAuth } from "@/components/ui";
import { AnnouncementCenter } from "@/components/announcement-card";

export default function AnnouncementsPage() {
  return (
    <RequireAuth adminOnly>
      <PageHead
        title="Announcement Control Center"
        sub="Compose a live Minecraft title or action-bar announcement, preview it, then broadcast it to every online player."
        actions={<span className="badge badge-red">ADMIN ONLY</span>}
      />
      <AnnouncementCenter />
    </RequireAuth>
  );
}
