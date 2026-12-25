import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppError } from "@/portal/server/errors";
import { requireClient } from "@/portal/server/auth/session";
import { getOwnForm } from "@/portal/server/onboarding/service";
import { ACCESS_NOTE, formFor } from "@/portal/server/onboarding/forms";
import { onboardingStatusLabel, onboardingStatusTone } from "@/portal/server/onboarding/types";
import { formatBytes } from "@/portal/server/deliverables/types";
import { uploadLimit } from "@/portal/server/files/service";
import { StatusBadge, formatDate } from "@/portal/components/ui";
import { OpButton } from "@/portal/components/delivery/Forms";
import { FileUploader } from "@/portal/components/delivery/FileUploader";
import { OnboardingFormView } from "@/portal/components/onboarding/OnboardingForm";
import { removeOnboardingFileAction, saveOnboardingAction } from "../actions";

export const metadata: Metadata = { title: "Onboarding form" };

type Answers = Record<string, string | string[]>;

export default async function OnboardingFormPage({ params, searchParams }: { params: Promise<{ service: string }>; searchParams: Promise<{ done?: string }> }) {
  const me = await requireClient();
  const [{ service }, sp] = await Promise.all([params, searchParams]);
  let f;
  try { f = await getOwnForm(me, service.slice(0, 40)); } catch (e) { if (e instanceof AppError && e.code === "NOT_FOUND") notFound(); throw e; }
  const def = formFor(service)!;
  const answers = (f.answers ?? {}) as Answers;
  const files = f.files.map((x) => x.file);
  const fileList = (removable: boolean) => files.length ? (
    <ul className="grid gap-2">
      {files.map((x) => (
        <li key={x.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-panel px-4 py-3">
          <span className="min-w-0"><span className="block truncate font-medium">{x.filename}</span><span className="text-sm text-slate">{formatBytes(Number(x.sizeBytes))}</span></span>
          <span className="flex gap-2"><a href={`/api/files/${x.id}`} className="btn btn-sm btn-light">Download</a>{removable ? <OpButton action={removeOnboardingFileAction.bind(null, f.id, service, x.id)} label="Remove" tone="btn-danger" confirmText={`Remove ${x.filename}?`} pendingText="Removing" /> : null}</span>
        </li>
      ))}
    </ul>
  ) : null;

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/portal/onboarding" className="hover:text-ink">Onboarding</Link> <span aria-hidden>/</span> {def.title}</nav>
      <div className="flex flex-wrap items-center gap-3"><p className="eyebrow">Onboarding</p><StatusBadge status={onboardingStatusTone[f.status]!} label={onboardingStatusLabel[f.status]} /></div>
      <h1 className="mt-2 text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold">{def.title}</h1>
      <p className="mt-2 max-w-[60ch] text-slate">{def.intro}</p>
      {sp.done === "removed" ? <p role="status" className="alert alert-success mt-6">File removed.</p> : null}
      {f.requestNote && f.status === "PENDING" ? (
        <div role="note" className="mt-6 rounded-2xl border-l-4 border-orange bg-[#fff6f2] p-5"><p className="font-semibold">We need a little more detail</p><p className="mt-1 whitespace-pre-line text-[.95rem]">{f.requestNote}</p></div>
      ) : null}
      {f.status === "PENDING" ? (
        <section className="card mt-6 max-w-3xl p-6 md:p-8">
          <p className="mb-6 rounded-2xl bg-panel p-4 text-sm text-slate">{ACCESS_NOTE}</p>
          <OnboardingFormView action={saveOnboardingAction.bind(null, f.id, service)} questions={def.questions} answers={answers} version={f.version}
            files={<div className="grid gap-3">{fileList(true)}<FileUploader purpose="onboarding" targetId={f.id} maxMb={Math.round(uploadLimit("onboarding") / 1024 / 1024)} label="Add files" /></div>} />
        </section>
      ) : (
        <section className="card mt-6 max-w-3xl p-6 md:p-8">
          <p className="text-slate">Sent in by {f.submittedByName} on {f.submittedAt ? formatDate(f.submittedAt, true) : ""}. If something has changed, write to us from <Link href="/portal/support/new" className="font-semibold text-ember hover:underline">Support</Link>.</p>
          <dl className="mt-6 grid gap-5">
            {def.questions.map((q) => {
              if (q.type === "files") return files.length ? <div key={q.key}><dt className="label">{q.label}</dt><dd className="mt-2">{fileList(false)}</dd></div> : null;
              const v = answers[q.key];
              return <div key={q.key}><dt className="label">{q.label}</dt><dd className="whitespace-pre-line break-words text-[.97rem]">{Array.isArray(v) ? v.join(", ") : v ? (q.type === "date" ? formatDate(v) : v) : <span className="text-slate">Not answered</span>}</dd></div>;
            })}
          </dl>
        </section>
      )}
    </>
  );
}
