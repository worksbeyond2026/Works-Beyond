import type { Metadata } from "next";
import { Modal } from "@/portal/components/Modal";
import { activeServices } from "@/portal/server/catalogue/service";
import { ProjectForm } from "../../projects/ProjectForm";
import { createProjectAction } from "../../projects/actions";
import Link from "next/link";
import { notFound as nextNotFound } from "next/navigation";
import { requireAdmin } from "@/portal/server/auth/session";
import { getClientForAdmin } from "@/portal/server/clients/service";
import { statusTransitions } from "@/portal/server/clients/schema";
import { AppError } from "@/portal/server/errors";
import { actionLabel, ProgressBar, StatusBadge, formatDate, statusLabel } from "@/portal/components/ui";
import { progressOf, projectStatusLabel } from "@/portal/server/projects/rules";
import { ClientForm } from "../ClientForm";
import { addContactAction, setStatusAction, updateClientAction } from "../actions";
import { AddContactForm, ContactActions, PaymentOptionsForm, StatusForm } from "./ClientControls";
import { clientPaymentOptionsAction } from "../../invoices/actions";
import { onboardingProgress } from "@/portal/server/onboarding/service";
import { FORMS, formFor, formTitle } from "@/portal/server/onboarding/forms";
import { onboardingStatusLabel, onboardingStatusTone } from "@/portal/server/onboarding/types";
import { SimpleForm } from "@/portal/components/delivery/Forms";
import { addOnboardingFormAction } from "./onboarding/actions";
import { CareSection } from "./CareSection";
import { LinksSection } from "./LinksSection";
import { WelcomeSection } from "./WelcomeSection";
import { linkTargets, listLinks, whatsappNumber } from "@/portal/server/links/service";

export const metadata: Metadata = { title: "Client" };

const SERVICE_NAMES: Record<string, string> = {
  branding: "Branding", "ui-ux-design": "UI/UX design", websites: "Websites", "mobile-apps": "Mobile apps",
  software: "Custom software", "ai-automation": "AI automation", "video-editing": "Video editing", "digital-marketing": "Digital marketing",
};

const COUNTRY: Record<string, string> = { IN: "India", AE: "United Arab Emirates", US: "United States", GB: "United Kingdom", SG: "Singapore", AU: "Australia", CA: "Canada" };

const ABOUT = (formFor("general")?.questions ?? []).filter((q) => !q.profile && q.type !== "files");

