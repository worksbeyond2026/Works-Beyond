import type { Metadata } from "next";
import { requireClient } from "@/portal/server/auth/session";
import { listOwnDocuments } from "@/portal/server/documents/service";
import { documentTypeLabel } from "@/portal/server/documents/types";
import { EmptyState, formatDate } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Documents" };

export default async function PortalDocuments() {
  const me = await requireClient();
  const docs = await listOwnDocuments(me);
  return (
    <>
      <p className="eyebrow">Documents</p>
      <h1 className="mt-2 text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold">Your documents</h1>
      {docs.length ? (
        <ul className="mt-8 grid gap-3">
          {docs.map((d) => (
            <li key={d.id} className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-start gap-4">
                <span aria-hidden className="grid h-12 w-10 shrink-0 place-items-center rounded-lg bg-ink text-[.62rem] font-bold tracking-wider text-orange">PDF</span>
                <span className="min-w-0">
                  <span className="block break-words text-lg font-semibold">{d.title}</span>
                  <span className="block text-sm text-slate">{documentTypeLabel[d.type]} · {d.reference}{d.sharedAt ? ` · ${formatDate(d.sharedAt)}` : ""}{d.shared?.pageCount ? ` · ${d.shared.pageCount} page${d.shared.pageCount === 1 ? "" : "s"}` : ""}</span>
                </span>
              </div>
              {d.shared ? (
                <span className="flex shrink-0 gap-2">
                  <a href={`/api/documents/${d.shared.id}/pdf?view=1`} target="_blank" rel="noopener" className="btn btn-light btn-sm">View</a>
                  <a href={`/api/documents/${d.shared.id}/pdf`} className="btn btn-dark btn-sm">Download</a>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <div className="card mt-8"><EmptyState title="No documents yet" body="Meeting summaries, proposals and other documents we share with you will appear here, ready to download." /></div>
      )}
    </>
  );
}
