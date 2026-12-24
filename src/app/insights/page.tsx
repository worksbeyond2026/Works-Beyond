import type { Metadata } from "next";
import { articles } from "@/content/insights";
import { pageMetadata, breadcrumbSchema, webPageSchema, itemListSchema } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";
import { PageHeader } from "@/components/layout/PageHeader";
import { TLink } from "@/components/motion/PageTransition";
import { Rise } from "@/components/motion/SplitReveal";
import { Arrow, Button } from "@/components/ui/Button";

export const metadata: Metadata = pageMetadata({
  title: "Insights: notes on brand, web, marketing & AI",
  description: "Plain language guides for business owners: website pricing, local search, branding, marketing and automation, from the Works Beyond studio.",
  path: "/insights",
});

const sorted = [...articles].sort((a, b) => b.date.localeCompare(a.date));
const fmt = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

export default function InsightsPage() {
  return (
    <>
      <JsonLd data={breadcrumbSchema([{ name: "Insights", path: "/insights" }])} />
      <JsonLd data={webPageSchema({ type: "CollectionPage", name: "Works Beyond insights", description: String(metadata.description), path: "/insights" })} />
      <JsonLd data={itemListSchema("Insights", articles.map((a) => ({ name: a.title, path: `/insights/${a.slug}` })))} />
      <PageHeader
        crumbs={[{ name: "Insights", path: "/insights" }]}
        eyebrow="Insights"
        lines={["Notes from", "the studio."]}
        intro="Short, practical guides for people running a business, written so you can act on them today."
      />
      <section className="section" aria-label="All notes">
        <Rise as="ul" className="wrap grid gap-4 lg:grid-cols-12">
          {sorted.map((a, i) => {
            const lead = i === 0;
            return (
              <li key={a.slug} className={lead ? "lg:col-span-12" : "lg:col-span-6"}>
                <TLink
                  href={`/insights/${a.slug}`}
                  className={`group relative flex h-full flex-col overflow-hidden transition-transform duration-700 ease-[cubic-bezier(.16,1,.3,1)] hover:-translate-y-1.5 ${lead ? "panel-dark rounded-[1.75rem] p-7 sm:p-10 md:p-14" : "card p-7 md:p-10"}`}
                >
                  {lead ? (
                    <span aria-hidden className="pointer-events-none absolute inset-0">
                      <span className="absolute -right-[10%] -top-[40%] h-[120%] w-[50%] rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.35),transparent)] blur-3xl transition-opacity duration-700 group-hover:opacity-100 md:opacity-70" />
                      <span className="ws-grid absolute inset-0" />
                    </span>
                  ) : null}
                  <span aria-hidden className={`pointer-events-none absolute right-6 top-4 select-none font-semibold leading-none tracking-[-0.07em] md:right-10 ${lead ? "grad-faint-dark text-[clamp(6rem,14vw,12rem)]" : "grad-faint text-[clamp(4.5rem,8vw,6.5rem)]"}`}>{String(i + 1).padStart(2, "0")}</span>

                  <span className="relative flex flex-wrap items-center gap-2.5 text-sm">
                    {lead ? <span className="rounded-full bg-ember px-3 py-1 font-semibold text-white">Latest</span> : null}
                    <span className={`rounded-full px-3 py-1 font-medium ${lead ? "bg-white/[.08] text-white/85" : "bg-[#f1f1f3]"}`}>{a.topic}</span>
                    <span className={lead ? "text-white/50" : "text-slate"}>{a.readMinutes} min read · <time dateTime={a.date}>{fmt(a.date)}</time></span>
                  </span>

                  <h2 className={`relative mt-8 max-w-[22ch] font-medium leading-[1.06] tracking-[-0.035em] ${lead ? "text-[clamp(1.9rem,4vw,3.6rem)] text-white md:mt-14" : "text-[clamp(1.45rem,2.2vw,2rem)] md:mt-12"}`}>{a.title}</h2>
                  <p className={`relative mt-4 max-w-[60ch] leading-relaxed ${lead ? "text-[1.06rem] text-mist" : "text-slate"}`}>{a.description}</p>

                  <span className={`relative mt-auto inline-flex items-center gap-3 pt-8 font-semibold ${lead ? "text-white" : ""}`}>
                    Read the note
                    <span aria-hidden className={`grid h-10 w-10 place-items-center rounded-full transition-all duration-500 group-hover:rotate-45 ${lead ? "bg-orange text-white" : "btn-dark"}`}><Arrow className="h-3 w-3" /></span>
                  </span>
                </TLink>
              </li>
            );
          })}

          <li className="lg:col-span-12">
            <div className="card relative grid gap-6 overflow-hidden p-7 md:grid-cols-12 md:items-center md:p-10">
              <span aria-hidden className="pointer-events-none absolute -left-[5%] -top-1/2 h-[200%] w-[30%] rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.16),transparent)] blur-3xl" />
              <p className="relative text-[clamp(1.3rem,2vw,1.7rem)] font-medium leading-snug tracking-[-0.02em] md:col-span-8">Have a question you&apos;d like answered? <span className="text-slate">Send it in. The best ones become the next note.</span></p>
              <div className="relative md:col-span-4 md:justify-self-end"><Button href="/contact" variant="orange" arrow>Ask the studio</Button></div>
            </div>
          </li>
        </Rise>
      </section>
    </>
  );
}
