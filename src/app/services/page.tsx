import type { Metadata } from "next";
import { services } from "@/content/services";
import { pageMetadata, breadcrumbSchema, webPageSchema, itemListSchema } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";
import { PageHeader } from "@/components/layout/PageHeader";
import { ServiceIndex } from "@/components/premium/ServiceIndex";
import { SectionHead } from "@/components/ui/Blocks";
import { Accent } from "@/components/ui/HeadAccents";
import { Button } from "@/components/ui/Button";
import { Rise } from "@/components/motion/SplitReveal";

export const metadata: Metadata = pageMetadata({
  title: "Our Services: Web Design, Branding, Apps, Video & AI",
  description:
    "Brand identity, UI/UX, websites, mobile apps, custom software, AI automation, video and digital marketing, from one Hyderabad studio.",
  path: "/services",
});

export default function ServicesPage() {
  return (
    <>
      <JsonLd data={breadcrumbSchema([{ name: "Services", path: "/services" }])} />
      <JsonLd data={webPageSchema({ type: "CollectionPage", name: "Works Beyond services", description: String(metadata.description), path: "/services" })} />
      <JsonLd data={itemListSchema("Services", services.map((s) => ({ name: s.name, path: `/services/${s.slug}` })))} />
      <PageHeader
        crumbs={[{ name: "Services", path: "/services" }]}
        eyebrow="What we do"
        lines={["Eight crafts.", "One studio."]}
        intro="Pick one, or bring us the whole idea. Every discipline shares the same brief, the same brand and the same standard."
      />
      <section className="panel-dark section relative overflow-clip" aria-labelledby="index-title">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <span className="absolute -left-[12%] -top-[15%] h-[55%] w-[50%] rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.22),transparent)] blur-3xl" />
          <span className="ws-grid absolute inset-0" />
        </div>
        <div className="wrap relative">
          <div className="mb-8 grid gap-6 md:mb-12 lg:grid-cols-12 lg:items-end">
            <SectionHead tag="The index" id="index-title" className="lg:col-span-7" title={["Every craft,", <span key="b">one <Accent>standard.</Accent></span>]} />
            <p className="lead text-white/60 lg:col-span-5">Choose a craft to see what we do, how we do it and what you get at the end.</p>
          </div>
          <ServiceIndex items={services} />
        </div>
      </section>

      {/* help choosing */}
      <section className="section" aria-labelledby="mix-title">
        <div className="wrap">
          <Rise className="card relative grid gap-8 overflow-hidden p-6 sm:p-10 md:grid-cols-12 md:items-center md:p-14">
            <span aria-hidden className="pointer-events-none absolute -right-[10%] -top-1/2 h-[140%] w-[45%] rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.2),transparent)] blur-3xl" />
            <div className="relative md:col-span-7">
              <h2 id="mix-title" className="t-2 grad">Not sure which you need?</h2>
              <p className="lead mt-4 text-slate">Tell us the goal (more enquiries, a new launch, less manual work) and we&apos;ll recommend the mix of crafts that gets you there, with a written scope before anything starts.</p>
            </div>
            <div className="relative flex flex-wrap gap-3 md:col-span-5 md:justify-end">
              <Button href="/contact" variant="orange" arrow>Start a project</Button>
              <Button href="/process" variant="light">See our process</Button>
            </div>
          </Rise>
        </div>
      </section>
    </>
  );
}
