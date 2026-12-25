import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/portal/server/auth/session";
import { getRetainerForAdmin, retainerFormOptions } from "@/portal/server/retainers/service";
import { AppError } from "@/portal/server/errors";
import { formatMoney, moneyInput } from "@/portal/server/money";
import { dateInput } from "@/portal/server/validation";
import { frequencyLabel, retainerServiceLabel, retainerStatusLabel, retainerStatusTone } from "@/portal/server/deliverables/types";
import { invoiceState, invoiceStateLabel, invoiceStateTone } from "@/portal/server/billing/types";
import { Stat, StatusBadge, formatDate } from "@/portal/components/ui";
import { OpButton, Reveal, SimpleForm } from "@/portal/components/delivery/Forms";
import { cancelRetainerAction, renewAction, retainerOpAction, updateRetainerAction, usageAction } from "../actions";
import { retainerFields } from "../RetainerFields";

export const metadata: Metadata = { title: "Retainer" };
const DAY = 86_400_000;

const DONE: Record<string, string> = { activate: "Started. Each period's invoice is drafted on its start date for you to check and issue.", pause: "Paused. No invoices are drafted while paused.", resume: "Resumed. Billing continues from the next period.", cancel: "Cancelled. It will not be billed again." };

export default async function RetainerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; done?: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const { created, done } = await searchParams;
  let data;
  try { data = await getRetainerForAdmin(admin, id); } catch (e) { if (e instanceof AppError && e.code === "NOT_FOUND") notFound(); throw e; }
  const { r, period, used, today } = data;
  const running = r.status === "ACTIVE" || r.status === "PAUSED";
  const ended = r.status === "CANCELLED" || r.status === "EXPIRED";
  const options = ended ? null : await retainerFormOptions(admin, r.clientId);
  const todayStr = dateInput(today);

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/admin/retainers" className="hover:text-ink">Retainers</Link> <span aria-hidden>/</span> {r.reference}</nav>
      {done && DONE[done] ? <p role="status" className="alert alert-success mb-5">{DONE[done]}</p> : null}
      {created ? <p role="status" className="alert alert-success mb-5">Draft {r.reference} created. Start it when the client has agreed to it.</p> : null}
      <header className="card-dark p-7 md:p-10">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <p className="eyebrow">{r.reference} · {retainerServiceLabel[r.service] ?? r.service}</p>
            <h1 className="mt-2 break-words text-[clamp(2rem,4vw,3.1rem)] font-semibold leading-[1.02]">{r.title}</h1>
            <p className="mt-3 text-mist"><Link href={`/admin/clients/${r.client.id}`} className="font-semibold text-white hover:text-orange">{r.client.companyName}</Link>{r.project ? ` · ${r.project.name}` : ""}</p>
          </div>
          <div className="grid gap-2 md:justify-items-end">
            <StatusBadge status={retainerStatusTone[r.status]!} label={retainerStatusLabel[r.status]} />
            <p className="text-lg font-semibold">{formatMoney(r.amountMinor, r.currency)} <span className="text-sm font-normal text-mist">{frequencyLabel[r.frequency]!.toLowerCase()}, before tax</span></p>
          </div>
        </div>
      </header>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Next invoice" value={r.status === "ACTIVE" && r.nextBillingOn ? formatDate(r.nextBillingOn) : r.status === "DRAFT" ? `${formatDate(r.startDate)} once started` : "None"} />
        <Stat label="This period" value={period ? `${used}${r.unitsIncluded ? ` of ${r.unitsIncluded}` : ""} ${r.unitLabel ?? "used"}` : "Not started"} note={period ? `${formatDate(period.periodStart)} to ${formatDate(new Date(period.periodEnd.getTime() - DAY))}` : undefined} />
        <Stat label="Runs" value={r.endDate ? `Until ${formatDate(r.endDate)}` : "Until cancelled"} note={`Started ${formatDate(r.startDate)}`} />
      </div>
      {r.unitsIncluded && used > r.unitsIncluded ? <p role="note" className="alert mt-5 bg-[#fff8e1] text-[#8a6100]">This period is over its included {r.unitLabel}. Extra work needs the client&apos;s agreement: send a change request or agree a separate invoice.</p> : null}

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="grid min-w-0 content-start gap-6">
          <section className="card p-6 md:p-8" aria-labelledby="us-h">
            <h2 id="us-h" className="text-xl font-semibold">Work delivered</h2>
            {running ? (
              <div className="mt-4">
                <SimpleForm idPrefix="us" action={usageAction.bind(null, r.id)} submit="Record" tone="btn-dark" columns={2}
                  fields={[
                    { name: "description", label: "What was delivered", maxLength: 300, required: true, wide: true, placeholder: "Reel: product launch, 30 seconds" },
                    { name: "units", label: r.unitLabel ? `Number of ${r.unitLabel}` : "Units", type: "number", value: "1", hint: "Use a minus number to correct a mistake." },
                    { name: "usedOn", label: "Date", type: "date", value: todayStr, max: todayStr },
                  ]} />
              </div>
            ) : null}
            {r.usage.length ? (
              <ul className="mt-5 grid gap-2">
                {r.usage.map((u) => <li key={u.id} className="flex items-start justify-between gap-4 rounded-2xl bg-panel p-4 text-[.95rem]"><span className="min-w-0"><span className="block font-medium">{u.description}</span><span className="text-sm text-slate">{formatDate(u.usedOn)}</span></span><span className={`shrink-0 font-semibold ${u.units < 0 ? "text-danger" : ""}`}>{u.units > 0 ? "+" : ""}{u.units}</span></li>)}
              </ul>
            ) : <p className="mt-4 text-slate">Nothing recorded yet.</p>}
          </section>

          <section className="card p-6 md:p-8" aria-labelledby="pe-h">
            <h2 id="pe-h" className="text-xl font-semibold">Billing periods</h2>
            {r.periods.length ? (
              <ul className="mt-5 grid gap-2">
                {r.periods.map((p) => {
                  const inv = p.invoice;
                  const st = inv ? invoiceState(inv, today) : null;
                  return (
                    <li key={p.id} className="flex flex-col gap-2 rounded-2xl bg-panel p-4 sm:flex-row sm:items-center sm:justify-between">
                      <span><span className="block font-semibold">{formatDate(p.periodStart)} to {formatDate(new Date(p.periodEnd.getTime() - DAY))}</span>{inv ? <Link href={`/admin/invoices/${inv.id}`} className="text-sm text-ember hover:underline">{inv.number ? `Invoice ${inv.number}` : "Draft invoice, check and issue"}</Link> : null}</span>
                      {st ? <StatusBadge status={invoiceStateTone[st]} label={invoiceStateLabel[st]} /> : null}
                    </li>
                  );
                })}
              </ul>
            ) : <p className="mt-4 text-slate">{r.status === "DRAFT" ? "Start the retainer to begin billing." : "The first invoice is drafted on the start date."}</p>}
          </section>

          {r.scope ? <section className="card p-6 md:p-8"><h2 className="text-xl font-semibold">What is included</h2><p className="mt-3 whitespace-pre-wrap">{r.scope}</p></section> : null}
        </div>

        <aside className="grid content-start gap-6">
          <section className="card p-6">
            <h2 className="text-lg font-semibold">Actions</h2>
            <div className="mt-4 grid gap-3">
              {r.status === "DRAFT" ? <OpButton action={retainerOpAction.bind(null, r.id, "activate")} tone="btn-orange" label="Start retainer" confirmText="Start this retainer? The client is told, and an invoice draft is created each period for you to check and issue." /> : null}
              {r.status === "ACTIVE" ? <OpButton action={retainerOpAction.bind(null, r.id, "pause")} label="Pause billing" confirmText="Pause? No invoices are drafted while it is paused." /> : null}
              {r.status === "PAUSED" ? <OpButton action={retainerOpAction.bind(null, r.id, "resume")} tone="btn-dark" label="Resume" /> : null}
              {running ? <Reveal label="Renew or change end date"><SimpleForm idPrefix="rn" action={renewAction.bind(null, r.id)} submit="Renew" fields={[{ name: "endDate", label: "New end date", type: "date", value: r.endDate ? dateInput(new Date(r.endDate.getTime() + 365 * DAY)) : "", hint: "Leave empty to run until cancelled." }]} /></Reveal> : null}
              {!ended ? <Reveal label="Cancel retainer"><SimpleForm idPrefix="cx" action={cancelRetainerAction.bind(null, r.id)} submit="Cancel retainer" tone="btn-danger" confirmText="Cancel this retainer? It cannot restart; you would create a new one." fields={[{ name: "reason", label: "Reason, for the record", type: "textarea", maxLength: 500, rows: 2, required: true }]} /></Reveal> : null}
              {r.status === "DRAFT" ? <OpButton action={retainerOpAction.bind(null, r.id, "delete")} label="Delete draft" confirmText="Delete this draft retainer?" /> : null}
              {ended ? <p className="text-sm text-slate">{r.status === "CANCELLED" ? `Cancelled ${r.cancelledAt ? formatDate(r.cancelledAt) : ""}${r.cancelReason ? `: ${r.cancelReason}` : ""}` : "Ended on its end date."}</p> : null}
            </div>
          </section>
          {options ? (
            <section className="card p-6">
              <h2 className="text-lg font-semibold">Details</h2>
              {r.agreement ? <p className="mt-3 text-sm">Agreement: <Link href={`/admin/documents/${r.agreement.id}`} className="font-semibold text-ember hover:underline">{r.agreement.title}</Link></p> : null}
              {r.internalNotes ? <p className="mt-3 whitespace-pre-wrap rounded-2xl bg-[#fff8f3] p-4 text-sm">{r.internalNotes}</p> : null}
              <div className="mt-4">
                <Reveal label="Edit">
                  <SimpleForm idPrefix="er" action={updateRetainerAction.bind(null, r.id)} submit="Save"
                    fields={[{ name: "version", label: "", type: "hidden", value: String(r.version) }, ...retainerFields({ title: r.title, service: r.service, projectId: r.projectId ?? "", scope: r.scope ?? "", unitsIncluded: r.unitsIncluded ? String(r.unitsIncluded) : "", unitLabel: r.unitLabel ?? "", amount: moneyInput(r.amountMinor), frequency: r.frequency, startDate: dateInput(r.startDate), endDate: dateInput(r.endDate), agreementDocumentId: r.agreementDocumentId ?? "", internalNotes: r.internalNotes ?? "" }, { ...options, started: r.status !== "DRAFT" })]} />
                </Reveal>
              </div>
            </section>
          ) : null}
        </aside>
      </div>
    </>
  );
}
