import type { Metadata } from "next";
import Link from "next/link";
import { requireClient } from "@/portal/server/auth/session";
import { listOwnRequests } from "@/portal/server/support/service";
import { supportCategoryLabel, supportStatusLabel, supportStatusTone } from "@/portal/server/deliverables/types";
import { EmptyState, StatusBadge, formatDate } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Support" };

export default async function PortalSupport() {
  const me = await requireClient();
  const rows = await listOwnRequests(me);
  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Help</p>
          <h1 className="mt-2 text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold">Support</h1>
          <p className="mt-2 text-slate">Questions, issues or anything you need from us. We reply here and by email.</p>
        </div>
        <Link href="/portal/support/new" className="btn btn-orange">New request</Link>
      </div>
      {rows.length ? (
        <ul className="mt-8 grid gap-3">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/portal/support/${r.id}`} className="card grid gap-3 p-5 transition-transform duration-300 hover:-translate-y-0.5 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-6">
                <span className="min-w-0">
                  <span className="block text-xs font-bold uppercase tracking-wider text-slate">{r.reference} · {supportCategoryLabel[r.category]}</span>
                  <span className="mt-1 block break-words text-lg font-semibold">{r.subject}</span>
                  <span className="block text-sm text-slate">{r.project ? `${r.project.name} · ` : ""}last message {formatDate(r.lastMessageAt, true)}</span>
                </span>
                <span className="sm:justify-self-end">{r.status === "WAITING_ON_CLIENT" ? <span className="badge bg-orange text-white">Reply</span> : <StatusBadge status={supportStatusTone[r.status]!} label={supportStatusLabel[r.status]} />}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <div className="card mt-8"><EmptyState title="No requests yet" body="Ask a question about your project, report something that is not working, or ask for clarification. You can attach files." action={<Link href="/portal/support/new" className="btn btn-dark">New request</Link>} /></div>}
    </>
  );
}
