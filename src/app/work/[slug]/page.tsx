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
      <JsonLd data={caseStudySchema({ slug: p.slug, client: p.client, url: p.url, summary: p.summary, about: p.about, industry: p.industry, image: p.shot.src, services: p.services })} />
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

          <div className="mt-5 grid gap-4 lg:grid-cols-12">
            <div className="card-dark p-8 md:p-10 lg:col-span-7">
              <h2 className="text-sm font-semibold uppercase tracking-[.08em] text-mist">The client</h2>
              <p className="mt-5 text-[clamp(1.35rem,2.2vw,1.9rem)] font-medium leading-snug tracking-[-0.02em]">{p.about}</p>
            </div>
            <dl className="card grid content-start gap-6 p-8 md:p-10 lg:col-span-5">
              <div>
                <dt className="text-sm font-semibold uppercase tracking-[.08em] text-slate">What we did</dt>
                <dd className="mt-3">
                  <ul className="grid gap-2.5">
                    {p.deliverables.map((d) => (
                      <li key={d} className="flex items-center gap-3 font-medium"><span className="grid h-6 w-6 place-items-center rounded-full bg-ink text-white"><CheckIcon className="h-3 w-3" /></span>{d}</li>
                    ))}
                  </ul>
                </dd>
              </div>
              <div className="border-t border-line pt-6">
                <dt className="text-sm font-semibold uppercase tracking-[.08em] text-slate">Industry</dt>
                <dd className="mt-2 font-medium">{p.industry}{p.location ? ` · ${p.location}` : ""}</dd>
              </div>
              <div className="border-t border-line pt-6">
                <dt className="text-sm font-semibold uppercase tracking-[.08em] text-slate">Live site</dt>
                <dd className="mt-2"><a href={p.url} target="_blank" rel="noopener noreferrer" className="link-u font-medium text-ember">{host}</a></dd>
              </div>
            </dl>
          </div>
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

/** Optional case-study narrative. Every block renders only when real, approved detail exists. */
function CaseStory({ story, client }: { story: Story; client: string }) {
  if (!story) return null;
  const prose: [string, string | undefined][] = [["The challenge", story.challenge], ["Our solution", story.solution], ["Our approach", story.approach]];
  const lists: [string, string[] | undefined][] = [["Objectives", story.objectives], ["Technologies", story.technologies], ["Verified outcomes", story.outcomes]];
  const shownProse = prose.filter(([, v]) => v);
  const shownLists = lists.filter(([, v]) => v?.length);
  if (!shownProse.length && !shownLists.length && !story.mobileShot) return null;
  return (
    <section className="section pt-0" aria-labelledby="story-title">
      <div className="wrap">
        <h2 id="story-title" className="sr-only">The {client} project</h2>
        <div className="grid gap-4 lg:grid-cols-12">
          <div className={`grid content-start gap-4 ${story.mobileShot ? "lg:col-span-8" : "lg:col-span-12 lg:grid-cols-3"}`}>
            {shownProse.map(([k, v], i) => (
              <article key={k} className="card p-8 md:p-10">
                <p className="text-sm font-semibold uppercase tracking-[.08em] text-slate"><span className="mr-3 text-[#66666d]">{String(i + 1).padStart(2, "0")}</span>{k}</p>
                <p className="mt-4 text-[1.08rem] leading-relaxed">{v}</p>
              </article>
            ))}
            {shownLists.length ? (
              <dl className={`card grid gap-6 p-8 md:p-10 ${story.mobileShot ? "" : "lg:col-span-3"} ${shownLists.length > 1 ? "md:grid-cols-3" : ""}`}>
                {shownLists.map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-sm font-semibold uppercase tracking-[.08em] text-slate">{k}</dt>
                    <dd className="mt-4"><ul className={`grid gap-3 ${shownLists.length > 1 ? "" : "sm:grid-cols-2 lg:grid-cols-4"}`}>{v!.map((x) => <li key={x} className="flex items-start gap-3 font-medium"><span className="mt-0.5 grid h-6 w-6 flex-none place-items-center rounded-full bg-orange text-white"><CheckIcon className="h-3 w-3" /></span>{x}</li>)}</ul></dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </div>
          {story.mobileShot ? (
            <div className="card-dark grid place-items-center p-8 lg:col-span-4">
              {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP screenshot */}
              <img src={story.mobileShot.src} alt={story.mobileShot.alt} width={390} height={844} loading="lazy" decoding="async" className="w-full max-w-[16rem] rounded-[1.6rem] shadow-[0_30px_60px_-30px_#000]" />
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
