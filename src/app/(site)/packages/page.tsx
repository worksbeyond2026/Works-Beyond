import type { Metadata } from "next";
import { pageMetadata, breadcrumbSchema, webPageSchema } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";
import { PageHeader } from "@/components/layout/PageHeader";
import { Accent } from "@/components/ui/HeadAccents";
import { Button } from "@/components/ui/Button";
import { PackageTabs } from "@/components/packages/PackageTabs";
import { whatsappHref } from "@/config/site";

export const metadata: Metadata = pageMetadata({
  title: "Packages and Pricing: Websites, Reels and Meta Ads",
  description: "Website packages from ₹4,999 with free SSL and 1 year hosting, reels from ₹699, AI avatar reels and Meta ads management from ₹5,999 a month.",
  path: "/packages",
});

export default function PackagesPage() {
  const wa = whatsappHref("Hi Works Beyond, can you help me choose the right package?");
  return (
    <>
      <JsonLd data={breadcrumbSchema([{ name: "Packages", path: "/packages" }])} />
      <JsonLd data={webPageSchema({ type: "WebPage", name: "Works Beyond packages and pricing", description: String(metadata.description), path: "/packages" })} />
      <PageHeader
        crumbs={[{ name: "Packages", path: "/packages" }]}
        eyebrow="Packages"
        lines={[<span key="a">Clear prices.</span>, <span key="b">Everything <Accent>included.</Accent></span>]}
        intro="Pick a package and we handle the rest. Every price is upfront, and every package comes with complimentary extras."
      />

      <div className="pt-[clamp(1rem,2.5vw,1.75rem)]">
        <PackageTabs />
      </div>

      <section className="section pt-0" aria-labelledby="pk-help">
        <div className="wrap">
          <div className="card flex flex-col items-start gap-6 p-7 md:flex-row md:items-center md:justify-between md:p-10">
            <div>
              <h2 id="pk-help" className="t-3">Not sure which package fits?</h2>
              <p className="mt-2 max-w-[52ch] text-slate">Tell us about your business on WhatsApp and we will suggest the right one.</p>
            </div>
            <div className="flex flex-wrap gap-3">
              {wa ? <Button href={wa} external variant="orange" arrow>Chat on WhatsApp</Button> : null}
              <Button href="/contact" variant="ghost">Send an enquiry</Button>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
