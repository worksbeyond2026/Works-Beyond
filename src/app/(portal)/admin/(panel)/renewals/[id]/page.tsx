import type { Metadata } from "next";
import Link from "next/link";
import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/portal/server/auth/session";
import { db } from "@/portal/server/db";
import { AppError } from "@/portal/server/errors";
import { getRenewal } from "@/portal/server/care/renewals";
import { autoRenewLabel, renewalCategoryLabel, renewalStatusLabel, renewalStatusTone, responsibilityLabel } from "@/portal/server/care/types";
import { formatMoney, moneyInput } from "@/portal/server/money";
import { dateInput } from "@/portal/server/validation";
import { StatusBadge, formatDate } from "@/portal/components/ui";
import { OpButton, Reveal, SimpleForm } from "@/portal/components/delivery/Forms";
import { MessagePanel } from "@/portal/components/care/MessagePanel";
import { CommHistory } from "@/portal/components/care/CommHistory";
import { closeRenewalAction, confirmRenewalAction, invoiceTermAction, renewalAmountAction, renewalInvoiceAction } from "../../care/actions";

export const metadata: Metadata = { title: "Renewal" };
const DONE: Record<string, string> = {
  renewed: "Renewal confirmed. The service now shows the new expiry date and the next cycle is on the calendar.",
  amount: "Amount saved.", cancel: "Closed as not renewing.", lapse: "Recorded as lapsed. The service is marked expired.",
  emailed: "Email queued. Its delivery status shows under Messages.",
};
const OPEN = ["UPCOMING", "INVOICED", "PAID"];

