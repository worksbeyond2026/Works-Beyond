import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClient } from "@/portal/server/auth/session";
import { getOwnRequest } from "@/portal/server/support/service";
import { uploadLimit } from "@/portal/server/files/service";
import { AppError } from "@/portal/server/errors";
import { supportCategoryLabel, supportStatusLabel, supportStatusTone } from "@/portal/server/deliverables/types";
import { StatusBadge } from "@/portal/components/ui";
import { SimpleForm } from "@/portal/components/delivery/Forms";
import { FileUploader } from "@/portal/components/delivery/FileUploader";
import { Thread } from "@/portal/components/delivery/Thread";
import { supportReplyAction } from "../../delivery-actions";

export const metadata: Metadata = { title: "Support request" };

export default async function PortalSupportRequest({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ opened?: string }> }) {
  const me = await requireClient();
  const { id } = await params;
  const { opened } = await searchParams;
  let r;
  try { r = await getOwnRequest(me, id); } catch (e) { if (e instanceof AppError && e.code === "NOT_FOUND") notFound(); throw e; }
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/portal/support" className="hover:text-ink">Support</Link> <span aria-hidden>/</span> {r.reference}</nav>
      {opened ? <p role="status" className="alert alert-success mb-5">Request {r.reference} sent. We will reply here and by email.</p> : null}
      <header className="card-dark p-6 md:p-9">
        <p className="eyebrow">{r.reference} · {supportCategoryLabel[r.category]}{r.project ? ` · ${r.project.name}` : ""}</p>
        <h1 className="mt-2 break-words text-[clamp(1.8rem,3.4vw,2.6rem)] font-semibold leading-[1.05]">{r.subject}</h1>
        <div className="mt-4"><StatusBadge status={supportStatusTone[r.status]!} label={supportStatusLabel[r.status]} /></div>
      </header>
      <section className="card mt-6 p-6 md:p-8">
        <Thread messages={r.messages} viewer="CLIENT" />
        {r.status !== "CLOSED" ? (
          <div className="mt-6 border-t border-line pt-6">
            <SimpleForm idPrefix="rp" action={supportReplyAction.bind(null, r.id)} submit="Send reply" tone="btn-orange" pendingText="Sending"
              fields={[{ name: "body", label: r.status === "RESOLVED" ? "Still need help? Reply to open it again" : "Reply", type: "textarea", maxLength: 8000, rows: 4, required: true }]}
              extra={<FileUploader purpose="support" maxMb={Math.round(uploadLimit("support") / 1024 / 1024)} mode="attach" label="Attach files" />} />
          </div>
        ) : <p className="mt-6 text-slate">This request is closed. <Link href="/portal/support/new" className="font-semibold text-ember hover:underline">Open a new one</Link> if you need anything else.</p>}
      </section>
    </>
  );
}
