import type { Metadata } from "next";
import { revalidatePath } from "next/cache";
import { requireClient } from "@/portal/server/auth/session";
import { db } from "@/portal/server/db";

import { SubmitButton } from "@/portal/components/forms";
import { NotificationList } from "@/portal/components/NotificationList";

export const metadata: Metadata = { title: "Notifications" };

async function markAllRead() {
  "use server";
  const me = await requireClient();
  await db.notification.updateMany({ where: { userId: me.userId, readAt: null, dismissedAt: null }, data: { readAt: new Date() } });
  revalidatePath("/portal", "layout");
}

export default async function PortalNotifications({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const me = await requireClient();
  const dismissedView = (await searchParams).view === "dismissed";
  const items = await db.notification.findMany({ where: { userId: me.userId, dismissedAt: dismissedView ? { not: null } : null }, orderBy: { createdAt: "desc" }, take: 100 });
  const unread = dismissedView ? 0 : items.filter((n) => !n.readAt).length;
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="eyebrow">Notifications</p><h1 className="mt-2 text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold">Notifications</h1><p className="mt-2 text-slate">{unread ? `${unread} unread` : "You are all caught up."}</p></div>
        {unread ? <form action={markAllRead}><SubmitButton className="btn btn-light" pendingText="Updating">Mark all as read</SubmitButton></form> : null}
      </div>
      <div className="mt-8"><NotificationList items={items} base="/portal/notifications" empty="Project updates and anything that needs your attention will appear here." dismissedView={dismissedView} /></div>
    </>
  );
}
