/* eslint-disable @next/next/no-img-element -- small pre-sized WebP portraits */
import { publishedTestimonials } from "@/content/testimonials";
import { projects } from "@/content/work";
import { SectionHead } from "@/components/ui/Blocks";
import { TLink } from "@/components/motion/PageTransition";

/**
 * Client voices. Renders nothing until content/testimonials.ts holds approved entries,
 * so the site never shows placeholder or invented praise.
 */
export function Testimonials({ className = "" }: { className?: string }) {
  const items = publishedTestimonials();
  if (!items.length) return null;
  return (
    <section className={`section ${className}`} aria-labelledby="voices-title">
      <div className="wrap">
        <SectionHead tag="Client voices" id="voices-title" title={["In their", "own words."]} />
        <ul className="mt-9 grid gap-4 md:mt-10 md:grid-cols-2 lg:grid-cols-3">
          {items.map((t, i) => {
            const project = t.project ? projects.find((p) => p.slug === t.project) : undefined;
            return (
              <li key={`${t.name}-${i}`} className={i === 0 ? "card-dark flex flex-col p-8 md:p-9" : "card flex flex-col p-8 md:p-9"}>
                {t.video ? (
                  <video className="mb-6 aspect-video w-full rounded-[1rem] object-cover" controls preload="none" poster={t.video.poster}>
                    <source src={t.video.src} />
                    {t.video.captions ? <track kind="captions" src={t.video.captions} srcLang="en" label="English" default /> : null}
                  </video>
                ) : null}
                <blockquote className="flex-1">
                  <p className={`text-[1.12rem] font-medium leading-relaxed tracking-[-0.01em] ${i === 0 ? "text-white" : ""}`}>
                    <span aria-hidden className="mr-1 font-serif text-3xl leading-none text-orange">&ldquo;</span>
                    {t.quote}
                  </p>
                </blockquote>
                <footer className="mt-7 flex items-center gap-4">
                  {t.photo ? <img src={t.photo} alt="" width={48} height={48} loading="lazy" decoding="async" className="h-12 w-12 flex-none rounded-full object-cover" /> : null}
                  <span className="min-w-0">
                    <span className={`block font-semibold ${i === 0 ? "text-white" : ""}`}>{t.name}</span>
                    <span className={`block text-sm ${i === 0 ? "text-mist" : "text-slate"}`}>
                      {[t.role, t.business].filter(Boolean).join(", ")}
                      {project ? <> · <TLink href={`/work/${project.slug}`} className="link-u">See the project</TLink></> : null}
                    </span>
                  </span>
                </footer>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
