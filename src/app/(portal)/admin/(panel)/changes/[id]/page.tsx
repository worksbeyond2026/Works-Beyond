import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/portal/server/auth/session";
import { getChangeForAdmin, type ChangeSnapshot } from "@/portal/server/deliverables/changes";
import { AppError } from "@/portal/server/errors";
import { formatMoney, moneyInput } from "@/portal/server/money";
import { changeStatusLabel, changeStatusTone } from "@/portal/server/deliverables/types";
import { StatusBadge, formatDate } from "@/portal/components/ui";
import { OpButton, SimpleForm } from "@/portal/components/delivery/Forms";
import { changeOpAction, updateChangeAction } from "../../deliverables/actions";
import { SendByLink } from "@/portal/components/SendByLink";

export const metadata: Metadata = { title: "Change request" };

const DONE: Record<string, string> = { send: "Sent. The client has been emailed and can approve or decline it in the portal.", withdraw: "Withdrawn. The client has been told." };

export default async function ChangePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; done?: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const { created, done } = await searchParams;
  let c;
  try { c = await getChangeForAdmin(admin, id); } catch (e) { if (e instanceof AppError && e.code === "NOT_FOUND") notFound(); throw e; }
  const snap = c.snapshot as unknown as ChangeSnapshot | null;
  const pdf = c.document?.versions[0];

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/admin/deliverables?view=requests" className="hover:text-ink">Change requests</Link> <span aria-hidden>/</span> {c.reference}</nav>
      {done && DONE[done] ? <p role="status" className="alert alert-success mb-5">{DONE[done]}</p> : null}
      {created ? <p role="status" className="alert alert-success mb-5">Draft {c.reference} created. Check the wording and price, then send it to the client for approval.</p> : null}
      <header className="card-dark p-7 md:p-10">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <p className="eyebrow">{c.reference} · change request</p>
            <h1 className="mt-2 break-words text-[clamp(2rem,4vw,3.1rem)] font-semibold leading-[1.02]">{c.title}</h1>
            <p className="mt-3 text-mist"><Link href={`/admin/clients/${c.client.id}`} className="font-semibold text-white hover:text-orange">{c.client.companyName}</Link> · <Link href={`/admin/projects/${c.project.id}`} className="hover:text-orange">{c.project.name}</Link>{c.deliverable ? <> · <Link href={`/admin/deliverables/${c.deliverable.id}`} className="hover:text-orange">{c.deliverable.reference}</Link></> : null}</p>
            {c.status === "SENT" ? <SendByLink clientId={c.client.id} purpose="CHANGE" id={c.id} /> : null}
          </div>
          <div className="grid gap-2 md:justify-items-end">
            <StatusBadge status={changeStatusTone[c.status]!} label={changeStatusLabel[c.status]} />
            <p className="text-lg font-semibold">{snap ? formatMoney(BigInt(snap.totalMinor), c.currency) : `${formatMoney(c.amountMinor, c.currency)} before tax`}</p>
          </div>
        </div>
      </header>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="grid min-w-0 content-start gap-6">
          {c.status === "DRAFT" ? (
            <section className="card p-6 md:p-8">
              <h2 className="text-xl font-semibold">Draft</h2>
              <p className="mt-1 text-slate">The client sees nothing until you send it. Once sent it is frozen; to change it, withdraw it and send a new one.</p>
              <div className="mt-5">
                <SimpleForm idPrefix="cr" action={updateChangeAction.bind(null, c.id)} submit="Save draft" columns={2}
                  fields={[
                    { name: "version", label: "", type: "hidden", value: String(c.version) },
                    { name: "title", label: "Title", value: c.title, maxLength: 200, required: true, wide: true },
                    { name: "description", label: "What changes", type: "textarea", value: c.description, maxLength: 6000, rows: 6, required: true },
                    { name: "reason", label: "Why", type: "textarea", value: c.reason ?? "", maxLength: 2000, rows: 3, hint: "Optional. For example: requested after the design was approved." },
                    { name: "amount", label: "Price before tax (₹)", type: "number", value: moneyInput(c.amountMinor), hint: "GST is added from your settings when it is sent." },
                    { name: "extraDays", label: "Timeline change (days)", type: "number", value: c.extraDays ? String(c.extraDays) : "", hint: "Days added to the project's due date. Use a minus sign to bring it forward." },
                    { name: "deliverableId", label: "Related deliverable", type: "select", value: c.deliverable?.id ?? "", options: [["", "None"], ...c.project.deliverables.map((d) => [d.id, `${d.reference} ${d.title}`] as const)], wide: true },
                  ]} />
              </div>
            </section>
          ) : snap ? (
            <section className="card p-6 md:p-8">
              <h2 className="text-xl font-semibold">As sent on {formatDate(snap.sentOn)}</h2>
              <p className="mt-4 whitespace-pre-wrap">{snap.description}</p>
              {snap.reason ? <p className="mt-4 whitespace-pre-wrap text-slate">{snap.reason}</p> : null}
              <dl className="mt-6 grid gap-2 rounded-2xl bg-panel p-5 text-[.95rem]">
                <div className="flex justify-between gap-4"><dt>Additional work</dt><dd>{formatMoney(BigInt(snap.amountMinor), snap.currency)}</dd></div>
                {snap.tax.map((t) => <div key={t.label} className="flex justify-between gap-4"><dt>{t.label}</dt><dd>{formatMoney(BigInt(t.amountMinor), snap.currency)}</dd></div>)}
                <div className="flex justify-between gap-4 border-t border-line pt-2 font-semibold"><dt>Total</dt><dd>{formatMoney(BigInt(snap.totalMinor), snap.currency)}</dd></div>
                <div className="flex justify-between gap-4 text-slate"><dt>Timeline</dt><dd>{snap.extraDays ? `${snap.extraDays > 0 ? "+" : ""}${snap.extraDays} days${snap.project.newDueDate ? `, due ${formatDate(snap.project.newDueDate)}` : ""}` : "No change"}</dd></div>
              </dl>
              {c.decidedAt ? <p className="mt-5 text-[.95rem]"><span className="font-semibold">{changeStatusLabel[c.status]}</span> by {c.decidedByName} on {formatDate(c.decidedAt, true)}{c.decisionNote ? `: ${c.decisionNote}` : ""}</p> : null}
            </section>
          ) : null}
        </div>

        <aside className="grid content-start gap-6">
          <section className="card p-6">
            <h2 className="text-lg font-semibold">Actions</h2>
            <div className="mt-4 grid gap-3">
              {c.status === "DRAFT" ? <OpButton action={changeOpAction.bind(null, c.id, "send")} tone="btn-orange" label="Send for approval" pendingText="Sending" confirmText="Send this change request? The client is emailed and it is frozen. Save the draft first if you edited it." /> : null}
              {c.status === "DRAFT" ? <OpButton action={changeOpAction.bind(null, c.id, "delete")} label="Delete draft" confirmText="Delete this draft change request?" /> : null}
              {c.status === "SENT" ? <OpButton action={changeOpAction.bind(null, c.id, "withdraw")} label="Withdraw" confirmText="Withdraw this change request? The client can no longer approve it." /> : null}
              {c.status === "ACCEPTED" && c.amountMinor > 0n ? (c.invoice ? <Link href={`/admin/invoices/${c.invoice.id}`} className="btn btn-dark btn-sm">Open invoice {c.invoice.number ?? "draft"}</Link> : <OpButton action={changeOpAction.bind(null, c.id, "invoice")} tone="btn-orange" label="Create invoice draft" />) : null}
              {c.status === "ACCEPTED" ? <p className="text-sm text-slate">The project budget and due date were updated when the client approved.</p> : null}
              {pdf ? <a href={`/api/documents/${pdf.id}/pdf`} className="btn btn-light btn-sm">Download PDF</a> : null}
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}
