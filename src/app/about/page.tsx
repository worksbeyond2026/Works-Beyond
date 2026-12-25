/* eslint-disable @next/next/no-img-element -- pre-sized transparent WebP renders */
import type { Metadata } from "next";
import { pageMetadata, breadcrumbSchema, webPageSchema } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";
import { PageHeader } from "@/components/layout/PageHeader";
import { Rise } from "@/components/motion/SplitReveal";
import { Button } from "@/components/ui/Button";
import { SectionHead } from "@/components/ui/Blocks";
import { LivingMark } from "@/components/premium/LivingMark";
import { Accent } from "@/components/ui/HeadAccents";
import { serviceVisual } from "@/content/showcase";
import { TLink } from "@/components/motion/PageTransition";
import { services } from "@/content/services";
import { projects } from "@/content/work";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = pageMetadata({
  title: "About Us: Creative & Technology Studio in Hyderabad",
  description: "Works Beyond is a Hyderabad creative and technology studio bringing brand, design, engineering, video, marketing and AI automation together under one roof.",
  path: "/about",
});

const facts = [
  { value: String(services.length).padStart(2, "0"), label: "Crafts under one roof", note: "Brand, design, web, apps, software, AI, video and marketing.", href: "/services", cta: "Explore our services" },
  { value: String(projects.length).padStart(2, "0"), label: "Client websites live", note: "Video, food, events, finance, HR and education.", href: "/work", cta: "See the work" },
  { value: "Any", label: "Language, any industry", note: "We create in the language your customers speak, for every kind of business." },
  { value: "01", label: "Point of contact", note: "One person who knows your whole project." },
];

const beliefs = [
  { title: "Ideas deserve follow through", body: "Most ideas don't fail for lack of imagination. They fail in the handoffs. We keep the whole journey in one place." },
  { title: "Craft is a business tool", body: "Beautiful work isn't decoration. It's what lets a business be trusted, remembered and paid what it's worth." },
  { title: "Technology should feel simple", body: "From AI automation to custom software, the best systems disappear into the way you already work." },
  { title: "Local roots, global standard", body: "We are rooted in Hyderabad and build to the same standard as studios anywhere in the world, for clients across India and beyond." },
];

