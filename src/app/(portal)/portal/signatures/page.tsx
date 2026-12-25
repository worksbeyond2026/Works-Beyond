import type { Metadata } from "next";
import Link from "next/link";
import { requireClient } from "@/portal/server/auth/session";
import { listOwnSignatures } from "@/portal/server/signatures/service";
import { documentTypeLabel, type DocumentTypeValue } from "@/portal/server/documents/types";
import { EmptyState, StatusBadge, formatDate } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Signatures" };
const label: Record<string, string> = { PENDING: "Waiting", COMPLETED: "Signed", DECLINED: "Declined", CANCELLED: "Cancelled" };

export default async function PortalSignatures() {
  const me = await requireClient();
  const rows = await listOwnSignatures(me);
  const waiting = rows.filter((r) => r.status === "PENDING" && r.request.status === "PENDING");
  return (
    <>
      <p className="eyebrow">Signatures</p>
      <h1 className="mt-2 text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold">Documents to sign</h1>
      <p className="mt-2 text-slate">{waiting.length ? `${waiting.length} waiting for your signature.` : "Nothing is waiting for your signature."}</p>
      {rows.length ? (
        <ul className="mt-8 grid gap-3">
          {rows.map((r) => {
            const mine = r.status === "PENDING" && r.request.status === "PENDING";
            return (
              <li key={r.id}>
                <Link href={`/portal/signatures/${r.request.id}`} className="card grid gap-3 p-5 transition-transform duration-300 hover:-translate-y-0.5 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-6">
                  <span className="min-w-0">
                    <span className="block text-xs font-bold uppercase tracking-wider text-slate">{documentTypeLabel[r.request.document.type as DocumentTypeValue]} · {r.request.reference}</span>
                    <span className="mt-1 block break-words text-lg font-semibold">{r.request.document.title}</span>
                    <span className="block text-sm text-slate">{r.request.completedAt ? `Signed by everyone on ${formatDate(r.request.completedAt)}` : `Sent ${formatDate(r.request.createdAt)}${r.request.dueDate ? `, please sign by ${formatDate(r.request.dueDate)}` : ""}`}</span>
                  </span>
                  <span className="sm:justify-self-end">{mine ? <span className="badge bg-orange text-white">Sign now</span> : <StatusBadge status={r.request.status === "COMPLETED" ? "ACCEPTED" : r.request.status === "PENDING" ? "SENT" : "ARCHIVED"} label={r.request.status === "PENDING" && r.status === "SIGNED" ? "You signed" : label[r.request.status]} />}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="card mt-8"><EmptyState title="Nothing to sign yet" body="When we send you an agreement to sign, it appears here. You can sign on your phone, tablet or computer." /></div>
      )}
    </>
  );
}