export default async function RenewalPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const { done } = await searchParams;
  let r;
  try { r = await getRenewal(admin, id); } catch (e) { if (e instanceof AppError && e.code === "NOT_FOUND") notFound(); throw e; }
  const open = OPEN.includes(r.status);
  const what = r.service?.name ?? r.agreement?.title ?? "Renewal";
  const back = `/admin/renewals/${r.id}`;
  const pendingTerm = r.agreement ? await db.careTerm.findFirst({ where: { agreementId: r.agreement.id, status: "PENDING", startsOn: r.dueOn }, select: { id: true, invoiceId: true } }) : null;
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/admin/renewals" className="hover:text-ink">Renewals</Link> <span aria-hidden>/</span> {what}</nav>
      {done && DONE[done] ? <p role="status" className="alert alert-success mb-5">{DONE[done]}</p> : null}
      <header className="card-dark p-7 md:p-10">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <p className="eyebrow">{renewalCategoryLabel[r.category]} · {responsibilityLabel[r.responsibility]}</p>
            <h1 className="mt-2 break-words text-[clamp(2rem,4vw,3.1rem)] font-semibold leading-[1.02]">{what}</h1>
            <p className="mt-3 text-mist"><Link href={`/admin/clients/${r.client.id}`} className="font-semibold text-white hover:text-orange">{r.client.companyName}</Link> · {r.client.reference}</p>
          </div>
          <div className="grid gap-2 md:justify-items-end">
            <StatusBadge status={renewalStatusTone[r.status]!} label={renewalStatusLabel[r.status]} />
            <p className="text-lg font-semibold">{r.category === "AMC" ? "Year starts" : "Expires"} {formatDate(r.dueOn)}</p>
            {open ? <p className={`text-sm ${r.days < 0 ? "font-semibold text-orange" : "text-mist"}`}>{r.days === 0 ? "Today" : r.days > 0 ? `In ${r.days} days` : `${-r.days} days overdue`}</p> : null}
          </div>
        </div>
      </header>

      <p className="mt-6 rounded-2xl bg-panel p-5 text-[.95rem]"><span className="font-semibold">Next step: </span>{r.next}</p>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_24rem]">
        <div className="grid min-w-0 content-start gap-6">
          {open ? (
            <section className="card p-6 md:p-8" aria-labelledby="msg-h">
              <h2 id="msg-h" className="text-xl font-semibold">Remind the client</h2>
              <p className="mt-1 text-sm text-slate">Filled in from your template. Edit it before sending if you like.</p>
              <div className="mt-5"><MessagePanel target={{ renewalId: r.id }} draft={r.draft} back={back} nonce={randomUUID()} preferred={r.client.preferredChannel} /></div>
            </section>
          ) : null}
          <section className="card p-6 md:p-8" aria-labelledby="hist-h">
            <h2 id="hist-h" className="text-xl font-semibold">Messages</h2>
            <div className="mt-4"><CommHistory items={r.communications} back={back} /></div>
          </section>
          <section className="card p-6 md:p-8" aria-labelledby="rem-h">
            <h2 id="rem-h" className="text-xl font-semibold">Reminder log</h2>
            {r.reminders.length ? (
              <ul className="mt-4 grid gap-2 text-[.95rem]">{r.reminders.map((m) => <li key={m.id} className="flex justify-between gap-3 rounded-2xl bg-panel p-4"><span>{m.offsetDays < 0 ? "Overdue" : m.offsetDays === 0 ? "Due day" : `${m.offsetDays} days before`} · {m.audience === "client" ? "client emailed" : "you were alerted"}</span><span className="text-sm text-slate">{formatDate(m.createdAt, true)}</span></li>)}</ul>
            ) : <p className="mt-3 text-slate">No reminders yet. They start on the days set in care settings.</p>}
          </section>
        </div>

        <aside className="grid content-start gap-6">
          <section className="card p-6">
            <h2 className="text-lg font-semibold">Details</h2>
            <dl className="mt-4 grid gap-3 text-[.95rem]">
              {r.service ? <>
                <div><dt className="text-sm text-slate">Provider</dt><dd>{r.service.provider ?? "Not recorded"}{r.service.plan ? ` · ${r.service.plan}` : ""}</dd></div>
                <div><dt className="text-sm text-slate">Auto renew at the provider</dt><dd>{autoRenewLabel[r.service.autoRenew]}</dd></div>
                {r.service.asset ? <div><dt className="text-sm text-slate">Website</dt><dd><Link href={`/admin/care/assets/${r.service.asset.id}`} className="text-ember hover:underline">{r.service.asset.name}</Link></dd></div> : null}
                <div><dt className="text-sm text-slate">Service record</dt><dd><Link href={`/admin/care/services/${r.service.id}`} className="text-ember hover:underline">Open</Link></dd></div>
              </> : null}
              {r.agreement ? <div><dt className="text-sm text-slate">AMC</dt><dd><Link href={`/admin/care/amc/${r.agreement.id}`} className="text-ember hover:underline">{r.agreement.reference}</Link></dd></div> : null}
              <div><dt className="text-sm text-slate">Amount</dt><dd>{r.amountMinor ? formatMoney(r.amountMinor, r.currency) : "Not set"}</dd></div>
              {r.invoice ? <div><dt className="text-sm text-slate">Invoice</dt><dd><Link href={`/admin/invoices/${r.invoice.id}`} className="text-ember hover:underline">{r.invoice.number ?? "Draft, check and issue"}</Link></dd></div> : null}
              {r.completedAt ? <div><dt className="text-sm text-slate">Confirmed</dt><dd>{formatDate(r.completedAt, true)}{r.newExpiresOn ? `, new expiry ${formatDate(r.newExpiresOn)}` : ""}</dd></div> : null}
              {r.evidence ? <div><dt className="text-sm text-slate">Seen at</dt><dd>{r.evidence}</dd></div> : null}
              {r.note ? <div><dt className="text-sm text-slate">Note</dt><dd className="whitespace-pre-wrap">{r.note}</dd></div> : null}
            </dl>
          </section>

          {open ? (
            <section className="card p-6">
              <h2 className="text-lg font-semibold">Actions</h2>
              <div className="mt-4 grid gap-3">
                {r.category === "AMC" && pendingTerm && !pendingTerm.invoiceId ? <OpButton action={invoiceTermAction.bind(null, pendingTerm.id)} tone="btn-orange" label="Draft the AMC invoice" /> : null}
                {r.category !== "AMC" && r.status === "UPCOMING" && r.responsibility === "WORKS_BEYOND" ? (
                  <>
                    <Reveal label={r.amountMinor ? "Change amount" : "Set amount"} tone={r.amountMinor ? "btn-light" : "btn-dark"}><SimpleForm idPrefix="am" action={renewalAmountAction.bind(null, r.id)} submit="Save" fields={[{ name: "amount", label: "Renewal amount before tax (₹)", value: r.amountMinor ? moneyInput(r.amountMinor) : "", required: true }, { name: "version", label: "", type: "hidden", value: String(r.version) }]} /></Reveal>
                    {r.amountMinor ? (
                      <Reveal label="Draft the invoice" tone="btn-orange">
                        <SimpleForm idPrefix="iv" action={renewalInvoiceAction.bind(null, r.client.id)} submit="Draft invoice" fields={[{ name: "renewalIds", label: "", type: "hidden", value: r.id }]}
                          extra={r.others.length ? <fieldset className="grid gap-2"><legend className="label">Add other renewals for this client</legend>{r.others.map((o) => <label key={o.id} className="flex items-start gap-3 text-[.95rem]"><input type="checkbox" name="renewalIds" value={o.id} className="mt-1 h-4 w-4 accent-[var(--color-orange)]" /><span>{o.service?.name ?? o.agreement?.title} · {formatDate(o.dueOn)}{o.amountMinor ? ` · ${formatMoney(o.amountMinor, o.currency)}` : " · amount not set"}</span></label>)}</fieldset> : null} />
                      </Reveal>
                    ) : null}
                  </>
                ) : null}
                {r.service ? (
                  <Reveal label="Confirm renewed" tone={r.status === "PAID" || r.responsibility === "CLIENT" ? "btn-dark" : "btn-light"}>
                    <p className="mb-3 text-sm text-slate">Only once the provider shows the new expiry date. A payment alone does not renew anything.</p>
                    <SimpleForm idPrefix="cf" action={confirmRenewalAction.bind(null, r.id)} submit="Confirm renewal" fields={[
                      { name: "newExpiresOn", label: "New expiry date", type: "date", required: true, min: dateInput(new Date(r.dueOn.getTime() + 86_400_000)) },
                      { name: "evidence", label: "Where you saw it", required: true, maxLength: 500, placeholder: "Registrar dashboard, order 12345" },
                      { name: "version", label: "", type: "hidden", value: String(r.version) },
                    ]} />
                  </Reveal>
                ) : null}
                <Reveal label="Not renewing"><SimpleForm idPrefix="cx" action={closeRenewalAction.bind(null, r.id, "cancel")} submit="Close renewal" tone="btn-danger" fields={[{ name: "reason", label: "Reason, for the record", type: "textarea", rows: 2, required: true, maxLength: 300 }]} /></Reveal>
                {r.service && r.days < 0 ? <Reveal label="Record as lapsed"><SimpleForm idPrefix="lp" action={closeRenewalAction.bind(null, r.id, "lapse")} submit="Record lapsed" tone="btn-danger" fields={[{ name: "reason", label: "What happened", type: "textarea", rows: 2, required: true, maxLength: 300 }]} /></Reveal> : null}
              </div>
            </section>
          ) : null}
        </aside>
      </div>
    </>
  );
}