export default function AboutPage() {
  return (
    <>
      <JsonLd data={breadcrumbSchema([{ name: "Studio", path: "/about" }])} />
      <JsonLd data={webPageSchema({ type: "AboutPage", name: "About Works Beyond", description: String(metadata.description), path: "/about" })} />
      <PageHeader
        crumbs={[{ name: "Studio", path: "/about" }]}
        eyebrow="The studio"
        lines={["Fourteen dots,", "and one that went further."]}
        intro="Our symbol is a grid with one dot outside it. The grid is how things are usually done. The orange dot is the idea that refuses to stay inside it, and the team that carries it all the way to launch."
      />

      {/* Manifesto: the living mark */}
      <section className="panel-dark section relative overflow-clip" aria-labelledby="who-title">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <span className="absolute left-[5%] top-[10%] h-[70%] w-[45%] rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.22),transparent)] blur-3xl" />
          <span className="ws-grid absolute inset-0" />
        </div>
        <div className="wrap relative grid items-center gap-10 lg:grid-cols-12 lg:gap-16">
          <div className="relative mx-auto w-[min(100%,30rem)] lg:col-span-5 lg:w-full">
            <LivingMark className="w-full" />
          </div>
          <div className="lg:col-span-7">
            <SectionHead tag="Who we are" id="who-title" title={["One team.", <span key="b">One <Accent>brief.</Accent></span>]} />
            <Rise className="mt-8 grid gap-5 text-[1.06rem] leading-relaxed text-mist">
              <p className="text-[clamp(1.2rem,1.8vw,1.45rem)] font-medium leading-snug text-white">Works Beyond is a creative and technology studio based in Hyderabad.</p>
              <p>We bring together the disciplines a growing business usually has to find separately: brand identity, UI/UX, websites, mobile apps, custom software, AI automation, video and digital marketing. We run them as one team with one brief.</p>
              <p>That means the idea you begin with is the idea that launches: the same voice in your logo and your content, the same standard in your website and your software, and one accountable partner from the first conversation to the results that follow.</p>
            </Rise>
          </div>
        </div>
      </section>

      {/* Founder */}
      <section className="section" aria-labelledby="founder-title">
        <div className="wrap">
          <Rise>
            <div className="card-dark relative grid items-center gap-10 overflow-hidden p-8 md:p-12 lg:grid-cols-12 lg:gap-14 lg:p-16">
              <span aria-hidden className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.35),transparent)] blur-3xl" />
              <div className="relative mx-auto lg:col-span-4">
                <FounderAvatar />
              </div>
              <div className="relative lg:col-span-8">
                <p className="text-[.72rem] font-semibold uppercase tracking-[.18em] text-orange">Meet the founder</p>
                <h2 id="founder-title" className="mt-4 text-[clamp(2.2rem,4.4vw,3.6rem)] font-medium leading-[1] tracking-[-0.045em] text-white">{siteConfig.founder.name}</h2>
                <p className="mt-2 text-mist">{siteConfig.founder.role}, Works Beyond</p>
                <div className="mt-8 grid gap-5 text-[1.06rem] leading-relaxed text-mist">
                  <p className="text-[clamp(1.2rem,1.8vw,1.5rem)] font-medium leading-snug text-white">&ldquo;We are a team of engineers and creators. Whatever your business needs to grow online, we build it with you, end to end.&rdquo;</p>
                  <p>Siva founded Works Beyond so a growing business never has to stitch its digital presence together from five different vendors. From the first idea to a complete digital setup, one team handles it all: the brand, the website, apps and software, AI automation, video and marketing.</p>
                  <p>Tell us what you want to build and we will take it from there, planned properly, designed with care and engineered to last, so your business shows up stronger than your competitors wherever customers look. From idea to impact.</p>
                </div>
                <div className="mt-9 flex flex-wrap gap-3">
                  <Button href="/contact" arrow>Start a project</Button>
                  <Button href="/work" variant="light">See our work</Button>
                </div>
              </div>
            </div>
          </Rise>
        </div>
      </section>

      {/* Studio facts: only things that are true today */}
      <section className="section" aria-label="The studio in numbers">
        <Rise as="ul" className="wrap grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {facts.map((f, i) => (
            <li key={f.label} className={`${i === 0 ? "card-dark" : "card"} group relative flex min-h-[13rem] flex-col justify-between overflow-hidden p-6 md:p-8`}>
              {i === 0 ? <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.55),transparent)] blur-2xl" /> : null}
              <span className={`relative text-[clamp(3.4rem,5vw,4.6rem)] font-semibold leading-[.85] tracking-[-0.06em] ${i === 0 ? "grad-orange" : "grad"}`}>{f.value}</span>
              <span className={`relative mt-6 block ${i === 0 ? "text-mist" : "text-slate"}`}>
                <strong className={`block font-semibold ${i === 0 ? "text-white" : "text-ink"}`}>{f.label}</strong>
                {f.note}
              </span>
              {f.href ? <TLink href={f.href} className="absolute inset-0" aria-label={f.cta}><span className="sr-only">{f.cta}</span></TLink> : null}
            </li>
          ))}
        </Rise>
      </section>

      {/* Beliefs: editorial rows */}
      <section className="panel section" aria-labelledby="beliefs-title">
        <div className="wrap grid gap-10 lg:grid-cols-12 lg:gap-14">
          <div className="lg:col-span-4">
            <SectionHead tag="What we believe" id="beliefs-title" title={["Four", <span key="b"><Accent>convictions.</Accent></span>]} />
            <p className="lead mt-6 text-slate">The ideas behind every decision we make for your business.</p>
          </div>
          <Rise as="ol" className="divide-y divide-line border-y border-line lg:col-span-8">
            {beliefs.map((b, i) => (
              <li key={b.title} className="belief group grid gap-3 py-7 sm:grid-cols-[5rem_1fr] sm:gap-6 md:py-9">
                <span aria-hidden className="text-[2.4rem] font-semibold leading-none tracking-[-0.05em] text-[#c9c9ce] transition-colors duration-500 group-hover:text-orange">{String(i + 1).padStart(2, "0")}</span>
                <span>
                  <h3 className="text-[clamp(1.4rem,2.4vw,2.1rem)] font-medium leading-tight tracking-[-0.03em]">{b.title}</h3>
                  <p className="mt-3 max-w-[56ch] leading-relaxed text-slate">{b.body}</p>
                </span>
              </li>
            ))}
          </Rise>
        </div>
      </section>

      {/* Crafts: compact tiles */}
      <section className="section" aria-labelledby="crafts-title">
        <div className="wrap">
          <div className="grid gap-6 lg:grid-cols-12 lg:items-end">
            <SectionHead tag="Under one roof" id="crafts-title" className="lg:col-span-7" title={["Eight crafts,", <span key="b">one <Accent>studio.</Accent></span>]} />
            <div className="flex flex-wrap gap-3 lg:col-span-5 lg:justify-end">
              <Button href="/services" arrow>Explore services</Button>
              <Button href="/contact" variant="light">Start a project</Button>
            </div>
          </div>
          <Rise as="ul" className="mt-10 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {services.map((s) => {
              const v = serviceVisual[s.slug];
              return (
                <li key={s.slug}>
                  <TLink href={`/services/${s.slug}`} className="card group flex h-full flex-col items-center p-4 text-center transition-transform duration-700 ease-[cubic-bezier(.16,1,.3,1)] hover:-translate-y-1.5 sm:p-6">
                    <span className="relative grid aspect-square w-full max-w-[9rem] place-items-center">
                      <span aria-hidden className="absolute inset-[18%] rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.28),transparent)] opacity-0 blur-xl transition-opacity duration-700 group-hover:opacity-100" />
                      {v ? <img src={v.image.small} width={v.image.w} height={v.image.h} alt="" loading="lazy" className="relative w-[88%] object-contain drop-shadow-[0_16px_18px_rgb(13_13_15/.22)] transition-transform duration-700 ease-[cubic-bezier(.16,1,.3,1)] group-hover:scale-[1.08]" /> : null}
                    </span>
                    <span className="mt-3 text-[1.02rem] font-semibold tracking-[-0.02em] sm:text-[1.12rem]">{s.name}</span>
                  </TLink>
                </li>
              );
            })}
          </Rise>
        </div>
      </section>
    </>
  );
}

