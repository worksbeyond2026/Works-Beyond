import type { Metadata } from "next";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/portal/server/auth/session";
import { db } from "@/portal/server/db";
import { PageHead } from "@/portal/components/ui";
import { SubmitButton } from "@/portal/components/forms";
import { NotificationList } from "@/portal/components/NotificationList";

export const metadata: Metadata = { title: "Notifications" };

async function markAllRead() {
  "use server";
  const admin = await requireAdmin();
  await db.notification.updateMany({ where: { userId: admin.userId, readAt: null, dismissedAt: null }, data: { readAt: new Date() } });
  revalidatePath("/admin", "layout");
}

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const admin = await requireAdmin();
  const dismissedView = (await searchParams).view === "dismissed";
  const items = await db.notification.findMany({ where: { userId: admin.userId, dismissedAt: dismissedView ? { not: null } : null }, orderBy: { createdAt: "desc" }, take: 100 });
  const unread = dismissedView ? 0 : items.filter((n) => !n.readAt).length;
  return (
    <>
      <PageHead eyebrow="Notifications" title="Notifications" intro={unread ? `${unread} unread` : "You are all caught up."}
        actions={unread ? <form action={markAllRead}><SubmitButton className="btn btn-light" pendingText="Updating">Mark all as read</SubmitButton></form> : null} />
      <NotificationList items={items} base="/admin/notifications" empty="You will be notified here about new clients, approvals, payments, requests and renewals." dismissedView={dismissedView} />
    </>
  );
}
