import type { Metadata } from "next";
import Link from "next/link";
import { requireClient } from "@/portal/server/auth/session";
import { getOwnClient } from "@/portal/server/clients/service";
import { listOwnProjects } from "@/portal/server/projects/service";
import { progressOf, projectStatusLabel } from "@/portal/server/projects/rules";
import { clientNextSteps } from "@/portal/server/dashboard/service";
import { onboardingProgress } from "@/portal/server/onboarding/service";
import { ProgressBar, StatusBadge, formatDate } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Home" };

const STEPS = [
  { title: "Portal activated", body: "Your private space with Works Beyond is ready." },
  { title: "Onboarding", body: "Short forms about your business and the services you need." },
  { title: "Proposal and agreement", body: "Review, approve and sign proposals here." },
  { title: "Build and review", body: "Follow progress, see updates and approve deliverables." },
  { title: "Launch", body: "Invoices, receipts and final files in one place." },
];

export default async function PortalHome() {
  const me = await requireClient();
  const [c, projects, next, ob] = await Promise.all([getOwnClient(me), listOwnProjects(me), clientNextSteps(me), onboardingProgress(me.clientId)]);
  const live = projects.filter((p) => p.status !== "CANCELLED");
  // The journey shows where the client really is, from their own records.
  const stage = live.some((p) => p.status === "COMPLETED") ? 4 : live.some((p) => p.status === "IN_PROGRESS" || p.status === "IN_REVIEW") ? 3 : ob.total && ob.done === ob.total ? 2 : 1;
  return (
    <>
      <section className="card-dark relative overflow-hidden p-7 md:p-12">
        <p className="eyebrow">{c.reference}</p>
        <h1 className="mt-3 max-w-[18ch] text-[clamp(2.1rem,5vw,3.6rem)] font-semibold leading-[1.02]">Welcome, {me.name.split(" ")[0]}.</h1>
        <p className="mt-4 max-w-[52ch] text-mist">This is the private workspace for {c.companyName}. Everything we build together, from the first brief to the final handover, will live here.</p>
        <div className="mt-7 flex flex-wrap items-center gap-3"><StatusBadge status={c.status} /><Link href="/portal/company" className="btn btn-sm bg-white/[.08] text-white hover:bg-white/[.14]">View company details</Link></div>
      </section>

      <section className="mt-6 card p-6 md:p-8" aria-labelledby="next-h">
        <h2 id="next-h" className="text-xl font-semibold">{next.steps.length ? "What needs you" : "Nothing needs you right now"}</h2>
        {next.steps.length ? (
          <ul className="mt-4 divide-y divide-line">
            {next.steps.slice(0, 6).map((s) => (
              <li key={s.key} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <span className="min-w-0"><span className="flex items-center gap-2 font-semibold">{s.urgent ? <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-orange" /> : null}{s.title}</span><span className="block text-sm text-slate">{s.body}</span></span>
                <Link href={s.href} className={`btn btn-sm ${s.urgent ? "btn-orange" : "btn-dark"}`}>{s.cta}</Link>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-slate">We will let you know by email and here when something is ready for you.</p>}
        {next.meetings.length ? (
          <p className="mt-4 border-t border-line pt-4 text-sm text-slate">Next meeting: <Link href={`/portal/meetings/${next.meetings[0]!.id}`} className="font-semibold text-ink hover:text-ember">{next.meetings[0]!.title}</Link>, {formatDate(next.meetings[0]!.startsAt, true)}</p>
        ) : null}
      </section>

      {live.length ? (
        <section className="mt-6" aria-labelledby="proj-h">
          <div className="flex items-baseline justify-between gap-3"><h2 id="proj-h" className="text-xl font-semibold">Your projects</h2><Link href="/portal/projects" className="text-sm font-semibold text-ember hover:underline">See all</Link></div>
          <ul className="mt-4 grid gap-4 md:grid-cols-2">
            {live.slice(0, 4).map((p) => (
              <li key={p.id}>
                <Link href={`/portal/projects/${p.id}`} className="card flex h-full flex-col gap-4 p-6 transition-transform duration-300 hover:-translate-y-0.5">
                  <span className="flex items-start justify-between gap-3"><span className="text-lg font-semibold">{p.name}</span><StatusBadge status={p.status} label={projectStatusLabel[p.status]} /></span>
                  <ProgressBar value={progressOf(p.milestones)} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-6 card p-6 md:p-10" aria-labelledby="journey-h">
        <p className="eyebrow">How it works</p>
        <h2 id="journey-h" className="mt-2 text-2xl font-semibold">Your journey with us</h2>
        <ol className="mt-8 grid gap-6 md:grid-cols-5">
          {STEPS.map((s, i) => (
            <li key={s.title} className="relative">
              <span aria-current={i === stage ? "step" : undefined} className={`grid h-10 w-10 place-items-center rounded-full text-sm font-bold ${i === stage ? "bg-orange text-white shadow-[0_8px_20px_-6px_rgb(242_82_29/.7)]" : i < stage ? "bg-ink text-white" : "bg-panel text-slate"}`}>{String(i + 1).padStart(2, "0")}</span>
              <h3 className="mt-4 font-semibold">{s.title}</h3>
              <p className="mt-1 text-sm text-slate">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-6 grid gap-6 md:grid-cols-2">
        <div className="card p-6 md:p-8">
          <h2 className="text-lg font-semibold">Need something?</h2>
          <p className="mt-2 text-slate">Open a <Link href="/portal/support/new" className="font-semibold text-ember hover:underline">support request</Link> and we will reply here and by email, or write to <a href="mailto:hello@worksbeyond.com" className="font-semibold text-ember hover:underline">hello@worksbeyond.com</a>.</p>
        </div>
        <div className="card p-6 md:p-8">
          <h2 className="text-lg font-semibold">Your team at {c.companyName}</h2>
          <ul className="mt-3 grid gap-2">{c.contacts.map((p) => <li key={p.id} className="text-[.95rem]"><span className="font-medium">{p.name}</span>{p.designation ? <span className="text-slate"> · {p.designation}</span> : null}</li>)}</ul>
        </div>
      </section>
    </>
  );
}
