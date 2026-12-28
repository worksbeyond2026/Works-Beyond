import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/portal/server/auth/session";
import { getOfferForAdmin, offerFormOptions, previewDraft } from "@/portal/server/offers/service";
import { offerKindLabel, offerStatusLabel, type Snapshot } from "@/portal/server/offers/types";
import { formatPercent, formatQuantity } from "@/portal/server/offers/pricing";
import { renderMarkup } from "@/portal/server/documents/markup";
import { offerMarkup } from "@/portal/server/offers/render";
import { formatMoney, moneyInput } from "@/portal/server/money";
import { AppError } from "@/portal/server/errors";
import { ACTION_LABEL, StatusBadge, formatDate } from "@/portal/components/ui";
import { replyAction, saveDraftAction, templateAction } from "../actions";
import { OfferEditor } from "./OfferEditor";
import { OfferOps, ReplyForm, TemplateForm } from "./OfferControls";
import { SendByLink } from "@/portal/components/SendByLink";

export const metadata: Metadata = { title: "Proposal or quotation" };

export default async function OfferPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; created?: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  let data;
  try {
    data = await getOfferForAdmin(admin, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const { offer: o, timeline } = data;
  const locked = o.status === "ACCEPTED" || o.status === "WITHDRAWN";
  const tab = sp.tab === "edit" && !locked ? "edit" : sp.tab === "sent" && o.versions.length ? "sent" : "preview";
  const kind = offerKindLabel[o.kind];
  const latest = o.versions[0];
  const accepted = o.versions.find((v) => v.id === o.acceptedVersionId);
  const [options, preview] = await Promise.all([tab === "edit" ? offerFormOptions(admin, o.clientId) : null, tab === "preview" && !locked ? previewDraft(admin, id) : null]);
  const shownSnapshot = (tab === "sent" || locked ? (accepted ?? latest)?.snapshot : null) as Snapshot | null;
  const canSend = !locked && o.draftChanged;
  const response = accepted?.response as { fullName?: string; designation?: string | null; at?: string; ip?: string | null; contentHash?: string } | undefined;

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/admin/offers" className="hover:text-ink">Proposals and quotations</Link> <span aria-hidden>/</span> {o.reference}</nav>
      {sp.created ? <p role="status" className="alert alert-success mb-5">{kind} {o.reference} created as a draft. The client sees nothing until you send it.</p> : null}

      <header className="card-dark p-7 md:p-10">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <p className="eyebrow">{o.reference} · {kind}</p>
            <h1 className="mt-2 break-words text-[clamp(1.8rem,3.6vw,2.8rem)] font-semibold leading-[1.05]">{o.title}</h1>
            <p className="mt-3 text-mist"><Link href={`/admin/clients/${o.client.id}`} className="font-semibold text-white hover:text-orange">{o.client.companyName}</Link>{o.project ? <> · <Link href={`/admin/projects/${o.project.id}`} className="hover:text-white">{o.project.name}</Link></> : null}{o.parent ? <> · from <Link href={`/admin/offers/${o.parent.id}`} className="hover:text-white">{o.parent.reference}</Link></> : null}</p>
            {o.status === "SENT" || o.status === "VIEWED" ? <SendByLink clientId={o.client.id} purpose="OFFER" id={o.id} /> : null}
          </div>
          <div className="grid gap-2 md:justify-items-end">
            <StatusBadge status={o.status} label={offerStatusLabel[o.status]} />
            {latest ? <p className="text-2xl font-semibold">{formatMoney(latest.oneTimeTotalMinor, o.currency)}{latest.monthlyTotalMinor > 0n ? <span className="text-base text-mist"> + {formatMoney(latest.monthlyTotalMinor, o.currency)} a month</span> : null}</p> : null}
            <p className="text-sm text-mist">{o.sentVersion ? `Version ${o.sentVersion} sent` : "Not sent yet"} · valid until {formatDate(o.validUntil)}{o.draftChanged && o.sentVersion && !locked ? " · unsent changes" : ""}</p>
          </div>
        </div>
      </header>

      {o.status === "ACCEPTED" && response ? (
        <p role="status" className="alert alert-success mt-5"><span className="font-semibold">Accepted by {response.fullName}{response.designation ? `, ${response.designation}` : ""}</span> on {response.at ? formatDate(response.at, true) : ""}, version {accepted?.version}. {o.convertedAt ? "Added to the project." : "Turn it into project scope when you are ready."}</p>
      ) : null}

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="grid min-w-0 content-start gap-6">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Views">
            <Link href={`/admin/offers/${o.id}`} role="tab" aria-selected={tab === "preview"} className={`btn btn-sm ${tab === "preview" ? "btn-dark" : "btn-light"}`}>{locked ? "Agreed version" : "Preview draft"}</Link>
            {!locked ? <Link href={`/admin/offers/${o.id}?tab=edit`} role="tab" aria-selected={tab === "edit"} className={`btn btn-sm ${tab === "edit" ? "btn-dark" : "btn-light"}`}>Edit</Link> : null}
            {o.versions.length && !locked ? <Link href={`/admin/offers/${o.id}?tab=sent`} role="tab" aria-selected={tab === "sent"} className={`btn btn-sm ${tab === "sent" ? "btn-dark" : "btn-light"}`}>What the client sees</Link> : null}
          </div>

          {tab === "edit" && options ? (
            <OfferEditor id={o.id} action={saveDraftAction} projects={options.projects} taxReady={options.taxReady}
              services={options.services.map((s) => ({ ...s, packages: s.packages.map((p) => ({ ...p, priceMinor: p.priceMinor === null ? null : String(p.priceMinor) })) }))}
              values={{
                kind: o.kind, title: o.title, projectId: o.projectId ?? "", validUntil: o.validUntil.toISOString().slice(0, 10), discount: o.discountMinor ? moneyInput(o.discountMinor) : "",
                taxMode: o.taxMode, taxRate: o.taxMode === "NONE" ? (options.defaultTaxRateBps ? formatPercent(options.defaultTaxRateBps) : "") : formatPercent(o.taxRateBps),
                schedule: ((o.paymentSchedule ?? []) as { label: string; percentBps: number }[]).map((x) => `${x.label} | ${formatPercent(x.percentBps)}`).join("\n"),
                terms: o.terms ?? "", paymentTerms: o.paymentTerms ?? "", internalNotes: o.internalNotes ?? "", sections: (o.sections ?? {}) as Record<string, string>, version: o.version,
                rows: o.items.map((i) => ({ key: i.id, name: i.name, desc: i.description ?? "", qty: formatQuantity(i.quantityMilli), unit: moneyInput(i.unitMinor), discount: i.discountBps ? formatPercent(i.discountBps) : "", billing: i.billingType, optional: i.optional, serviceId: i.serviceId ?? "", packageId: i.packageId ?? "" })),
              }} />
          ) : shownSnapshot ? (
            <section className="card p-6 md:p-10" aria-label="Sent version"><div className="doc-prose" dangerouslySetInnerHTML={{ __html: renderMarkup(offerMarkup(shownSnapshot)) }} /></section>
          ) : preview ? (
            preview.ok
              ? <section className="card p-6 md:p-10" aria-label="Draft preview"><p className="mb-5 text-xs font-bold uppercase tracking-wider text-ember">Draft preview{o.sentVersion ? `, would become version ${o.sentVersion + 1}` : ""}</p><div className="doc-prose" dangerouslySetInnerHTML={{ __html: renderMarkup(preview.markup) }} /></section>
              : <p className="alert alert-error">{preview.error} Open Edit to fix it.</p>
          ) : null}
        </div>

        <aside className="grid content-start gap-6">
          <section className="card p-6" aria-labelledby="act-h">
            <h2 id="act-h" className="text-lg font-semibold">Actions</h2>
            <OfferOps id={o.id} canSend={canSend} sendLabel={o.sentVersion ? `Send version ${o.sentVersion + 1}` : `Send ${kind.toLowerCase()}`} canWithdraw={!locked && !!o.sentVersion}
              canConvert={o.status === "ACCEPTED" && !o.convertedAt} sendHint={!locked && !o.draftChanged ? "Edit and save the draft to send a new version." : undefined} />
            {o.convertedAt && o.project ? <Link href={`/admin/projects/${o.project.id}`} className="btn btn-light btn-sm mt-2 w-full">Open the project</Link> : null}
            <TemplateForm action={templateAction.bind(null, o.id)} />
          </section>

          {o.versions.length ? (
            <section className="card p-6" aria-labelledby="ver-h">
              <h2 id="ver-h" className="text-lg font-semibold">Sent versions</h2>
              <ol className="mt-4 grid gap-3">
                {o.versions.map((v) => (
                  <li key={v.id} className="rounded-2xl bg-panel p-4 text-sm">
                    <div className="flex items-center justify-between gap-2"><p className="font-semibold">Version {v.version}</p><StatusBadge status={v.status === "SUPERSEDED" ? "ARCHIVED" : v.status} label={offerStatusLabel[v.status]} /></div>
                    <p className="mt-1 text-slate">Sent {formatDate(v.sentAt, true)}{v.viewedAt ? ` · viewed ${formatDate(v.viewedAt, true)}` : ""}</p>
                    <p className="text-slate">{formatMoney(v.oneTimeTotalMinor, o.currency)}{v.monthlyTotalMinor > 0n ? ` + ${formatMoney(v.monthlyTotalMinor, o.currency)} a month` : ""}</p>
                    {v.documentVersion?.pdfStatus === "READY" ? <a href={`/api/documents/${v.documentVersion.id}/pdf`} className="btn btn-dark btn-sm mt-3">Download PDF</a> : v.documentVersion ? <p className="mt-2 text-xs text-slate">{v.documentVersion.pdfStatus === "FAILED" ? "PDF failed. Open Documents to retry." : "Making the PDF"}</p> : null}
                    <p className="mt-2 break-all font-mono text-[.7rem] text-mist" title="SHA-256 of the sent content">SHA-256 {v.contentHash.slice(0, 24)}…</p>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

          <section className="card p-6" aria-labelledby="conv-h">
            <h2 id="conv-h" className="text-lg font-semibold">Conversation</h2>
            {o.feedback.length ? (
              <ul className="mt-4 grid gap-3">
                {o.feedback.map((f) => (
                  <li key={f.id} className={`rounded-2xl p-4 text-sm ${f.fromClient ? "bg-[#fff8f3]" : "bg-panel"}`}>
                    <p className="font-semibold">{f.authorName}{f.fromClient ? " (client)" : ""}</p>
                    <p className="mt-1 whitespace-pre-wrap">{f.body}</p>
                    <p className="mt-1 text-xs text-slate">{formatDate(f.createdAt, true)}{f.version ? ` · on version ${f.version}` : ""}</p>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-slate">Questions and change requests from the client appear here.</p>}
            {o.sentVersion ? <ReplyForm action={replyAction.bind(null, o.id)} /> : null}
          </section>

          <section className="card p-6" aria-labelledby="tl-h">
            <h2 id="tl-h" className="text-lg font-semibold">History</h2>
            <ol className="mt-4 grid gap-4 border-l border-line pl-5">
              {timeline.map((t) => {
                const d = (t.details ?? {}) as { version?: number };
                return (
                  <li key={String(t.id)} className="relative">
                    <span aria-hidden className="absolute -left-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-full bg-orange ring-4 ring-white" />
                    <p className="text-[.95rem] font-medium">{ACTION_LABEL[t.action] ?? t.action}{d.version ? ` (v${d.version})` : ""}</p>
                    <p className="text-xs text-slate">{formatDate(t.at, true)}</p>
                  </li>
                );
              })}
            </ol>
          </section>
        </aside>
      </div>
    </>
  );
}

