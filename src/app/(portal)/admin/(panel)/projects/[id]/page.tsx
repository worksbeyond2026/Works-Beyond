import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/portal/server/auth/session";
import { activeServices } from "@/portal/server/catalogue/service";
import { getProjectForAdmin } from "@/portal/server/projects/service";
import { progressOf, projectStatusLabel, projectTransitions } from "@/portal/server/projects/rules";
import { AppError } from "@/portal/server/errors";
import { formatMoney, moneyInput } from "@/portal/server/money";
import { dateInput } from "@/portal/server/validation";
import { actionLabel, ProgressBar, StatusBadge, formatDate } from "@/portal/components/ui";
import { ProjectForm } from "../ProjectForm";
import { addMilestoneAction, postUpdateAction, recordFeedbackAction, setProjectStatusAction, updateProjectAction } from "../actions";
import { AddMilestoneForm, FeedbackForm, MilestoneControls, PostUpdateForm, ProjectStatusForm } from "./ProjectControls";
import { listDeliverables } from "@/portal/server/deliverables/service";
import { listChanges } from "@/portal/server/deliverables/changes";
import { changeStatusLabel, changeStatusTone, deliverableKinds, deliverableStatusLabel, deliverableStatusTone } from "@/portal/server/deliverables/types";
import { Reveal, SimpleForm } from "@/portal/components/delivery/Forms";
import { createChangeAction, createDeliverableAction } from "../../deliverables/actions";
import { startConditions } from "@/portal/server/projects/automation";
import { db } from "@/portal/server/db";
import { startRulesAction } from "../actions";

export const metadata: Metadata = { title: "Project" };

