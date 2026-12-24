import type { Metadata } from "next";
import { pageMetadata, breadcrumbSchema, webPageSchema } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";
import { PageHeader } from "@/components/layout/PageHeader";
import { Rise } from "@/components/motion/SplitReveal";
import { SectionHead } from "@/components/ui/Blocks";
import { StepIcon, CheckIcon } from "@/components/ui/Icons";
import { processSteps } from "@/content/process";
import { Accent, StepsPill } from "@/components/ui/HeadAccents";
import { Button } from "@/components/ui/Button";

export const metadata: Metadata = pageMetadata({
  title: "Our process: from idea to impact",
  description: "How Works Beyond runs a project: discover, define, design and build, launch and grow. Clear scope, fixed proposals and milestone reviews.",
  path: "/process",
});

const ic = { viewBox: "0 0 24 24", className: "h-5 w-5", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const PRINCIPLE_ICONS = [
  <svg key="a" {...ic}><path d="M6 3.5h9l3 3v14H6z" /><path d="M9 11h6M9 15h6M9 7h3" /></svg>,
  <svg key="b" {...ic}><rect x="3.5" y="5" width="17" height="11" rx="2" /><path d="M9 20h6M12 16v4" /></svg>,
  <svg key="c" {...ic}><circle cx="12" cy="8" r="3.5" /><path d="M5 20c1-3.5 3.7-5.5 7-5.5s6 2 7 5.5" /></svg>,
  <svg key="d" {...ic}><circle cx="8" cy="15" r="4" /><path d="m10.8 12.2 8.7-8.7M16 7l2.5 2.5" /></svg>,
];

const principles = [
  { title: "Scope before spend", body: "You get a written scope, timeline and proposal before any work starts. No open ended hourly surprises." },
  { title: "Progress you can touch", body: "Working designs and builds at every milestone, so feedback happens early when it's cheapest." },
  { title: "One point of contact", body: "One person who knows the whole project, so you never repeat the brief." },
  { title: "You own the result", body: "Files, code, accounts and domains are handed over and documented at launch." },
];

export default function ProcessPage() {
  return (
    <>
      <JsonLd data={breadcrumbSchema([{ name: "Process", path: "/process" }])} />
      <JsonLd data={webPageSchema({ type: "WebPage", name: "How Works Beyond runs a project", description: String(metadata.description), path: "/process" })} />
      <PageHeader
        crumbs={[{ name: "Process", path: "/process" }]}
        eyebrow="How it works"
        lines={[<span key="a" className="whitespace-nowrap">From idea <StepsPill /></span>, <span key="b">to <Accent>impact.</Accent></span>]}
        intro="Every project, whether a logo, a website, an app or a campaign, moves through the same four stages. You always know where it stands."
      />

      {/* the spine: four chapters on one line */}
      <section className="section" aria-label="The four stages">
        <ol className="wrap relative grid gap-5 md:gap-6">
          <span aria-hidden className="ps-spine absolute bottom-10 left-[calc(var(--gutter)+1.4rem)] top-10 w-[2px] md:left-[calc(var(--gutter)+2.1rem)]" />
          {processSteps.map((p, i) => (
            <li key={p.title} className="relative pl-14 md:pl-24">
              <span aria-hidden className={`ps-node absolute left-0 top-9 grid h-[2.8rem] w-[2.8rem] place-items-center rounded-full md:top-12 md:h-[4.2rem] md:w-[4.2rem] ${i === 0 ? "is-on" : ""}`}>
                <StepIcon i={i} className="h-5 w-5 md:h-6 md:w-6" />
              </span>
              <Rise className="card group relative grid gap-8 overflow-hidden p-6 transition-transform duration-700 ease-[cubic-bezier(.16,1,.3,1)] hover:-translate-y-1 sm:p-8 md:p-12 lg:grid-cols-12 lg:gap-10">
                <div className="relative lg:col-span-7">
                  <span aria-hidden className="ps-num pointer-events-none absolute -right-2 -top-6 select-none text-[clamp(6rem,14vw,11rem)] font-semibold leading-none tracking-[-0.07em] lg:-right-10">{String(i + 1).padStart(2, "0")}</span>
                  <p className="relative text-[.72rem] font-semibold uppercase tracking-[.2em] text-ember">Stage {String(i + 1).padStart(2, "0")} of {String(processSteps.length).padStart(2, "0")}</p>
                  <h2 className="t-2 grad relative mt-4">{p.title}</h2>
                  <p className="relative mt-4 text-[clamp(1.15rem,1.6vw,1.4rem)] font-medium leading-snug">{p.line}</p>
                  <p className="relative mt-4 max-w-[54ch] leading-relaxed text-slate">{p.body}</p>
                </div>
                <div className="panel-dark relative overflow-hidden rounded-[1.4rem] p-6 md:p-8 lg:col-span-5 lg:self-end">
                  <span aria-hidden className="pointer-events-none absolute -bottom-1/2 -right-1/4 h-full w-3/4 rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.45),transparent)] blur-2xl" />
                  <h3 className="relative text-[.72rem] font-semibold uppercase tracking-[.2em] text-orange-2">You get</h3>
                  <ul className="relative mt-5 grid gap-3.5">
                    {p.output.map((o) => (
                      <li key={o} className="flex items-center gap-3 font-medium text-white">
                        <span className="grid h-7 w-7 flex-none place-items-center rounded-full bg-[linear-gradient(160deg,#ff7a3d,#d93a0f)] text-white shadow-[0_8px_18px_-8px_rgb(242_82_29/.9)]"><CheckIcon className="h-3.5 w-3.5" /></span>
                        {o}
                      </li>
                    ))}
                  </ul>
                </div>
              </Rise>
            </li>
          ))}
        </ol>
      </section>

      {/* principles: dark, four glass tiles */}
      <section className="panel-dark section relative overflow-clip" aria-labelledby="principles-title">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <span className="absolute -left-[10%] bottom-[-30%] h-[70%] w-[50%] rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.25),transparent)] blur-3xl" />
          <span className="ws-grid absolute inset-0" />
        </div>
        <div className="wrap relative grid gap-10 lg:grid-cols-12 lg:gap-14">
          <div className="lg:col-span-5">
            <SectionHead tag="Working together" id="principles-title" title={["How we", <span key="b">work <Accent>with you.</Accent></span>]} />
            <p className="lead mt-6 text-white/60">Four promises that hold on every project, whatever its size.</p>
            <div className="mt-8"><Button href="/contact" variant="orange" arrow>Start a project</Button></div>
          </div>
          <Rise as="ul" className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
            {principles.map((p, i) => (
              <li key={p.title} className="glass group relative overflow-hidden p-6 transition-transform duration-700 ease-[cubic-bezier(.16,1,.3,1)] hover:-translate-y-1 md:p-8">
                <span aria-hidden className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.5),transparent)] opacity-40 blur-2xl transition-opacity duration-700 group-hover:opacity-100" />
                <span aria-hidden className="relative grid h-11 w-11 place-items-center rounded-2xl bg-white/[.07] text-orange-2 shadow-[inset_0_0_0_1px_rgb(255_255_255/.08)]">{PRINCIPLE_ICONS[i]}</span>
                <h3 className="t-3 relative mt-8 text-white">{p.title}</h3>
                <p className="relative mt-3 text-mist">{p.body}</p>
              </li>
            ))}
          </Rise>
        </div>
      </section>
    </>
  );
}
