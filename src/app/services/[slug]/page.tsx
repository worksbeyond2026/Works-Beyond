/* eslint-disable @next/next/no-img-element -- pre-sized WebP renders */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { services, getService } from "@/content/services";
import { serviceVisual, heroSlides } from "@/content/showcase";
import { pageMetadata, breadcrumbSchema, serviceSchema, faqSchema, webPageSchema, serviceId } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";
import { TLink } from "@/components/motion/PageTransition";
import { SplitReveal, Rise } from "@/components/motion/SplitReveal";
import { Button, Tag } from "@/components/ui/Button";
import { ServiceCard } from "@/components/ui/ServiceCard";
import { Aurora, SectionHead, FaqList } from "@/components/ui/Blocks";
import { CheckIcon, StepIcon } from "@/components/ui/Icons";
import { projectsFor } from "@/content/work";

/** Fully prerendered from generateStaticParams; the page reads `params`, so navigation waits for it. */
export const instant = false;

export function generateStaticParams() {
  return services.map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const s = getService(slug);
  if (!s) return {};
  return pageMetadata({ title: s.seo.title, description: s.seo.description, path: `/services/${s.slug}`, image: `/services/${s.slug}/opengraph-image` });
}

export default async function ServicePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const s = getService(slug);
  if (!s) notFound();
  const path = `/services/${s.slug}`;
  const index = services.findIndex((x) => x.slug === s.slug);
  const work = projectsFor(s.slug);
  const related = s.related.map(getService).filter((x) => x !== undefined);
  const visual = serviceVisual[s.slug];
  const accent = heroSlides.find((h) => h.service === s.slug)?.accent;

  return (
    <>
      <JsonLd data={breadcrumbSchema([{ name: "Services", path: "/services" }, { name: s.name, path }])} />
      <JsonLd data={webPageSchema({ name: s.seo.title, description: s.seo.description, path, about: serviceId(s.slug) })} />
      <JsonLd data={serviceSchema({ slug: s.slug, name: s.name, description: s.seo.description, capabilities: s.capabilities, work: projectsFor(s.slug) })} />
      {s.faqs.length ? <JsonLd data={faqSchema(s.faqs)} /> : null}

      {/* Opening */}
      <section className="pt-3 md:pt-4">
        <div className="panel relative overflow-hidden pb-[clamp(3rem,6vw,5rem)] pt-[calc(var(--header-h)+clamp(2rem,5vw,4rem))]">
          <Aurora variant="side" />
          <div className="wrap relative">
            <nav aria-label="Breadcrumb" className="mb-10 text-sm text-slate">
              <ol className="flex flex-wrap items-center gap-2">
                <li><TLink href="/" className="link-u">Home</TLink></li>
                <li className="flex items-center gap-2"><span aria-hidden>/</span><TLink href="/services" className="link-u">Services</TLink></li>
                <li className="flex items-center gap-2"><span aria-hidden>/</span><span aria-current="page" className="font-medium text-ink">{s.name}</span></li>
              </ol>
            </nav>
            <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-6">
                <Tag>Service {String(index + 1).padStart(2, "0")} / {String(services.length).padStart(2, "0")}</Tag>
                <SplitReveal as="h1" trigger="load" className="t-1 grad mt-6 [overflow-wrap:anywhere]" lines={accent ? [s.name, accent] : [s.name]} />
                <p className="lead mt-7 text-slate">{s.promise}</p>
                <div className="mt-10 flex flex-wrap gap-3">
                  <Button href={`/contact?service=${s.slug}`} arrow>Start a project</Button>
                  <Button href="/work" variant="light">See our work</Button>
                </div>
              </div>
              <div className="lg:col-span-6">
                <div className="card relative overflow-hidden p-6 md:p-10">
                  <span aria-hidden className="absolute bottom-[10%] left-1/2 h-[22%] w-[60%] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,rgb(255_82_30/.35),transparent)] blur-2xl" />
                  {visual ? (
                    <img
                      src={visual.image.src}
                      srcSet={`${visual.image.small} 720w, ${visual.image.src} ${visual.image.w}w`}
                      sizes="(min-width: 1024px) 45vw, 90vw"
                      width={visual.image.w}
                      height={visual.image.h}
                      alt={s.object.alt}
                      fetchPriority="high"
                      className="float relative mx-auto aspect-[1.08] w-full max-w-[32rem] object-contain drop-shadow-[0_30px_30px_rgb(13_13_15/.18)]"
                    />
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Why it matters */}
      <section className="section" aria-labelledby="why-title">
        <div className="wrap">
          <div className="grid gap-10 lg:grid-cols-12">
            <SectionHead tag="Why it matters" id="why-title" className="lg:col-span-6" title={["What changes", "for your business."]} />
            <div className="grid content-end gap-5 text-[1.08rem] text-slate lg:col-span-6">
              {s.intro.map((p) => <p key={p.slice(0, 24)}>{p}</p>)}
            </div>
          </div>
          <Rise className="mt-9 md:mt-11 grid gap-4 md:grid-cols-3">
            {s.outcomes.map((o, i) => (
              <div key={o.title} className="card p-8">
                <span className={i === 0 ? "icon-chip" : "icon-chip-dark"}><CheckIcon className="h-5 w-5" /></span>
                <h3 className="t-3 mt-8">{o.title}</h3>
                <p className="mt-3 text-slate">{o.body}</p>
              </div>
            ))}
          </Rise>
        </div>
      </section>

      {/* Scope */}
      <section className="panel-dark section" aria-labelledby="scope-title">
        <div className="wrap grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <SectionHead tag="Scope" id="scope-title" title={["What’s", "included."]} intro="Every engagement is scoped to what you need. These are the pieces we most often bring together." />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
            <div className="rounded-[1.5rem] bg-white/[.04] p-7 shadow-[inset_0_1px_0_rgb(255_255_255/.06)]">
              <h3 className="text-sm font-semibold uppercase tracking-[.08em] text-mist">Capabilities</h3>
              <ul className="mt-5 grid gap-3">
                {s.capabilities.map((c) => <li key={c} className="flex items-start gap-3"><span className="mt-1 grid h-5 w-5 flex-none place-items-center rounded-full bg-orange text-white"><CheckIcon className="h-3 w-3" /></span>{c}</li>)}
              </ul>
            </div>
            <div className="rounded-[1.5rem] bg-white/[.04] p-7 shadow-[inset_0_1px_0_rgb(255_255_255/.06)]">
              <h3 className="text-sm font-semibold uppercase tracking-[.08em] text-mist">You receive</h3>
              <ul className="mt-5 grid gap-3">
                {s.deliverables.map((d) => <li key={d} className="flex items-start gap-3"><span className="mt-1 grid h-5 w-5 flex-none place-items-center rounded-full bg-white text-ink"><CheckIcon className="h-3 w-3" /></span>{d}</li>)}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Approach */}
      <section className="section" aria-labelledby="approach-title">
        <div className="wrap">
          <SectionHead tag="Approach" id="approach-title" title={["How we", "work on it."]} />
          <ol className="mt-9 md:mt-11 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {s.approach.map((a, i) => (
              <li key={a.title} className="card flex flex-col p-7">
                <div className="flex items-start justify-between">
                  <span className={i === 0 ? "icon-chip" : "icon-chip-dark"}><StepIcon i={i} /></span>
                  <span className="text-[2.4rem] font-medium leading-none tracking-[-0.04em] text-[#939399]" aria-hidden>{String(i + 1).padStart(2, "0")}</span>
                </div>
                <h3 className="t-3 mt-10">{a.title}</h3>
                <p className="mt-3 text-slate">{a.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* FAQ */}
      {s.faqs.length ? (
        <section className="panel section" aria-labelledby="faq-title">
          <div className="wrap grid gap-12 lg:grid-cols-12">
            <SectionHead tag="FAQs" id="faq-title" className="lg:col-span-5" title={["Questions,", "answered."]} />
            <FaqList items={s.faqs} className="lg:col-span-7" />
          </div>
        </section>
      ) : null}

      {/* Selected work: only real projects that used this service */}
      {work.length ? (
        <section className="section pb-0" aria-labelledby="work-title">
          <div className="wrap">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <SectionHead tag="Selected work" id="work-title" title={["Built by us,", "live today."]} />
              <Button href="/work" variant="light" arrow>All work</Button>
            </div>
            <ul className="mt-9 md:mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {work.slice(0, 3).map((p) => (
                <li key={p.slug}>
                  <TLink href={`/work/${p.slug}`} className="group block rounded-[1.5rem] bg-white p-2.5 shadow-[0_1px_2px_rgb(13_13_15/.05),0_24px_48px_-32px_rgb(13_13_15/.45)] transition-transform duration-500 hover:-translate-y-1">
                    <img src={p.shot.small} alt={p.shot.alt} width={720} height={450} loading="lazy" decoding="async" className="block aspect-[16/10] w-full rounded-[1.1rem] object-cover object-top" />
                    <span className="flex items-center justify-between gap-3 px-2.5 pb-1.5 pt-4">
                      <span className="min-w-0">
                        <span className="block font-semibold tracking-[-0.02em]">{p.client}</span>
                        <span className="block text-sm text-slate">{p.industry}</span>
                      </span>
                      <span aria-hidden className="grid h-10 w-10 flex-none place-items-center rounded-full bg-canvas text-ink transition-colors duration-300 group-hover:bg-ink group-hover:text-white">&#8599;</span>
                    </span>
                  </TLink>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {/* Related */}
      {related.length ? (
        <section className="section pb-0" aria-labelledby="related-title">
          <div className="wrap">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <SectionHead tag="Related" id="related-title" title={["Often paired", "with this."]} />
              <Button href="/services" variant="light" arrow>All services</Button>
            </div>
            <div className="mt-9 md:mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {related.map((r) => <ServiceCard key={r.slug} s={r} i={services.indexOf(r)} />)}
            </div>
          </div>
        </section>
      ) : null}
    </>
  );
}