export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; tab?: string; done?: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const { created, tab, done } = await searchParams;
  let data;
  try {
    data = await getProjectForAdmin(admin, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const { project: p, timeline } = data;
  const editing = tab === "edit";
  const progress = progressOf(p.milestones);
  const closed = p.status === "CANCELLED";
  const services = editing ? await activeServices(admin) : [];
  const [deliverables, changes] = editing ? [[], []] : await Promise.all([listDeliverables(admin, { projectId: p.id }), listChanges(admin, { projectId: p.id })]);
  const completed = p.status === "COMPLETED";
  const [start, feedback, primary] = await Promise.all([
    startConditions(db, p.id),
    db.projectFeedback.findUnique({ where: { projectId: p.id } }),
    completed ? db.clientContact.findFirst({ where: { clientId: p.client.id, status: { not: "DISABLED" } }, orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }], select: { name: true } }) : null,
  ]);

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/admin/projects" className="hover:text-ink">Projects</Link> <span aria-hidden>/</span> {p.reference}</nav>
      {created ? <p role="status" className="alert alert-success mb-5">Project {p.reference} created as a draft. Add milestones, then move it to planning to show it to the client.</p> : null}

      <header className="card-dark p-7 md:p-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <p className="eyebrow">{p.reference}</p>
            <h1 className="mt-2 break-words text-[clamp(2rem,4vw,3.1rem)] font-semibold leading-[1.02]">{p.name}</h1>
            <p className="mt-3 text-mist"><Link href={`/admin/clients/${p.client.id}`} className="font-semibold text-white hover:text-orange">{p.client.companyName}</Link> · {p.client.reference}</p>
            {p.services.length ? <ul className="mt-5 flex flex-wrap gap-2">{p.services.map((s) => <li key={s.service.id} className="rounded-full bg-white/[.08] px-3.5 py-1.5 text-sm">{s.service.name}</li>)}</ul> : null}
          </div>
          <div className="grid gap-3 md:w-72 md:justify-items-end">
            <StatusBadge status={p.status} label={projectStatusLabel[p.status]} />
            <div className="w-full"><ProgressBar value={progress} dark /></div>
            <p className="text-sm text-mist">{[p.startDate ? `Starts ${formatDate(p.startDate)}` : null, p.dueDate ? `Due ${formatDate(p.dueDate)}` : null].filter(Boolean).join(" · ") || "No dates set"}</p>
          </div>
        </div>
      </header>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="grid min-w-0 content-start gap-6">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Project views">
            <Link href={`/admin/projects/${p.id}`} role="tab" aria-selected={!editing} className={`btn btn-sm ${!editing ? "btn-dark" : "btn-light"}`}>Overview</Link>
            {!closed ? <Link href={`/admin/projects/${p.id}?tab=edit`} role="tab" aria-selected={editing} className={`btn btn-sm ${editing ? "btn-dark" : "btn-light"}`}>Edit details</Link> : null}
          </div>

          {editing && !closed ? (
            <ProjectForm mode="edit" action={updateProjectAction.bind(null, p.id)} services={services}
              values={{ name: p.name, summary: p.summary ?? "", serviceIds: p.services.map((s) => s.service.id), startDate: dateInput(p.startDate), dueDate: dateInput(p.dueDate), budget: moneyInput(p.budgetMinor), internalNotes: p.internalNotes ?? "", version: p.version }} />
          ) : (
            <>
              <section className="card p-5 md:p-6" aria-labelledby="ms-h">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 id="ms-h" className="text-lg font-semibold">Milestones</h2>
                  <span className="text-sm text-slate">{p.milestones.filter((m) => m.status === "DONE").length} of {p.milestones.length} done</span>
                </div>
                {p.milestones.length ? (
                  <ol className="mt-5 grid gap-2">
                    {p.milestones.map((m, i) => (
                      <li key={m.id} className={`flex flex-col gap-3 rounded-2xl p-4 md:flex-row md:items-center md:justify-between ${m.status === "DONE" ? "bg-[#f3faf6]" : "bg-panel"}`}>
                        <div className="flex min-w-0 items-start gap-3">
                          <span className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${m.status === "DONE" ? "bg-success text-white" : m.status === "IN_PROGRESS" ? "bg-orange text-white" : "bg-white text-slate ring-1 ring-line"}`}>{m.status === "DONE" ? "✓" : i + 1}</span>
                          <div className="min-w-0">
                            <p className={`font-semibold ${m.status === "DONE" ? "text-slate line-through decoration-1" : ""}`}>{m.title}</p>
                            <p className="text-sm text-slate">{[m.dueDate ? `Due ${formatDate(m.dueDate)}` : null, m.completedAt ? `Done ${formatDate(m.completedAt)}` : null, m.description].filter(Boolean).join(" · ")}</p>
                          </div>
                        </div>
                        {!closed ? <MilestoneControls projectId={p.id} milestoneId={m.id} status={m.status} first={i === 0} last={i === p.milestones.length - 1} /> : null}
                      </li>
                    ))}
                  </ol>
                ) : <p className="mt-4 text-slate">No milestones yet. Break the work into a few clear stages the client can follow.</p>}
                {!closed ? <AddMilestoneForm action={addMilestoneAction.bind(null, p.id)} /> : null}
              </section>

              <section className="card p-5 md:p-6" aria-labelledby="dl-h">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id="dl-h" className="text-lg font-semibold">Deliverables</h2>
                  {!closed ? (
                    <Reveal label="New deliverable" tone="btn-dark" className="w-full">
                      <SimpleForm idPrefix="nd" action={createDeliverableAction.bind(null, p.id)} submit="Create deliverable" columns={2}
                        fields={[
                          { name: "title", label: "Title", maxLength: 200, required: true, wide: true, placeholder: "Homepage design" },
                          { name: "kind", label: "Type", type: "select", options: deliverableKinds },
                          { name: "milestoneId", label: "Milestone", type: "select", options: [["", "None"], ...p.milestones.map((m) => [m.id, m.title] as const)] },
                          { name: "includedRevisions", label: "Included revisions", type: "number", hint: "From the agreed scope. Optional." },
                          { name: "completeMilestone", label: "Mark the milestone done when the client approves", type: "checkbox" },
                          { name: "description", label: "Description for the client", type: "textarea", maxLength: 4000, rows: 3 },
                        ]} />
                    </Reveal>
                  ) : null}
                </div>
                {deliverables.length ? (
                  <ul className="mt-5 grid gap-2">
                    {deliverables.map((d) => <li key={d.id}><Link href={`/admin/deliverables/${d.id}`} className="flex flex-col gap-2 rounded-2xl bg-panel p-4 hover:bg-[#f1f1f3] sm:flex-row sm:items-center sm:justify-between"><span className="min-w-0"><span className="block truncate font-semibold">{d.title}</span><span className="text-sm text-slate">{d.reference}{d.versions[0] ? ` · version ${d.versions[0].version}` : ""}</span></span><StatusBadge status={deliverableStatusTone[d.status]!} label={deliverableStatusLabel[d.status]} /></Link></li>)}
                  </ul>
                ) : <p className="mt-4 text-slate">Nothing sent for review yet.</p>}
              </section>

              <section id="changes" className="card scroll-mt-6 p-6 md:p-8" aria-labelledby="ch-h">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id="ch-h" className="text-lg font-semibold">Change requests</h2>
                  {!closed ? (
                    <Reveal label="New change request" className="w-full">
                      <p className="mb-4 text-sm text-slate">For work outside the agreed scope. The client approves the price and timeline before anything changes.</p>
                      <SimpleForm idPrefix="nc" action={createChangeAction.bind(null, p.id)} submit="Create draft" columns={2}
                        fields={[
                          { name: "title", label: "Title", maxLength: 200, required: true, wide: true, placeholder: "Two extra landing pages" },
                          { name: "description", label: "What changes", type: "textarea", maxLength: 6000, required: true },
                          { name: "amount", label: "Price before tax (₹)", type: "number" },
                          { name: "extraDays", label: "Timeline change (days)", type: "number" },
                          { name: "deliverableId", label: "Related deliverable", type: "select", options: [["", "None"], ...deliverables.map((d) => [d.id, `${d.reference} ${d.title}`] as const)], wide: true },
                        ]} />
                    </Reveal>
                  ) : null}
                </div>
                {changes.length ? (
                  <ul className="mt-5 grid gap-2">
                    {changes.map((c) => <li key={c.id}><Link href={`/admin/changes/${c.id}`} className="flex flex-col gap-2 rounded-2xl bg-panel p-4 hover:bg-[#f1f1f3] sm:flex-row sm:items-center sm:justify-between"><span className="min-w-0"><span className="block truncate font-semibold">{c.title}</span><span className="text-sm text-slate">{c.reference} · {formatMoney(c.amountMinor, c.currency)} before tax</span></span><StatusBadge status={changeStatusTone[c.status]!} label={changeStatusLabel[c.status]} /></Link></li>)}
                  </ul>
                ) : <p className="mt-4 text-slate">No changes to the agreed scope.</p>}
              </section>

              <section className="card p-5 md:p-6" aria-labelledby="up-h">
                <h2 id="up-h" className="text-lg font-semibold">Updates</h2>
                <PostUpdateForm action={postUpdateAction.bind(null, p.id)} clientCanSee={p.status !== "DRAFT"} />
                {p.updates.length ? (
                  <ul className="mt-6 grid gap-4">
                    {p.updates.map((u) => (
                      <li key={u.id} className={`rounded-2xl p-5 ${u.visibility === "INTERNAL" ? "bg-[#fff8f3]" : "bg-panel"}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-semibold">{u.title}</p>
                          <span className={`text-xs font-bold uppercase tracking-wider ${u.visibility === "INTERNAL" ? "text-ember" : "text-success"}`}>{u.visibility === "INTERNAL" ? "Internal" : "Client can see"}</span>
                        </div>
                        <p className="mt-2 whitespace-pre-wrap text-[.95rem]">{u.body}</p>
                        <p className="mt-3 text-xs text-slate">{u.authorName} · {formatDate(u.createdAt, true)}</p>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            </>
          )}
        </div>

        <aside className="grid content-start gap-6">
          <section className="card p-6" aria-labelledby="st-h">
            <h2 id="st-h" className="text-lg font-semibold">Status</h2>
            {projectTransitions[p.status].length ? (
              <ProjectStatusForm action={setProjectStatusAction.bind(null, p.id)} current={projectStatusLabel[p.status]} options={projectTransitions[p.status].map((s) => [s, projectStatusLabel[s]] as const)} />
            ) : <p className="mt-3 text-sm text-slate">Cancelled projects are kept on record and cannot be reopened.</p>}
            {p.status === "DRAFT" ? <p className="hint mt-3">Drafts are hidden from the client.</p> : null}
          </section>

          {p.status === "DRAFT" || p.status === "PLANNING" ? (
            <section className="card p-6" aria-labelledby="sr-h">
              <h2 id="sr-h" className="text-lg font-semibold">Automatic start</h2>
              <p className="mt-1 text-sm text-slate">Once the project is in planning, it moves to in progress by itself when every rule you tick is met, and the client is told.</p>
              {done === "rules" ? <p role="status" className="alert alert-success mt-3">Start rules saved.</p> : null}
              {start?.autoStart && start.rules.length ? (
                <ul className="mt-3 grid gap-1.5 text-sm">{start.rules.map((r) => <li key={r.key} className="flex items-center gap-2"><span aria-hidden className={`h-2 w-2 rounded-full ${r.met ? "bg-[#1f9d55]" : "bg-mist"}`} />{r.label}<span className="text-slate">{r.met ? " · met" : " · waiting"}</span></li>)}</ul>
              ) : null}
              <div className="mt-4">
                <SimpleForm idPrefix="sr" action={startRulesAction.bind(null, p.id)} submit="Save rules" tone="btn-light" pendingText="Saving"
                  fields={[
                    { name: "version", label: "", type: "hidden", value: String(p.version) },
                    { name: "autoStart", label: "Start automatically", type: "checkbox", value: p.autoStart ? "on" : "" },
                    { name: "startNeedsSignature", label: "After an agreement for this project is signed by everyone", type: "checkbox", value: p.startNeedsSignature ? "on" : "" },
                    { name: "startNeedsAdvance", label: "After the advance invoice for this project is paid in full", type: "checkbox", value: p.startNeedsAdvance ? "on" : "" },
                  ]} />
              </div>
            </section>
          ) : null}

          {completed || feedback ? (
            <section id="feedback" className="card scroll-mt-6 p-5 md:p-6" aria-labelledby="fb-h">
              <h2 id="fb-h" className="text-lg font-semibold">Client feedback</h2>
              {feedback ? (
                <>
                  <p className="mt-2 text-2xl font-semibold" aria-label={`${feedback.rating} out of 5`}>{feedback.rating} <span className="text-base font-medium text-slate">of 5</span></p>
                  {feedback.comment ? <blockquote className="mt-3 whitespace-pre-line border-l-4 border-orange pl-4 text-[.95rem]">{feedback.comment}</blockquote> : null}
                  <p className="mt-3 text-sm text-slate">{feedback.createdByName}, {formatDate(feedback.createdAt)} · {feedback.mayQuote ? "may be quoted publicly" : "private, do not quote"}</p>
                  {completed ? (
                    <details className="mt-3">
                      <summary className="cursor-pointer text-sm font-semibold text-ember">Edit feedback</summary>
                      <FeedbackForm action={recordFeedbackAction.bind(null, p.id)} from={feedback.createdByName} current={{ rating: feedback.rating, comment: feedback.comment, from: feedback.createdByName, mayQuote: feedback.mayQuote }} />
                    </details>
                  ) : null}
                </>
              ) : (
                <>
                  <p className="mt-1 text-sm text-slate">When the client sends their feedback on WhatsApp or by email, record it here. Recording it stops the reminder.</p>
                  <FeedbackForm action={recordFeedbackAction.bind(null, p.id)} from={primary?.name ?? ""} />
                </>
              )}
            </section>
          ) : null}

          <section className="card p-6" aria-labelledby="dt-h">
            <h2 id="dt-h" className="text-lg font-semibold">Details</h2>
            <dl className="mt-4 grid gap-4 text-[.95rem]">
              <div><dt className="text-sm text-slate">Agreed budget</dt><dd className="font-medium">{formatMoney(p.budgetMinor, p.currency) ?? <span className="text-mist">Not set</span>}</dd></div>
              <div><dt className="text-sm text-slate">Summary for the client</dt><dd className="whitespace-pre-wrap">{p.summary || <span className="text-mist">Not added</span>}</dd></div>
              {p.internalNotes ? <div className="rounded-2xl bg-[#fff8f3] p-4"><dt className="text-sm font-semibold text-ember">Internal notes</dt><dd className="mt-1 whitespace-pre-wrap">{p.internalNotes}</dd></div> : null}
            </dl>
          </section>

          <section className="card p-6" aria-labelledby="tl-h">
            <h2 id="tl-h" className="text-lg font-semibold">Timeline</h2>
            <ol className="mt-4 grid gap-4 border-l border-line pl-5">
              {timeline.map((t) => {
                const d = (t.details ?? {}) as { title?: string; to?: string; from?: string };
                const extra = t.action === "project.status.changed" && d.to ? `: ${projectStatusLabel[d.to as keyof typeof projectStatusLabel] ?? d.to}` : d.title ? `: ${d.title}` : "";
                return (
                  <li key={String(t.id)} className="relative">
                    <span aria-hidden className="absolute -left-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-full bg-orange ring-4 ring-white" />
                    <p className="text-[.95rem] font-medium">{actionLabel(t.action)}{extra}</p>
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
