import type { Metadata } from "next";
import Link from "next/link";
import { requireClient } from "@/server/auth/session";
import { getOwnClient } from "@/server/clients/service";
import { listOwnProjects } from "@/server/projects/service";
import { progressOf, projectStatusLabel } from "@/server/projects/rules";
import { ProgressBar, StatusBadge } from "@/components/ui";

export const metadata: Metadata = { title: "Home" };

const STEPS = [
  { title: "Portal activated", body: "Your private space with Works Beyond is ready." },
  { title: "Project brief", body: "We will share an onboarding form for the services you need." },
  { title: "Proposal and agreement", body: "Review, approve and sign proposals here." },
  { title: "Build and review", body: "Follow progress, see updates and approve deliverables." },
  { title: "Launch", body: "Invoices, receipts and final files in one place." },
];

export default async function PortalHome() {
  const me = await requireClient();
  const [c, projects] = await Promise.all([getOwnClient(me), listOwnProjects(me)]);
  const live = projects.filter((p) => p.status !== "CANCELLED");
  return (
    <>
      <section className="card-dark relative overflow-hidden p-7 md:p-12">
        <p className="eyebrow">{c.reference}</p>
        <h1 className="mt-3 max-w-[18ch] text-[clamp(2.1rem,5vw,3.6rem)] font-semibold leading-[1.02]">Welcome, {me.name.split(" ")[0]}.</h1>
        <p className="mt-4 max-w-[52ch] text-mist">This is the private workspace for {c.companyName}. Everything we build together, from the first brief to the final handover, will live here.</p>
        <div className="mt-7 flex flex-wrap items-center gap-3"><StatusBadge status={c.status} /><Link href="/portal/company" className="btn btn-sm bg-white/[.08] text-white hover:bg-white/[.14]">View company details</Link></div>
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
              <span className={`grid h-10 w-10 place-items-center rounded-full text-sm font-bold ${i === 0 ? "bg-orange text-white shadow-[0_8px_20px_-6px_rgb(242_82_29/.7)]" : "bg-panel text-slate"}`}>{String(i + 1).padStart(2, "0")}</span>
              <h3 className="mt-4 font-semibold">{s.title}</h3>
              <p className="mt-1 text-sm text-slate">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-6 grid gap-6 md:grid-cols-2">
        <div className="card p-6 md:p-8">
          <h2 className="text-lg font-semibold">Need something?</h2>
          <p className="mt-2 text-slate">Reply to any Works Beyond email or write to <a href="mailto:hello@worksbeyond.com" className="font-semibold text-ember hover:underline">hello@worksbeyond.com</a>. Support requests from the portal are coming soon.</p>
        </div>
        <div className="card p-6 md:p-8">
          <h2 className="text-lg font-semibold">Your team at {c.companyName}</h2>
          <ul className="mt-3 grid gap-2">{c.contacts.map((p) => <li key={p.id} className="text-[.95rem]"><span className="font-medium">{p.name}</span>{p.designation ? <span className="text-slate"> · {p.designation}</span> : null}</li>)}</ul>
        </div>
      </section>
    </>
  );
}
