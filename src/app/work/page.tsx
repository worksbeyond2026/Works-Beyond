import type { Metadata } from "next";
import { pageMetadata, breadcrumbSchema } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";
import { PageHeader } from "@/components/layout/PageHeader";
import { projects } from "@/content/work";
import { Accent } from "@/components/ui/HeadAccents";
import { WorkIndex } from "@/components/work/WorkIndex";
import { Testimonials } from "@/components/premium/Testimonials";

export const metadata: Metadata = pageMetadata({
  title: "Work — websites we've designed and built",
  description: `Client websites designed and developed by Works Beyond, including ${projects.map((p) => p.client).join(", ")}.`,
  path: "/work",
});

export default function WorkPage() {
  return (
    <>
      <JsonLd data={breadcrumbSchema([{ name: "Work", path: "/work" }])} />
      <PageHeader
        crumbs={[{ name: "Work", path: "/work" }]}
        eyebrow={`${projects.length} live websites`}
        lines={["Real businesses.", <span key="b">Real <Accent>websites.</Accent></span>]}
        intro="Finance, HR, food, brand activation and video — every site below is live, and every one was designed and developed by our studio."
      />
      <section className="pt-[var(--stack)]" aria-label="Projects">
        <WorkIndex projects={projects} />
      </section>
      <Testimonials />
    </>
  );
}
