import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { projects, getProject } from "@/content/work";
import { pageMetadata, breadcrumbSchema, caseStudySchema, webPageSchema } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";
import { siteConfig } from "@/config/site";

const siteUrl = siteConfig.url;
import { PageHeader } from "@/components/layout/PageHeader";
import { TLink } from "@/components/motion/PageTransition";
import { Rise } from "@/components/motion/SplitReveal";
import { Arrow, Button } from "@/components/ui/Button";
import { BrowserFrame, SectionHead } from "@/components/ui/Blocks";
import { CheckIcon } from "@/components/ui/Icons";
import { services } from "@/content/services";

/** Fully prerendered from generateStaticParams; the page reads `params`, so navigation waits for it. */
export const instant = false;

export function generateStaticParams() {
  return projects.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const p = getProject(slug);
  if (!p) return {};
  return pageMetadata({
    title: `${p.seoTitle}`,
    description: `${p.summary} See how Works Beyond delivered ${p.deliverables.slice(0, 3).join(", ").toLowerCase()} and more for ${p.client}.`,
    path: `/work/${p.slug}`,
    image: p.shot.src,
  });
}

export default async function ProjectPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = getProject(slug);
  if (!p) notFound();
  const idx = projects.findIndex((x) => x.slug === p.slug);
  const next = projects[(idx + 1) % projects.length];
  const host = p.url.replace(/^https?:\/\//, "").replace(/\/$/, "");

  return (
    <>
      <JsonLd data={breadcrumbSchema([{ name: "Work", path: "/work" }, { name: p.client, path: `/work/${p.slug}` }])} />
      <JsonLd data={webPageSchema({ name: p.seoTitle, description: p.summary, path: `/work/${p.slug}`, about: `${siteUrl}/work/${p.slug}#work` })} />
      <JsonLd data={caseStudySchema({ title: p.seoTitle, deliverables: p.deliverables, slug: p.slug, client: p.client, url: p.url, summary: p.summary, about: p.about, industry: p.industry, image: p.shot.src, services: p.services })} />
      <PageHeader
        crumbs={[{ name: "Work", path: "/work" }, { name: p.client, path: `/work/${p.slug}` }]}
        eyebrow={p.industry}
        lines={[p.client]}
        intro={p.summary}
        aside={
          <div className="mt-8 flex flex-wrap gap-3">
            <Button href={p.url} external arrow>Visit {host}</Button>
          </div>
        }
      />

      <section className="section" aria-label={`${p.client} website`}>
        <div className="wrap">
          <Rise>
            <div className="card p-3 md:p-4">
              <BrowserFrame src={p.shot.src} small={p.shot.small} alt={p.shot.alt} url={p.url} priority sizes="(min-width: 1280px) 1180px, calc(100vw - 4rem)" />
            </div>
          </Rise>

          {/* Client overview: one balanced dark panel, story on the left, facts on the right */}
          <Rise>
            <div className="card-dark relative mt-5 grid overflow-hidden lg:grid-cols-12">
              <span aria-hidden className="pointer-events-none absolute -right-24 -top-28 h-80 w-80 rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.38),transparent)] blur-3xl" />
              <span aria-hidden className="ws-grid pointer-events-none absolute inset-0 opacity-60 [mask-image:linear-gradient(90deg,transparent,#000)]" />
              <div className="relative p-8 md:p-12 lg:col-span-7 lg:p-14">
                <p className="text-[.72rem] font-semibold uppercase tracking-[.18em] text-orange">The client</p>
                <p className="mt-6 text-[clamp(1.4rem,2.3vw,2rem)] font-medium leading-[1.25] tracking-[-0.025em] text-white">{p.about}</p>
                <ul className="mt-9 flex flex-wrap gap-2" aria-label="Services involved">
                  {servicesOf(p.services).map((sv) => (
                    <li key={sv.slug}>
                      <TLink href={`/services/${sv.slug}`} className="inline-flex items-center gap-2 rounded-full bg-white/[.07] px-4 py-2 text-sm font-medium text-white ring-1 ring-white/10 transition-colors hover:bg-orange hover:ring-orange">
                        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-orange" />{sv.name}
                      </TLink>
                    </li>
                  ))}
                </ul>
              </div>
              <dl className="relative grid content-center border-t border-white/10 p-8 md:p-12 lg:col-span-5 lg:border-l lg:border-t-0 lg:p-14">
                {[
                  ["Industry", p.industry],
                  ["Location", p.location ?? "India"],
                  ["Scope", `${p.deliverables.length} deliverables, end to end`],
                ].map(([k, v]) => (
                  <div key={k} className="border-b border-white/10 py-5 first:pt-0">
                    <dt className="text-[.72rem] font-semibold uppercase tracking-[.16em] text-mist">{k}</dt>
                    <dd className="mt-2 text-[1.15rem] font-medium text-white">{v}</dd>
                  </div>
                ))}
                <div className="pt-5">
                  <dt className="text-[.72rem] font-semibold uppercase tracking-[.16em] text-mist">Live site</dt>
                  <dd className="mt-2"><a href={p.url} target="_blank" rel="noopener noreferrer" className="group inline-flex items-center gap-2 text-[1.15rem] font-medium text-orange">{host}<Arrow className="h-3.5 w-3.5 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" /></a></dd>
                </div>
              </dl>
            </div>
          </Rise>
        </div>
      </section>

      {/* Scope of work */}
      <section className="section pt-0" aria-labelledby="scope-title">
        <div className="wrap">
          <div className="grid gap-6 lg:grid-cols-12 lg:items-end">
            <SectionHead tag="Scope of work" id="scope-title" className="lg:col-span-7" title={["Everything we", "delivered."]} />
            <p className="lead text-slate lg:col-span-5">One team handled the whole project for {p.client}, from the first idea to the live launch.</p>
          </div>
          <Rise as="ol" className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {p.deliverables.map((d, i) => (
              <li key={d} className="card group relative flex min-h-[9.5rem] flex-col justify-between overflow-hidden p-6 transition-transform duration-500 ease-[cubic-bezier(.16,1,.3,1)] hover:-translate-y-1">
                <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.25),transparent)] opacity-0 blur-xl transition-opacity duration-500 group-hover:opacity-100" />
                <span className="flex items-center justify-between">
                  <span className="text-sm font-semibold tracking-[.08em] text-[#9a9aa1]">{String(i + 1).padStart(2, "0")}</span>
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-ink text-white transition-colors duration-500 group-hover:bg-orange"><CheckIcon className="h-3.5 w-3.5" /></span>
                </span>
                <span className="relative mt-6 text-[1.18rem] font-semibold leading-snug tracking-[-0.02em]">{d}</span>
              </li>
            ))}
          </Rise>
        </div>
      </section>

      <CaseStory story={p.story} client={p.client} />

      <section className="pb-4" aria-labelledby="next-title">
        <div className="wrap">
          <TLink href={`/work/${next.slug}`} className="card group flex flex-col items-start justify-between gap-6 p-8 md:flex-row md:items-center md:p-10">
            <div>
              <SectionHead tag="Next project" id="next-title" title={[next.client]} />
              <p className="mt-3 text-slate">{next.summary}</p>
            </div>
            <span className="btn-dark grid h-16 w-16 flex-none place-items-center rounded-full transition-transform duration-500 group-hover:rotate-45" aria-hidden><Arrow className="h-4 w-4" /></span>
          </TLink>
        </div>
      </section>
    </>
  );
}