/** Monogram avatar: the founder's initials in the studio's mark style (no stock or generated face). */
function FounderAvatar() {
  return (
    <div className="relative aspect-square w-[min(68vw,17rem)]" role="img" aria-label={`${siteConfig.founder.name}, monogram`}>
      <span aria-hidden className="absolute inset-0 rounded-full bg-[conic-gradient(from_210deg,#f2521d,#ff7a3d,#2a2a2e_45%,#2a2a2e_70%,#f2521d)] p-[3px]">
        <span className="block h-full w-full rounded-full bg-[radial-gradient(circle_at_30%_25%,#2b2b30,#0d0d0f_70%)]" />
      </span>
      <span aria-hidden className="ws-grid absolute inset-[14%] rounded-full opacity-40 [mask-image:radial-gradient(closest-side,#000,transparent)]" />
      <span aria-hidden className="absolute inset-0 grid place-items-center text-[clamp(4.2rem,15vw,6.4rem)] font-semibold leading-none tracking-[-0.06em]">
        <span className="bg-[linear-gradient(180deg,#ffffff_0%,#d6d6da_55%,#8d8d95_100%)] bg-clip-text pb-[.08em] text-transparent">SG</span>
      </span>
      <span aria-hidden className="absolute right-[9%] top-[11%] h-[11%] w-[11%] rounded-full bg-orange shadow-[0_0_30px_rgb(242_82_29/.9)]" />
    </div>
  );
}
