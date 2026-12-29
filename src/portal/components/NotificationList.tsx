import Link from "next/link";
import { EmptyState, formatDate } from "@/portal/components/ui";
import { SubmitButton } from "@/portal/components/forms";
import { notificationAction } from "@/app/(portal)/notification-actions";

type N = { id: string; title: string; body: string | null; href: string | null; readAt: Date | null; dismissedAt: Date | null; resolvedAt: Date | null; createdAt: Date };

/** Notifications with their state: unread, read, resolved (the thing was dealt with) or dismissed. */
export function NotificationList({ items, base, empty, dismissedView }: { items: N[]; base: string; empty: string; dismissedView: boolean }) {
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Show">
        <Link href={base} role="tab" aria-selected={!dismissedView} className={`btn btn-sm ${!dismissedView ? "btn-dark" : "btn-light"}`}>Current</Link>
        <Link href={`${base}?view=dismissed`} role="tab" aria-selected={dismissedView} className={`btn btn-sm ${dismissedView ? "btn-dark" : "btn-light"}`}>Dismissed</Link>
      </div>
      <div className="card overflow-hidden">
        {items.length ? (
          <ul className="divide-y divide-line">
            {items.map((n) => (
              <li key={n.id} className={`flex flex-wrap items-center justify-between gap-3 px-6 py-4 ${n.readAt || n.resolvedAt ? "" : "bg-[#fff8f3]"}`}>
                <div className="flex min-w-0 items-start gap-3">
                  <span aria-hidden className={`mt-2 h-2 w-2 shrink-0 rounded-full ${n.readAt || n.resolvedAt ? "bg-mist" : "bg-orange"}`} />
                  <div className="min-w-0">
                    {n.href ? <Link href={n.href} className="font-semibold hover:text-ember">{n.title}</Link> : <p className="font-semibold">{n.title}</p>}
                    {n.body ? <p className="text-sm text-slate">{n.body}</p> : null}
                    <p className="text-xs text-slate">{formatDate(n.createdAt, true)}{n.resolvedAt ? ` · resolved ${formatDate(n.resolvedAt)}` : n.readAt ? "" : " · unread"}</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  {!dismissedView ? <form action={notificationAction.bind(null, n.id, n.readAt ? "unread" : "read")}><SubmitButton className="btn btn-light btn-sm" pendingText="Saving">{n.readAt ? "Mark unread" : "Mark read"}</SubmitButton></form> : null}
                  <form action={notificationAction.bind(null, n.id, dismissedView ? "restore" : "dismiss")}><SubmitButton className="btn btn-light btn-sm" pendingText="Saving">{dismissedView ? "Restore" : "Dismiss"}</SubmitButton></form>
                </div>
              </li>
            ))}
          </ul>
        ) : <EmptyState title={dismissedView ? "Nothing dismissed" : "Nothing yet"} body={dismissedView ? "Dismissed notifications are kept here." : empty} />}
      </div>
    </>
  );
}