type Story = NonNullable<ReturnType<typeof getProject>>["story"];

const servicesOf = (slugs: string[]) => services.filter((sv) => slugs.includes(sv.slug));

/** Case study narrative: editorial rows for the story, then the brief. Renders only what exists. */
function CaseStory({ story, client }: { story: Story; client: string }) {
  if (!story) return null;
  const rows: [string, string | undefined][] = [["The challenge", story.challenge], ["Our solution", story.solution], ["Our approach", story.approach]];
  const shown = rows.filter(([, v]) => v);
  const goals = story.objectives ?? [];
  if (!shown.length && !goals.length) return null;
  return (
    <section className="panel section" aria-labelledby="story-title">
      <div className="wrap">
        <SectionHead tag="The story" id="story-title" title={["How we built it", <span key="b">for {client}.</span>]} />
        {shown.length ? (
          <Rise as="ol" className="mt-10 divide-y divide-line border-y border-line">
            {shown.map(([k, v], i) => (
              <li key={k} className="group grid gap-4 py-8 md:grid-cols-12 md:gap-8 md:py-11">
                <span className="flex items-baseline gap-5 md:col-span-4">
                  <span aria-hidden className="text-[2.6rem] font-semibold leading-none tracking-[-0.05em] text-[#c9c9ce] transition-colors duration-500 group-hover:text-orange">{String(i + 1).padStart(2, "0")}</span>
                  <h3 className="text-[clamp(1.4rem,2.2vw,1.9rem)] font-medium leading-tight tracking-[-0.03em]">{k}</h3>
                </span>
                <p className="max-w-[62ch] text-[1.1rem] leading-relaxed text-[#3a3a40] md:col-span-8">{v}</p>
              </li>
            ))}
          </Rise>
        ) : null}
        {goals.length ? (
          <Rise>
            <div className="card-dark relative mt-10 overflow-hidden p-8 md:p-12">
              <span aria-hidden className="pointer-events-none absolute -bottom-24 -left-16 h-72 w-72 rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.32),transparent)] blur-3xl" />
              <div className="relative grid gap-8 lg:grid-cols-12">
                <div className="lg:col-span-4">
                  <p className="text-[.72rem] font-semibold uppercase tracking-[.18em] text-orange">The brief</p>
                  <h3 className="mt-4 text-[clamp(1.7rem,2.8vw,2.4rem)] font-medium leading-[1.05] tracking-[-0.04em] text-white">What {client} asked us for.</h3>
                </div>
                <ul className="grid gap-3 sm:grid-cols-2 lg:col-span-8">
                  {goals.map((g) => (
                    <li key={g} className="flex items-start gap-4 rounded-[1.1rem] bg-white/[.05] p-5 ring-1 ring-white/10">
                      <span className="mt-0.5 grid h-7 w-7 flex-none place-items-center rounded-full bg-orange text-white"><CheckIcon className="h-3.5 w-3.5" /></span>
                      <span className="text-[1.05rem] font-medium leading-snug text-white">{g}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Rise>
        ) : null}
      </div>
    </section>
  );
}
