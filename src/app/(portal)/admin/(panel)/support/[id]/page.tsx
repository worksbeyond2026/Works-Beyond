import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/portal/server/auth/session";
import { getRequestForAdmin } from "@/portal/server/support/service";
import { uploadLimit } from "@/portal/server/files/service";
import { AppError } from "@/portal/server/errors";
import { supportCategoryLabel, supportStatusAdminLabel, supportStatusTone } from "@/portal/server/deliverables/types";
import { StatusBadge } from "@/portal/components/ui";
import { SimpleForm } from "@/portal/components/delivery/Forms";
import { FileUploader } from "@/portal/components/delivery/FileUploader";
import { Thread } from "@/portal/components/delivery/Thread";
import { adminReplyAction, recordSupportReplyAction, supportStatusAction } from "../actions";

export const metadata: Metadata = { title: "Support request" };

export default async function SupportRequestPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ recorded?: string }> }) {
  const admin = await requireAdmin();
  const [{ id }, { recorded }] = await Promise.all([params, searchParams]);
  let r;
  try { r = await getRequestForAdmin(admin, id); } catch (e) { if (e instanceof AppError && e.code === "NOT_FOUND") notFound(); throw e; }
  const closed = r.status === "CLOSED";
  const maxMb = Math.round(uploadLimit("support") / 1024 / 1024);
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/admin/support" className="hover:text-ink">Support</Link> <span aria-hidden>/</span> {r.reference}</nav>
      {recorded ? <p role="status" className="alert alert-success mb-5">Recorded from WhatsApp. Reply to the client on WhatsApp, and keep this request up to date.</p> : null}
      <header className="card-dark p-7 md:p-10">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <p className="eyebrow">{r.reference} · {supportCategoryLabel[r.category]}</p>
            <h1 className="mt-2 break-words text-[clamp(1.8rem,3.6vw,2.8rem)] font-semibold leading-[1.05]">{r.subject}</h1>
            <p className="mt-3 text-mist"><Link href={`/admin/clients/${r.client.id}`} className="font-semibold text-white hover:text-orange">{r.client.companyName}</Link>{r.project ? <> · <Link href={`/admin/projects/${r.project.id}`} className="hover:text-orange">{r.project.name}</Link></> : null}</p>
          </div>
          <StatusBadge status={supportStatusTone[r.status]!} label={supportStatusAdminLabel[r.status]} />
        </div>
      </header>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_22rem]">
        <section className="card min-w-0 p-6 md:p-8" aria-labelledby="th-h">
          <h2 id="th-h" className="text-xl font-semibold">Conversation</h2>
          <Thread messages={r.messages} viewer="ADMIN" />
          {!closed ? (
            <div className="mt-6 border-t border-line pt-6">
              <SimpleForm idPrefix="rp" action={adminReplyAction.bind(null, r.id)} submit="Send reply" tone="btn-orange" pendingText="Sending"
                fields={[
                  { name: "body", label: "Reply", type: "textarea", maxLength: 8000, rows: 5, required: true },
                  { name: "status", label: "After sending", type: "select", value: "WAITING_ON_CLIENT", options: [["WAITING_ON_CLIENT", "Waiting on the client"], ["OPEN", "Keep open"], ["RESOLVED", "Mark resolved"]] },
                ]}
                extra={<FileUploader purpose="support" targetId={r.id} maxMb={maxMb} mode="attach" label="Attach files" />} />
            </div>
          ) : <p className="mt-6 text-slate">This request is closed. Record a new one if the client writes again.</p>}
          {!closed ? (
            <details className="mt-6 rounded-2xl bg-panel p-5">
              <summary className="cursor-pointer font-semibold">The client replied on WhatsApp</summary>
              <div className="mt-4">
                <SimpleForm idPrefix="wr" action={recordSupportReplyAction.bind(null, r.id)} submit="Record reply" tone="btn-dark" pendingText="Recording"
                  fields={[{ name: "body", label: "What they said", type: "textarea", maxLength: 8000, rows: 4, required: true }]} />
              </div>
            </details>
          ) : null}
        </section>
        <aside className="grid content-start gap-6">
          <section className="card p-6">
            <h2 className="text-lg font-semibold">Status and project</h2>
            <div className="mt-4">
              <SimpleForm idPrefix="st" action={supportStatusAction.bind(null, r.id)} submit="Update" tone="btn-light"
                fields={[
                  { name: "status", label: "Status", type: "select", value: r.status, options: closed ? [["CLOSED", "Closed"]] : [["OPEN", "Open"], ["WAITING_ON_CLIENT", "Waiting on client"], ["RESOLVED", "Resolved"], ["CLOSED", "Closed"]] },
                  { name: "projectId", label: "Project", type: "select", value: r.project?.id ?? "", options: [["", "Not linked"], ...r.client.projects.map((p) => [p.id, `${p.reference} ${p.name}`] as const)] },
                ]} />
            </div>
            <p className="hint mt-3">A resolved request opens again if the client replies. Closed requests stay closed.</p>
          </section>
        </aside>
      </div>
    </>
  );
}
