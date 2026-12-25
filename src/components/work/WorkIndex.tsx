/* eslint-disable @next/next/no-img-element -- pre-sized WebP screenshots */
import { TLink } from "@/components/motion/PageTransition";
import { Rise } from "@/components/motion/SplitReveal";
import type { Project } from "@/content/work";
import { whatsappHref } from "@/config/site";

const host = (u: string) => u.replace(/^https?:\/\//, "").replace(/\/$/, "");

/**
 * The full portfolio as an editorial index: one project per chapter, screen
 * and story side by side, alternating sides as you read down the page.
 */
export function WorkIndex({ projects }: { projects: Project[] }) {
  return (
    <ol className="grid gap-[var(--stack)]">
      {projects.map((p, i) => {
        const flip = i % 2 === 1;
        const no = String(i + 1).padStart(2, "0");
        return (
          <li key={p.slug} className="wi-row panel group relative overflow-hidden">
            <Rise className="grid items-center gap-8 p-4 sm:p-6 md:p-8 lg:grid-cols-12 lg:gap-12 lg:p-10">
              {/* screen */}
              <TLink href={`/work/${p.slug}`} className={`relative block lg:col-span-7 ${flip ? "lg:order-2" : ""}`} aria-label={`${p.client} case study`}>
                <div className="wi-screen relative overflow-hidden rounded-[1.25rem] bg-[#ececee] p-1.5 shadow-[inset_0_0_0_1px_rgb(13_13_15/.06),0_30px_60px_-34px_rgb(13_13_15/.45)] md:rounded-[1.6rem] md:p-2">
                  <div className="flex items-center gap-2 px-3 pb-2 pt-1">
                    <span className="flex gap-1.5" aria-hidden>
                      <i className="h-2.5 w-2.5 rounded-full bg-ink/15" />
                      <i className="h-2.5 w-2.5 rounded-full bg-ink/15" />
                      <i className="h-2.5 w-2.5 rounded-full bg-orange" />
                    </span>
                    <span className="mx-auto truncate rounded-full bg-white px-3 py-0.5 text-xs text-slate shadow-[0_1px_2px_rgb(13_13_15/.06)]">{host(p.url)}</span>
                    <span className="w-8" aria-hidden />
                  </div>
                  <div className="overflow-hidden rounded-[.95rem] md:rounded-[1.2rem]">
                    <img
                      src={p.shot.small}
                      srcSet={`${p.shot.small} 720w, ${p.shot.src} 1440w`}
                      sizes="(min-width: 1024px) 56vw, calc(100vw - 3rem)"
                      width={1440}
                      height={900}
                      alt={p.shot.alt}
                      loading={i < 1 ? "eager" : "lazy"}
                      fetchPriority={i < 1 ? "high" : "auto"}
                      decoding="async"
                      className="block aspect-[16/10] w-full object-cover object-top transition-transform duration-[1.4s] ease-[cubic-bezier(.16,1,.3,1)] group-hover:scale-[1.035]"
                    />
                  </div>
                </div>
                <span aria-hidden className="pointer-events-none absolute -top-2 h-4 w-4 rounded-full bg-orange shadow-[0_0_0_5px_rgb(242_82_29/.14),0_0_22px_#f2521d] transition-transform duration-700 group-hover:-translate-y-1 group-hover:translate-x-1 md:h-5 md:w-5" style={flip ? { left: "-0.5rem" } : { right: "-0.5rem" }} />
              </TLink>

              {/* story */}
              <div className={`relative min-w-0 lg:col-span-5 ${flip ? "lg:order-1" : ""}`}>
                <span aria-hidden className="wi-no pointer-events-none absolute -top-[.35em] right-0 select-none text-[clamp(5rem,11vw,9.5rem)] font-semibold leading-none tracking-[-0.06em]">{no}</span>
                <p className="relative text-[.72rem] font-semibold uppercase tracking-[.18em] text-ember">
                  {p.industry}{p.location ? <span className="text-slate"> · {p.location}</span> : null}
                </p>
                <h2 className="relative mt-3 text-[clamp(2rem,3.6vw,3.25rem)] font-medium leading-[1.02] tracking-[-0.04em]">{p.client}</h2>
                <p className="relative mt-4 text-[1.05rem] leading-relaxed text-slate">{p.about}</p>
                <dl className="relative mt-6 grid gap-1 border-t border-line pt-5">
                  <dt className="text-xs font-semibold uppercase tracking-[.1em] text-slate">What we built</dt>
                  <dd className="mt-2 flex flex-wrap gap-2">
                    {p.deliverables.slice(0, 4).map((d) => <span key={d} className="rounded-full bg-[#ececee] px-3 py-1.5 text-sm font-medium">{d}</span>)}
                    {p.deliverables.length > 4 ? <span className="rounded-full border border-line px-3 py-1.5 text-sm font-medium text-slate">+{p.deliverables.length - 4} more</span> : null}
                  </dd>
                </dl>
                <div className="relative mt-7 flex flex-wrap gap-2.5">
                  <TLink href={`/work/${p.slug}`} className="btn btn-dark">Read the case study <span aria-hidden>↗</span></TLink>
                  <a href={p.url} target="_blank" rel="noopener noreferrer" className="btn btn-light">
                    Visit {host(p.url)}<span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </div>
              </div>
            </Rise>
          </li>
        );
      })}
      <NextChapter no={String(projects.length + 1).padStart(2, "0")} count={projects.length} flip={projects.length % 2 === 1} />
    </ol>
  );
}

/** The open chapter at the end of the list: an empty, waiting browser for the visitor's own site. */
function NextChapter({ no, count, flip }: { no: string; count: number; flip: boolean }) {
  const wa = whatsappHref("Hi Works Beyond, I'd like my website to be your next project.");
  return (
    <li className="panel-dark group relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute -right-[10%] -top-[30%] h-[80%] w-[60%] rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.35),transparent)] blur-3xl" />
      <Rise className="relative grid items-center gap-8 p-4 sm:p-6 md:p-8 lg:grid-cols-12 lg:gap-12 lg:p-10">
        {/* the empty screen */}
        <div className={`relative lg:col-span-7 ${flip ? "lg:order-2" : ""}`}>
          <div className="relative overflow-hidden rounded-[1.25rem] bg-[#1b1b20] p-1.5 shadow-[inset_0_0_0_1px_rgb(255_255_255/.08),0_40px_70px_-34px_#000] md:rounded-[1.6rem] md:p-2">
            <div className="flex items-center gap-2 px-3 pb-2 pt-1">
              <span className="flex gap-1.5" aria-hidden>
                <i className="h-2.5 w-2.5 rounded-full bg-white/15" />
                <i className="h-2.5 w-2.5 rounded-full bg-white/15" />
                <i className="h-2.5 w-2.5 rounded-full bg-orange shadow-[0_0_8px_#f2521d]" />
              </span>
              <span className="mx-auto flex items-center rounded-full bg-white/[.06] px-3 py-0.5 text-xs text-white/60">
                yourbrand.com<span aria-hidden className="wn-caret ml-0.5 inline-block h-3.5 w-px bg-orange" />
              </span>
              <span className="w-8" aria-hidden />
            </div>
            <div className="relative aspect-[16/10] overflow-hidden rounded-[.95rem] bg-[#f4f4f6] p-[5%] md:rounded-[1.2rem]">
              <div aria-hidden className="flex items-center justify-between">
                <span className="wn-skel block h-[6%] min-h-3 w-[18%]" />
                <span className="flex w-[40%] gap-[6%]"><span className="wn-skel block h-3 flex-1" /><span className="wn-skel block h-3 flex-1" /><span className="wn-skel block h-3 flex-1" /></span>
              </div>
              <div aria-hidden className="mt-[8%] grid grid-cols-[1.2fr_1fr] gap-[5%]">
                <div className="grid content-start gap-3">
                  <span className="wn-skel block h-5 w-[90%] md:h-7" />
                  <span className="wn-skel block h-5 w-[70%] md:h-7" />
                  <span className="wn-skel mt-2 block h-2.5 w-full" />
                  <span className="wn-skel block h-2.5 w-[85%]" />
                  <span className="mt-2 block h-6 w-[38%] rounded-full bg-orange/80 md:h-8" />
                </div>
                <span className="wn-skel block aspect-[4/3] w-full !rounded-[1rem]" />
              </div>
              <div className="absolute inset-0 grid place-items-center">
                <span className="rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-white shadow-[0_18px_40px_-14px_rgb(13_13_15/.6)] md:text-base">Your website, here.</span>
              </div>
            </div>
          </div>
          <span aria-hidden className="pointer-events-none absolute -top-2 h-4 w-4 rounded-full bg-orange shadow-[0_0_0_5px_rgb(242_82_29/.14),0_0_22px_#f2521d] md:h-5 md:w-5" style={flip ? { left: "-0.5rem" } : { right: "-0.5rem" }} />
        </div>

        {/* the invitation */}
        <div className={`relative min-w-0 lg:col-span-5 ${flip ? "lg:order-1" : ""}`}>
          <span aria-hidden className="pointer-events-none absolute -top-[.35em] right-0 select-none bg-[linear-gradient(180deg,rgb(242_82_29/.35),rgb(242_82_29/0)_85%)] bg-clip-text text-[clamp(5rem,11vw,9.5rem)] font-semibold leading-none tracking-[-0.06em] text-transparent">{no}</span>
          <p className="relative text-[.72rem] font-semibold uppercase tracking-[.18em] text-orange-2">Still counting · {count} live and growing</p>
          <h2 className="relative mt-3 text-[clamp(2rem,3.6vw,3.25rem)] font-medium leading-[1.02] tracking-[-0.04em]">Next could be <span className="grad-orange">yours.</span></h2>
          <p className="relative mt-4 text-[1.05rem] leading-relaxed text-white/60">Chapter {no} is still unwritten. Tell us about your business and where you want it to go. We reply personally, usually within one working day.</p>
          <div className="relative mt-7 flex flex-wrap gap-2.5">
            <TLink href="/contact" className="btn btn-orange">Start your project <span aria-hidden>↗</span></TLink>
            {wa ? <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-light">WhatsApp us<span className="sr-only"> (opens in a new tab)</span></a> : null}
          </div>
        </div>
      </Rise>
    </li>
  );
}
