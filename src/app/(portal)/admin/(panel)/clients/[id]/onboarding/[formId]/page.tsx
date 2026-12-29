import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/portal/server/auth/session";
import { getFormForAdmin } from "@/portal/server/onboarding/service";
import { formFor } from "@/portal/server/onboarding/forms";
import { onboardingStatusLabel, onboardingStatusTone } from "@/portal/server/onboarding/types";
import { formatBytes } from "@/portal/server/deliverables/types";
import { AppError } from "@/portal/server/errors";
import { StatusBadge, formatDate } from "@/portal/components/ui";
import { Reveal, SimpleForm } from "@/portal/components/delivery/Forms";
import { reviewOnboardingAction } from "../actions";
import { SendByLink } from "@/portal/components/SendByLink";

export const metadata: Metadata = { title: "Onboarding form" };

const DONE: Record<string, string> = { reviewed: "Verified. The client gets a PDF copy by email, and their business details filled any empty fields of the profile.", more: "Sent back to the client with your note. They have been told by email." };

export default async function AdminOnboardingForm({ params, searchParams }: { params: Promise<{ id: string; formId: string }>; searchParams: Promise<{ done?: string }> }) {
  const admin = await requireAdmin();
  const [{ id, formId }, sp] = await Promise.all([params, searchParams]);
  let f;
  try { f = await getFormForAdmin(admin, formId); } catch (e) { if (e instanceof AppError && e.code === "NOT_FOUND") notFound(); throw e; }
  if (f.clientId !== id) notFound();
  const def = formFor(f.service);
  const answers = (f.answers ?? {}) as Record<string, string | string[]>;
  const action = reviewOnboardingAction.bind(null, id, f.id);
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href={`/admin/clients/${id}#onboarding`} className="hover:text-ink">{f.client.companyName}</Link> <span aria-hidden>/</span> Onboarding</nav>
      <div className="flex flex-wrap items-center gap-3"><p className="eyebrow">{f.client.reference}</p><StatusBadge status={onboardingStatusTone[f.status]!} label={onboardingStatusLabel[f.status]} /></div>
      <h1 className="mt-2 text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold">{def?.title ?? f.service}</h1>
      {f.status === "PENDING" ? <SendByLink clientId={f.clientId} purpose="ONBOARDING" id={f.id} dark={false} /> : null}
      <p className="mt-2 text-slate">{f.submittedAt ? `Sent in by ${f.submittedByName} on ${formatDate(f.submittedAt, true)}` : f.requestNote ? "Sent back for more detail. Waiting for the client." : "Not sent in yet. Saved answers show below."}{f.reviewedAt ? ` · verified ${formatDate(f.reviewedAt, true)}` : ""}</p>
      {sp.done && DONE[sp.done] ? <p role="status" className="alert alert-success mt-6">{DONE[sp.done]}</p> : null}
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_20rem]">
        <section className="card p-5 md:p-6">
          <dl className="grid gap-5">
            {def?.questions.map((q, i) => {
              if (q.type === "files") return null;
              const v = answers[q.key];
              return <div key={q.key}>{q.section ? <h2 className={`mb-4 text-lg font-semibold ${i ? "border-t border-line pt-5" : ""}`}>{q.section}</h2> : null}<dt className="label">{q.label}</dt><dd className="whitespace-pre-line break-words text-[.97rem]">{Array.isArray(v) ? v.join(", ") : v ? (q.type === "date" ? formatDate(v) : q.type === "url" ? <a href={v} rel="noopener noreferrer nofollow" target="_blank" className="font-medium text-ember hover:underline">{v}</a> : v) : <span className="text-slate">Not answered</span>}</dd></div>;
            })}
          </dl>
          {f.files.length ? (
            <div className="mt-8 border-t border-line pt-6">
              <h2 className="text-lg font-semibold">Files</h2>
              <ul className="mt-3 grid gap-2">{f.files.map(({ file: x }) => <li key={x.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-panel px-4 py-3"><span className="min-w-0"><span className="block truncate font-medium">{x.filename}</span><span className="text-sm text-slate">{formatBytes(Number(x.sizeBytes))}</span></span><a href={`/api/files/${x.id}`} className="btn btn-sm btn-light">Download</a></li>)}</ul>
            </div>
          ) : null}
        </section>
        <aside className="grid content-start gap-4">
          {f.summaryFileId ? (
            <section className="card p-6">
              <h2 className="text-lg font-semibold">PDF copy</h2>
              <p className="mt-1 text-sm text-slate">The verified answers, as emailed to the client.</p>
              <a href={`/api/files/${f.summaryFileId}`} className="btn btn-light btn-sm mt-4">Download PDF</a>
            </section>
          ) : f.status === "REVIEWED" ? <p className="card p-6 text-sm text-slate">The PDF copy is being prepared and emailed to the client.</p> : null}
          {f.status === "SUBMITTED" ? (
            <section className="card p-6">
              <h2 className="text-lg font-semibold">Verify</h2>
              <p className="mt-1 text-sm text-slate">Verify when the answers are enough to plan the work. The client gets a PDF copy by email, and their business details fill any empty fields of the profile.</p>
              <div className="mt-4"><SimpleForm idPrefix="rv" action={action} submit="Verify and send the copy" tone="btn-dark" pendingText="Saving" fields={[{ name: "op", label: "", type: "hidden", value: "reviewed" }]} /></div>
            </section>
          ) : null}
          {f.status !== "PENDING" ? (
            <section className="card p-6">
              <Reveal label="Ask for more detail" tone="btn-light">
                <SimpleForm idPrefix="mr" action={action} submit="Send back to the client" tone="btn-orange" pendingText="Sending"
                  fields={[{ name: "op", label: "", type: "hidden", value: "more" }, { name: "note", label: "What do you need?", type: "textarea", rows: 4, maxLength: 2000, required: true, hint: "The client sees this note and gets an email." }]} />
              </Reveal>
            </section>
          ) : null}
        </aside>
      </div>
    </>
  );
}
