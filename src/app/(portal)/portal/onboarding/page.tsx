import type { Metadata } from "next";
import Link from "next/link";
import { requireClient } from "@/portal/server/auth/session";
import { listOwnForms } from "@/portal/server/onboarding/service";
import { formFor } from "@/portal/server/onboarding/forms";
import { onboardingStatusLabel, onboardingStatusTone } from "@/portal/server/onboarding/types";
import { EmptyState, PageHead, ProgressBar, StatusBadge, formatDate } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Onboarding" };

const DONE: Record<string, string> = {
  sent: "Thank you. We have your answers and will be in touch if anything is unclear.",
  complete: "Thank you, that was the last form. Your onboarding is complete and the team has been told.",
};

export default async function PortalOnboarding({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const me = await requireClient();
  const [{ rows, done, total }, sp] = await Promise.all([listOwnForms(me), searchParams]);
  const banner = sp.done ? DONE[sp.done] : undefined;
  return (
    <>
      <PageHead eyebrow="Getting started" title="Onboarding" intro="A few short forms so we understand your business and plan the work properly. Save as you go; anyone on your team can continue." />
      {banner ? <p role="status" className="alert alert-success mb-6">{banner}</p> : null}
      {total ? (
        <>
          <section className="card p-6 md:p-8" aria-label="Progress">
            <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-lg font-semibold">{done === total ? "All forms sent in" : `${done} of ${total} sent in`}</h2><span className="text-sm text-slate">{total - done ? `${total - done} to go` : "Thank you"}</span></div>
            <div className="mt-4"><ProgressBar value={Math.round((done / total) * 100)} label="Onboarding forms sent in" /></div>
          </section>
          <ul className="mt-6 grid gap-3">
            {rows.map((r) => {
              const def = formFor(r.service);
              return (
                <li key={r.id}>
                  <Link href={`/portal/onboarding/${r.service}`} className="card grid gap-3 p-5 transition-transform duration-300 hover:-translate-y-0.5 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-6">
                    <span className="min-w-0">
                      <span className="block text-lg font-semibold">{def?.title ?? r.service}</span>
                      <span className="block text-sm text-slate">{r.requestNote ? "We asked for a little more detail" : r.submittedAt ? `Sent in ${formatDate(r.submittedAt, true)}` : def?.intro}</span>
                    </span>
                    <span className="sm:justify-self-end">{r.status === "PENDING" ? <span className="badge bg-orange text-white">{r.requestNote ? "Update" : "Fill in"}</span> : <StatusBadge status={onboardingStatusTone[r.status]!} label={onboardingStatusLabel[r.status]} />}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      ) : <div className="card"><EmptyState title="Nothing to fill in" body="When we need details for your project, the forms will appear here." /></div>}
    </>
  );
}
