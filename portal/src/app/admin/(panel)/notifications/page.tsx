import type { Metadata } from "next";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/server/auth/session";
import { db } from "@/server/db";
import { EmptyState, PageHead, formatDate } from "@/components/ui";
import { SubmitButton } from "@/components/forms";

export const metadata: Metadata = { title: "Notifications" };

async function markAllRead() {
  "use server";
  const admin = await requireAdmin();
  await db.notification.updateMany({ where: { userId: admin.userId, readAt: null }, data: { readAt: new Date() } });
  revalidatePath("/admin", "layout");
}

export default async function NotificationsPage() {
  const admin = await requireAdmin();
  const items = await db.notification.findMany({ where: { userId: admin.userId }, orderBy: { createdAt: "desc" }, take: 50 });
  const unread = items.filter((n) => !n.readAt).length;
  return (
    <>
      <PageHead eyebrow="Notifications" title="Notifications" intro={unread ? `${unread} unread` : "You are all caught up."}
        actions={unread ? <form action={markAllRead}><SubmitButton className="btn btn-light" pendingText="Updating">Mark all as read</SubmitButton></form> : null} />
      <div className="card overflow-hidden">
        {items.length ? (
          <ul className="divide-y divide-line">
            {items.map((n) => (
              <li key={n.id} className={`flex flex-wrap items-center justify-between gap-3 px-6 py-4 ${n.readAt ? "" : "bg-[#fff8f3]"}`}>
                <div className="flex items-start gap-3">
                  <span aria-hidden className={`mt-2 h-2 w-2 shrink-0 rounded-full ${n.readAt ? "bg-mist" : "bg-orange"}`} />
                  <div>{n.href ? <Link href={n.href} className="font-semibold hover:text-ember">{n.title}</Link> : <p className="font-semibold">{n.title}</p>}{n.body ? <p className="text-sm text-slate">{n.body}</p> : null}</div>
                </div>
                <span className="text-sm text-slate">{formatDate(n.createdAt, true)}</span>
              </li>
            ))}
          </ul>
        ) : <EmptyState title="Nothing yet" body="You will be notified here when a client activates their portal, and later about approvals, payments and requests." />}
      </div>
    </>
  );
}