export default async function ClientPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; tab?: string; done?: string; send?: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const { created, tab, done, send } = await searchParams;
  let data;
  try {
    data = await getClientForAdmin(admin, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") nextNotFound();
    throw e;
  }
  const { client: c, timeline, emails, projects } = data;
  const [ob, links, groups, services] = await Promise.all([onboardingProgress(c.id), listLinks(admin, c.id), linkTargets(admin, c.id), activeServices(admin)]);
  const missing = FORMS.filter((f) => f.service !== "general" && !ob.rows.some((r) => r.service === f.service));
  const editing = tab === "edit";
  const caring = tab === "care";
  const place = [c.city, c.state].filter(Boolean).join(", ");
  // The client's own description of the business, once they have sent the general form in.
  const general = ob.rows.find((r) => r.service === "general" && r.status !== "PENDING");

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/admin/clients" className="hover:text-ink">Clients</Link> <span aria-hidden>/</span> {c.reference}</nav>

      {created ? <p role="status" className="alert alert-success mb-5">Client registered as {c.reference}. Next, send the welcome message below.</p> : null}

      <header className="card-dark relative overflow-hidden p-7 md:p-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="eyebrow">{c.reference}</p>
            <h1 className="mt-2 text-[clamp(2rem,4vw,3.1rem)] font-semibold leading-[1.02]">{c.companyName}</h1>
            <p className="mt-3 text-mist">{[c.industry, place].filter(Boolean).join(" · ") || "Details to be added"}</p>
            {c.servicesRequested.length ? (
              <ul className="mt-5 flex flex-wrap gap-2" aria-label="Services requested">
                {c.servicesRequested.map((s) => <li key={s} className="rounded-full bg-white/[.08] px-3.5 py-1.5 text-sm text-white">{SERVICE_NAMES[s] ?? s}</li>)}
              </ul>
            ) : null}
          </div>
          <div className="flex flex-col items-start gap-3 md:items-end">
            <StatusBadge status={c.status} />
            <span className="text-sm text-mist">Registered {formatDate(c.createdAt)}</span>
          </div>
        </div>
      </header>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="grid min-w-0 content-start gap-6">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Client views">
            <Link href={`/admin/clients/${c.id}`} role="tab" aria-selected={!editing && !caring} className={`btn btn-sm ${!editing && !caring ? "btn-dark" : "btn-light"}`}>Overview</Link>
            <Link href={`/admin/clients/${c.id}?tab=care`} role="tab" aria-selected={caring} className={`btn btn-sm ${caring ? "btn-dark" : "btn-light"}`}>Website care</Link>
            <Link href={`/admin/clients/${c.id}?tab=edit`} role="tab" aria-selected={editing} className={`btn btn-sm ${editing ? "btn-dark" : "btn-light"}`}>Edit details</Link>
            <a href={`/api/admin/clients/${c.id}/export`} className="btn btn-sm btn-light ml-auto" title="Everything recorded about this client, as an Excel workbook. The export is logged.">Export Excel</a>
          </div>

          {caring ? <CareSection admin={admin} clientId={c.id} done={done} /> : editing ? (
            <ClientForm mode="edit" action={updateClientAction.bind(null, c.id)} values={{ ...c, relationshipSince: c.relationshipSince ? c.relationshipSince.toISOString().slice(0, 10) : null }} />
          ) : (
            <>
              <section className="card p-5 md:p-6" aria-labelledby="details-h">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id="details-h" className="text-lg font-semibold">Business details</h2>
                  <Link href={`/admin/clients/${c.id}?tab=edit`} className="btn btn-sm btn-light">Edit details</Link>
                </div>
                <dl className="mt-5 grid gap-x-8 gap-y-5 sm:grid-cols-2">
                  {[
                    ["Business email", c.email], ["Business phone", c.phone], ["Alternate phone", c.altPhone], ["Industry", c.industry],
                    ["Website", c.website], ["Preferred communication", statusLabel(c.preferredChannel)], ["Source", c.source],
                    ["Address", c.addressLine1 || c.city ? [c.addressLine1, c.addressLine2, c.city, c.state, c.postalCode, COUNTRY[c.country] ?? c.country].filter(Boolean).join(", ") : null],
                    ["GSTIN", c.gstin], ["Registration number", c.registrationNumber],
                  ].map(([k, v]) => (
                    <div key={k}><dt className="text-sm text-slate">{k}</dt><dd className="mt-1 break-words font-medium">{v || <span className="text-mist">Not added</span>}</dd></div>
                  ))}
                </dl>
                {general ? (
                  <div className="mt-6 border-t border-line pt-5">
                    <div className="flex flex-wrap items-baseline justify-between gap-3">
                      <h3 className="font-semibold">In the client&apos;s words</h3>
                      <Link href={`/admin/clients/${c.id}/onboarding/${general.id}`} className="text-sm font-semibold text-ink underline decoration-orange decoration-2 underline-offset-4">All answers</Link>
                    </div>
                    <p className="mt-1 text-sm text-slate">From the onboarding form{general.submittedByName ? `, signed by ${general.submittedByName}` : ""}{general.submittedAt ? ` on ${formatDate(general.submittedAt)}` : ""}.</p>
                    <dl className="mt-4 grid gap-4">
                      {ABOUT.map((q) => { const v = (general.answers as Record<string, unknown> | null)?.[q.key]; return typeof v === "string" && v ? <div key={q.key}><dt className="text-sm text-slate">{q.label}</dt><dd className="mt-1 whitespace-pre-line break-words">{v}</dd></div> : null; })}
                    </dl>
                  </div>
                ) : null}
                {c.internalNotes ? (
                  <div className="mt-6 rounded-2xl bg-[#fff8f3] p-5">
                    <p className="text-sm font-semibold text-ember">Internal notes (not visible to the client)</p>
                    <p className="mt-2 whitespace-pre-wrap text-[.95rem]">{c.internalNotes}</p>
                  </div>
                ) : null}
              </section>

              <section className="card p-5 md:p-6" aria-labelledby="contacts-h">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id="contacts-h" className="text-lg font-semibold">Contacts</h2>
                </div>
                <ul className="mt-5 grid gap-3">
                  {c.contacts.map((p) => {
                    return (
                      <li key={p.id} className="flex flex-col gap-4 rounded-2xl bg-panel p-5 md:flex-row md:items-center md:justify-between">
                        <div className="min-w-0">
                          <p className="font-semibold">{p.name}{p.isPrimary ? <span className="ml-2 text-xs font-bold uppercase tracking-wider text-ember">Primary</span> : null}</p>
                          <p className="truncate text-sm text-slate">{p.email}{p.phone ? ` · ${p.phone}` : ""}{p.whatsapp && p.whatsapp !== p.phone ? ` · WhatsApp ${p.whatsapp}` : ""}{p.designation ? ` · ${p.designation}` : ""}</p>
                          {p.status === "DISABLED" ? <p className="mt-2 text-sm"><StatusBadge status="DISABLED" label="Turned off" /></p> : null}
                        </div>
                        <ContactActions clientId={c.id} contactId={p.id} status={p.status} archived={c.status === "ARCHIVED"} />
                      </li>
                    );
                  })}
                </ul>
                {c.status !== "ARCHIVED" ? <AddContactForm action={addContactAction.bind(null, c.id)} /> : null}
              </section>

              <section className="card p-5 md:p-6" aria-labelledby="projects-h">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id="projects-h" className="text-lg font-semibold">Projects</h2>
                  {c.status !== "ARCHIVED" ? (
                    <Modal id="new-project" label="New project" title={`New project for ${c.companyName}`} intro="Projects start as drafts that only you can see. Move one to planning when you are ready to share it.">
                      <ProjectForm mode="create" action={createProjectAction} clients={[{ id: c.id, companyName: c.companyName, reference: c.reference }]} services={services} values={{ clientId: c.id }} />
                    </Modal>
                  ) : null}
                </div>
                {projects.length ? (
                  <ul className="mt-5 grid gap-2">
                    {projects.map((p) => (
                      <li key={p.id}>
                        <Link href={`/admin/projects/${p.id}`} className="grid gap-3 rounded-2xl bg-panel p-4 transition-colors hover:bg-[#f1f1f3] md:grid-cols-[1fr_10rem_auto] md:items-center">
                          <span className="min-w-0"><span className="block truncate font-semibold">{p.name}</span><span className="text-sm text-slate">{p.reference}</span></span>
                          <ProgressBar value={progressOf(p.milestones)} />
                          <StatusBadge status={p.status} label={projectStatusLabel[p.status]} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : <p className="mt-4 text-slate">No projects yet.</p>}
              </section>

              <section id="onboarding" className="card scroll-mt-24 p-5 md:p-6" aria-labelledby="onboarding-h">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <h2 id="onboarding-h" className="text-lg font-semibold">Onboarding</h2>
                  <span className="text-sm text-slate">{ob.total ? `${ob.done} of ${ob.total} sent in${c.onboardingCompletedAt ? ` · complete ${formatDate(c.onboardingCompletedAt)}` : ""}` : "No forms yet"}</span>
                </div>
                {ob.rows.length ? (
                  <ul className="mt-5 grid gap-2">
                    {ob.rows.map((r) => (
                      <li key={r.id}>
                        <Link href={`/admin/clients/${c.id}/onboarding/${r.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-panel p-4 transition-colors hover:bg-[#f1f1f3]">
                          <span className="min-w-0"><span className="block font-semibold">{formTitle(r.service)}</span><span className="text-sm text-slate">{r.submittedAt ? `Sent in ${formatDate(r.submittedAt, true)}` : r.requestNote ? "More detail requested" : "Waiting for the client"}</span></span>
                          <StatusBadge status={onboardingStatusTone[r.status]!} label={r.status === "SUBMITTED" ? "To review" : onboardingStatusLabel[r.status]} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {missing.length && c.status !== "ARCHIVED" ? (
                  <div className="mt-5 border-t border-line pt-5">
                    <SimpleForm idPrefix="ob" action={addOnboardingFormAction.bind(null, c.id)} submit="Ask for this form" tone="btn-light" pendingText="Adding" className="flex flex-wrap items-end gap-3"
                      fields={[{ name: "service", label: "Ask for another requirement form", type: "select", options: missing.map((f) => [f.service, f.title] as const) }]} />
                  </div>
                ) : null}
              </section>

              {!c.archivedAt ? (
                <section id="welcome" className="card scroll-mt-24 p-5 md:p-6" aria-labelledby="welcome-h">
                  <h2 id="welcome-h" className="sr-only">Welcome message</h2>
                  <WelcomeSection clientId={c.id} fresh={Boolean(created)} welcomedOn={c.welcomedAt ? formatDate(c.welcomedAt, true) : null}
                    contacts={c.contacts.filter((x) => x.status !== "DISABLED").map((x) => ({ id: x.id, name: x.name, primary: x.isPrimary }))} />
                </section>
              ) : null}

              <section id="links" className="card scroll-mt-24 p-5 md:p-6" aria-labelledby="links-h">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <h2 id="links-h" className="text-lg font-semibold">Links sent to the client</h2>
                  <span className="text-sm text-slate">{links.filter((l) => l.state === "open").length} active</span>
                </div>
                <p className="mt-2 text-sm text-slate">Clients have no account: they open what you send them by a secure link on WhatsApp or email.</p>
                <div className="mt-5">
                  <LinksSection
                    clientId={c.id}
                    contacts={c.contacts.filter((x) => x.status !== "DISABLED").map((x) => ({ id: x.id, name: x.name, reachable: Boolean(whatsappNumber(x.whatsapp ?? x.phone)) }))}
                    groups={groups}
                    preset={send?.slice(0, 60)}
                    rows={links.map((l) => ({ id: l.id, label: l.label, target: l.target, state: l.state, contact: l.contact?.name ?? null, created: formatDate(l.createdAt, true), expires: formatDate(l.expiresAt), opened: l.lastOpenedAt ? formatDate(l.lastOpenedAt, true) : null, openCount: l.openCount, emailed: Boolean(l.emailedAt), whatsapp: Boolean(l.whatsappOpenedAt) }))}
                  />
                </div>
              </section>

            </>
          )}
        </div>

        <aside className="grid content-start gap-6">
          <section className="card p-6" aria-labelledby="status-h">
            <h2 id="status-h" className="text-lg font-semibold">Status</h2>
            <StatusForm action={setStatusAction.bind(null, c.id)} current={c.status} options={statusTransitions[c.status]} />
          </section>

          <section className="card p-6" aria-labelledby="payopt-h">
            <div className="flex items-center justify-between gap-3"><h2 id="payopt-h" className="text-lg font-semibold">Payments</h2><Link href={`/admin/invoices?q=${encodeURIComponent(c.reference)}`} className="text-sm font-semibold hover:text-orange">Invoices</Link></div>
            <PaymentOptionsForm action={clientPaymentOptionsAction.bind(null, c.id)} values={{ allowManualPayment: c.allowManualPayment, allowRazorpay: c.allowRazorpay }} />
            <Link href={`/admin/invoices/new?clientId=${c.id}`} className="btn btn-light btn-sm mt-3 w-full">New invoice</Link>
          </section>

          <section className="card p-6" aria-labelledby="timeline-h">
            <h2 id="timeline-h" className="text-lg font-semibold">Timeline</h2>
            <ol className="mt-4 grid gap-4 border-l border-line pl-5">
              {timeline.map((t) => (
                <li key={String(t.id)} className="relative">
                  <span aria-hidden className="absolute -left-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-full bg-orange ring-4 ring-white" />
                  <p className="text-[.95rem] font-medium">{actionLabel(t.action)}</p>
                  <p className="text-xs text-slate">{formatDate(t.at, true)} · {t.actorRole === "CLIENT" ? "Client" : t.actorRole === "ADMIN" ? "Admin" : "System"}</p>
                </li>
              ))}
            </ol>
          </section>

          <section className="card p-6" aria-labelledby="emails-h">
            <h2 id="emails-h" className="text-lg font-semibold">Emails</h2>
            {emails.length ? (
              <ul className="mt-4 grid gap-3">
                {emails.map((m) => (
                  <li key={m.id} className="text-sm">
                    <p className="font-medium">{m.subject}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-slate"><StatusBadge status={m.status} />{formatDate(m.createdAt, true)}</p>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-3 text-sm text-slate">No emails yet.</p>}
          </section>
        </aside>
      </div>
    </>
  );
}
