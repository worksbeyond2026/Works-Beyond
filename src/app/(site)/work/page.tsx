import type { Metadata } from "next";
import { pageMetadata, breadcrumbSchema, webPageSchema, itemListSchema } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";
import { PageHeader } from "@/components/layout/PageHeader";
import { projects } from "@/content/work";
import { Accent } from "@/components/ui/HeadAccents";
import { WorkIndex } from "@/components/work/WorkIndex";
import { Testimonials } from "@/components/premium/Testimonials";

export const metadata: Metadata = pageMetadata({
  title: "Portfolio: Branding, Website & Marketing Work",
  description: `Case studies of brands, websites, apps and marketing delivered end to end by Works Beyond for ${projects.map((p) => p.client).join(", ")}.`,
  path: "/work",
});

export default function WorkPage() {
  return (
    <>
      <JsonLd data={breadcrumbSchema([{ name: "Work", path: "/work" }])} />
      <JsonLd data={webPageSchema({ type: "CollectionPage", name: "Works Beyond portfolio", description: String(metadata.description), path: "/work" })} />
      <JsonLd data={itemListSchema("Client websites", projects.map((p) => ({ name: p.client, path: `/work/${p.slug}` })))} />
      <PageHeader
        crumbs={[{ name: "Work", path: "/work" }]}
        eyebrow={`${projects.length} live websites`}
        lines={["Real businesses.", <span key="b">Real <Accent>websites.</Accent></span>]}
        intro="Video, food, events, finance, HR and education. Every site below is live, and every one was designed and developed by our studio."
      />
      <section className="pt-[var(--stack)]" aria-label="Projects">
        <WorkIndex projects={projects} />
      </section>
      <Testimonials />
    </>
  );
}
