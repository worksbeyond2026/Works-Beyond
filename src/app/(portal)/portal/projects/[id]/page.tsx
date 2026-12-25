import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClient } from "@/portal/server/auth/session";
import { getOwnProject } from "@/portal/server/projects/service";
import { progressOf, projectStatusLabel } from "@/portal/server/projects/rules";
import { AppError } from "@/portal/server/errors";
import { ProgressBar, StatusBadge, formatDate } from "@/portal/components/ui";
import { db } from "@/portal/server/db";
import { FeedbackForm } from "@/portal/components/onboarding/Feedback";
import { feedbackAction } from "../../delivery-actions";

export const metadata: Metadata = { title: "Project" };

export default async function PortalProject({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string }> }) {
  const me = await requireClient();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  let p;
  try {
    p = await getOwnProject(me, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const done = p.milestones.filter((m) => m.status === "DONE").length;
  const feedback = p.status === "COMPLETED" ? await db.projectFeedback.findUnique({ where: { projectId: p.id }, select: { rating: true, createdByName: true } }) : null;
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/portal/projects" className="hover:text-ink">Projects</Link> <span aria-hidden>/</span> {p.reference}</nav>
      <header className="card-dark p-7 md:p-10">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <p className="eyebrow">{p.reference}</p>
            <h1 className="mt-2 text-[clamp(2rem,4.4vw,3.2rem)] font-semibold leading-[1.02]">{p.name}</h1>
            {p.summary ? <p className="mt-3 max-w-[60ch] whitespace-pre-wrap text-mist">{p.summary}</p> : null}
            {p.services.length ? <ul className="mt-5 flex flex-wrap gap-2">{p.services.map((s) => <li key={s.service.name} className="rounded-full bg-white/[.08] px-3.5 py-1.5 text-sm">{s.service.name}</li>)}</ul> : null}
          </div>
          <div className="grid gap-3 md:w-72 md:justify-items-end">
            <StatusBadge status={p.status} label={projectStatusLabel[p.status]} />
            <div className="w-full"><ProgressBar value={progressOf(p.milestones)} dark /></div>
            <p className="text-sm text-mist">{[p.startDate ? `Started ${formatDate(p.startDate)}` : null, p.completedAt ? `Completed ${formatDate(p.completedAt)}` : p.dueDate ? `Target ${formatDate(p.dueDate)}` : null].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
      </header>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_1.1fr]">
        <section className="card p-6 md:p-8" aria-labelledby="ms-h">
          <div className="flex items-baseline justify-between gap-3"><h2 id="ms-h" className="text-xl font-semibold">Milestones</h2>{p.milestones.length ? <span className="text-sm text-slate">{done} of {p.milestones.length} done</span> : null}</div>
          {p.milestones.length ? (
            <ol className="relative mt-6 grid gap-5 before:absolute before:bottom-2 before:left-[.9rem] before:top-2 before:w-px before:bg-line">
              {p.milestones.map((m, i) => (
                <li key={m.id} className="relative flex gap-4">
                  <span className={`relative z-[1] grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${m.status === "DONE" ? "bg-success text-white" : m.status === "IN_PROGRESS" ? "bg-orange text-white shadow-[0_6px_16px_-4px_rgb(242_82_29/.7)]" : "bg-white text-slate ring-1 ring-line"}`}>{m.status === "DONE" ? "✓" : i + 1}</span>
                  <div className="min-w-0 pt-0.5">
                    <p className="font-semibold">{m.title}{m.status === "IN_PROGRESS" ? <span className="ml-2 text-xs font-bold uppercase tracking-wider text-ember">Now</span> : null}</p>
                    {m.description ? <p className="text-sm text-slate">{m.description}</p> : null}
                    <p className="text-sm text-slate">{m.completedAt ? `Done ${formatDate(m.completedAt)}` : m.dueDate ? `Target ${formatDate(m.dueDate)}` : ""}</p>
                  </div>
                </li>
              ))}
            </ol>
          ) : <p className="mt-4 text-slate">Your team is still planning the milestones.</p>}
        </section>

        <section className="card p-6 md:p-8" aria-labelledby="up-h">
          <h2 id="up-h" className="text-xl font-semibold">Updates</h2>
          {p.updates.length ? (
            <ul className="mt-5 grid gap-4">
              {p.updates.map((u) => (
                <li key={u.id} className="rounded-2xl bg-panel p-5">
                  <p className="font-semibold">{u.title}</p>
                  <p className="mt-2 whitespace-pre-wrap text-[.95rem]">{u.body}</p>
                  <p className="mt-3 text-xs text-slate">{u.authorName}, Works Beyond · {formatDate(u.createdAt, true)}</p>
                </li>
              ))}
            </ul>
          ) : <p className="mt-4 text-slate">No updates yet. You will get an email whenever we post one.</p>}
        </section>
      </div>

      {p.status === "COMPLETED" ? (
        <section id="feedback" className="card mt-6 scroll-mt-6 p-6 md:p-8" aria-labelledby="fb-h">
          <h2 id="fb-h" className="text-xl font-semibold">{feedback ? "Thank you for your feedback" : "Tell us how it went"}</h2>
          {sp.done === "feedback" ? <p role="status" className="alert alert-success mt-4">Thank you. Your feedback has reached the team.</p> : null}
          {feedback ? <p className="mt-2 text-slate">{feedback.createdByName} rated this project {feedback.rating} out of 5.</p> : <div className="mt-5 max-w-2xl"><FeedbackForm action={feedbackAction.bind(null, p.id)} /></div>}
        </section>
      ) : null}
    </>
  );
}
