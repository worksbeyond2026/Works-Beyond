/* eslint-disable @next/next/no-img-element -- pre-sized WebP renders */
import type { Metadata } from "next";
import { Hero } from "@/components/home/Hero";
import { ServicesStack } from "@/components/home/ServicesStack";
import { Rise } from "@/components/motion/SplitReveal";
import { Button, Arrow } from "@/components/ui/Button";
import { SectionHead, FaqList } from "@/components/ui/Blocks";
import { Globe } from "@/components/ui/Globe";
import { Accent, StackPill, StepsPill } from "@/components/ui/HeadAccents";
import { WorkCarousel } from "@/components/home/WorkCarousel";
import { Wordmark } from "@/components/layout/FooterWordmark";
import { ProcessFlow } from "@/components/premium/ProcessFlow";
import { WhyStatements } from "@/components/premium/WhyStatements";
import { TLink } from "@/components/motion/PageTransition";
import { services } from "@/content/services";
import { projects } from "@/content/work";
import { serviceVisual } from "@/content/showcase";
import { siteConfig, telHref, whatsappHref } from "@/config/site";
import { WhatsAppIcon, PhoneIcon, MailIcon } from "@/components/ui/Icons";
import { faqSchema } from "@/lib/seo";
import { JsonLd } from "@/components/seo/JsonLd";
import { Testimonials } from "@/components/premium/Testimonials";

export const metadata: Metadata = {
  title: { absolute: "Works Beyond | Creative & Digital Agency in Hyderabad" },
  description:
    "Works Beyond is a Hyderabad based creative and technology agency offering web development, custom software, branding, video editing, AI automation and digital marketing services worldwide.",
  alternates: { canonical: siteConfig.url },
};

/** Answers drawn from how the studio actually works (see /process). */
const faqs = [
  { q: "Who are the best website designers in Hyderabad?", a: "The best choice is the studio whose live work you can open and judge for yourself. Works Beyond designs and develops websites in house in Hyderabad, and every project in our portfolio is a real, live client site. Brand, website, video and marketing can all come from the same team." },
  { q: "What does Works Beyond do?", a: `We are a creative and technology studio in Hyderabad. We offer ${services.length} services under one roof: ${services.map((s) => s.name).join(", ")}.` },
  { q: "How does a project start?", a: "With a conversation about your goals, customers and constraints. You then get a written scope, a timeline and a fixed proposal to agree before any work begins." },
  { q: "Can you handle more than one service for us?", a: "Yes. That is the point of one studio. Brand, website, app, video and marketing are planned from the same brief, by one team, with one point of contact." },
  { q: "Do I own the final work?", a: "Yes. Files, code, accounts and domains are handed over and documented at launch, once the project is complete and paid for." },
  { q: "Do you only work with businesses in Hyderabad?", a: "No. We are based in Hyderabad and work with businesses across Telangana, Andhra Pradesh, India and worldwide, in whichever language your customers speak." },
];

const why = [
  { title: "One point of contact", body: "One person who knows the whole project, from the first call to launch, so you never repeat the brief.", obj: "mobile-apps" },
  { title: "Built to perform", body: "Fast, accessible, search ready websites and apps, tested on real phones and tablets before they go live.", obj: "websites" },
  { title: "Yours to own", body: "Every file, account and line of code is handed over and documented. No lock in, ever.", obj: "software" },
  { title: "Any language", body: "Content, captions and campaigns in the language your customers speak, for any market.", obj: "digital-marketing" },
];
const WHY = why.map((w, i) => {
  const v = serviceVisual[w.obj];
  return { no: String(i + 1).padStart(2, "0"), title: w.title, body: w.body, img: { src: v.image.src, w: v.image.w, h: v.image.h } };
});

/** A dark card that puts a real person one tap away. */
function AskCard() {
  const { phone, email } = siteConfig.contact;
  const wa = whatsappHref("Hi Works Beyond, I have a question.");
  const tile = "group/t flex items-center gap-2.5 rounded-2xl bg-white/[.05] px-3.5 py-3.5 sm:gap-3 sm:px-4 text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/.07)] transition-colors duration-300 hover:bg-white/[.1]";
  return (
    <div className="card-dark relative mt-9 overflow-hidden p-5 sm:p-7">
      <span aria-hidden className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.55),transparent)] blur-2xl" />
      <p className="relative flex items-center gap-2 text-sm font-medium text-white/70"><i aria-hidden className="h-2 w-2 rounded-full bg-orange shadow-[0_0_10px_#f2521d]" /> A real person replies</p>
      <p className="relative mt-3 text-[1.35rem] font-semibold leading-tight tracking-[-0.025em] text-white">Still have a question?</p>
      <div className="relative mt-5 grid grid-cols-1 gap-2.5">
        {wa ? <a href={wa} target="_blank" rel="noopener noreferrer" className={tile}><span aria-hidden className="grid h-9 w-9 place-items-center rounded-xl bg-[#25D366] text-white"><WhatsAppIcon className="h-[1.15rem] w-[1.15rem]" /></span><span className="flex-1 font-medium">WhatsApp us<span className="sr-only"> (opens in a new tab)</span></span><Arrow className="hidden h-2.5 w-2.5 flex-none opacity-60 min-[360px]:block transition-transform duration-300 group-hover/t:translate-x-0.5" /></a> : null}
        {phone ? <a href={telHref(phone)} className={tile}><span aria-hidden className="grid h-9 w-9 place-items-center rounded-xl bg-white/[.08]"><PhoneIcon className="h-4 w-4" /></span><span className="flex-1 whitespace-nowrap font-medium">{phone}</span><Arrow className="hidden h-2.5 w-2.5 flex-none opacity-60 min-[360px]:block" /></a> : null}
        {email ? <a href={`mailto:${email}`} className={tile}><span aria-hidden className="grid h-9 w-9 place-items-center rounded-xl bg-white/[.08]"><MailIcon className="h-4 w-4" /></span><span className="min-w-0 flex-1 text-[.95rem] font-medium sm:text-base">{email.split("@")[0]}<wbr />@{email.split("@")[1]}</span><Arrow className="hidden h-2.5 w-2.5 flex-none opacity-60 min-[360px]:block" /></a> : null}
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <>
      <JsonLd data={faqSchema(faqs)} />
      <Hero />

      {/* About: bento */}
      <section id="about" className="section scroll-mt-24" aria-labelledby="about-title">
        <div className="wrap">
          <SectionHead
            tag="About us"
            id="about-title"
            title={["One studio for every", "craft your idea needs."]}
            className="max-w-[46rem]"
          />
          <Rise className="mt-9 md:mt-11 grid gap-4 lg:grid-cols-12">
            <div className="card-dark relative flex min-h-[30rem] flex-col items-center overflow-hidden px-6 pt-9 text-center sm:min-h-[34rem] lg:col-span-7 lg:row-span-2">
              <div className="relative z-10 flex flex-col items-center">
                <span className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-[#1f1f24] px-3.5 py-2 text-[.8rem] font-medium sm:px-4 sm:text-sm text-[#e4e4e8] shadow-[inset_0_1px_0_rgb(255_255_255/.08),0_8px_20px_-10px_#000]">
                  <i className="h-1.5 w-1.5 rounded-full bg-orange shadow-[0_0_8px_#f2521d]" /> Available for projects worldwide
                </span>
                <p className="mt-5 text-[clamp(1.6rem,2.6vw,2.2rem)] font-medium leading-tight tracking-[-0.025em] text-white">
                  Based in <span className="text-[#ff7a3d]">Hyderabad, India</span>
                </p>
                <Button href="/contact" variant="light" arrow className="mt-6 !min-h-11 !px-5 text-[.95rem]">Start a project</Button>
              </div>
              {/* globe sits below the text, never behind it */}
              <div aria-hidden className="pointer-events-none absolute left-1/2 top-[15.5rem] w-[min(108%,40rem)] -translate-x-1/2 sm:top-[16.5rem]">
                <div className="absolute -inset-8 rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.18),transparent)] blur-2xl" />
                <Globe />
              </div>
            </div>

            <div className="card relative flex flex-col justify-between overflow-hidden p-8 lg:col-span-5">
              <p className="max-w-[30ch] text-[1.05rem]">Live websites designed and built for businesses in finance, HR, food, events and video.</p>
              <div className="mt-8 flex items-end justify-between gap-4">
                <TLink href="/work" className="link-u inline-flex items-center gap-2 whitespace-nowrap font-semibold">See the work <Arrow className="h-2.5 w-2.5" /></TLink>
                <span className="text-[clamp(5rem,9vw,7.5rem)] font-medium leading-[.8] tracking-[-0.05em] grad-faint" aria-label={`${projects.length} client websites`}>
                  {String(projects.length).padStart(2, "0")}
                </span>
              </div>
            </div>

            <div className="card relative flex flex-col justify-between gap-8 overflow-hidden p-8 lg:col-span-5">
              <div className="flex -space-x-3" aria-hidden>
                {services.slice(0, 6).map((s, i) => {
                  const v = serviceVisual[s.slug];
                  return (
                    <span key={s.slug} className="grid h-14 w-14 place-items-center rounded-2xl bg-white shadow-[0_1px_2px_rgb(13_13_15/.08),0_10px_20px_-10px_rgb(13_13_15/.4)]" style={{ transform: `rotate(${(i % 2 ? 1 : -1) * 6}deg)` }}>
                      <img src={v.image.thumb} alt="" width={v.image.w} height={v.image.h} loading="lazy" decoding="async" className="w-10 object-contain" />
                    </span>
                  );
                })}
              </div>
              <div>
                <p className="text-[1.05rem]">
                  <strong className="font-semibold">{services.length} services, one team.</strong> Brand, web, apps, software, video, marketing and AI, planned from the same brief.
                </p>
              </div>
            </div>
          </Rise>

          {/* client names */}
          <div className="mt-8 grid items-center gap-5 border-t border-line pt-6 md:mt-10 md:gap-8 md:pt-8 md:grid-cols-[12rem_1fr]">
            <p className="text-sm text-slate">Brands we&apos;ve<br className="hidden md:block" /> built for</p>
            <div className="marquee relative overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_8%,#000_92%,transparent)]">
              <ul className="marquee-track gap-14 pr-14" style={{ ["--marquee-dur" as string]: "36s" }}>
                {[...projects, ...projects].map((p, i) => (
                  <li key={`${p.slug}-${i}`} aria-hidden={i >= projects.length || undefined} className="whitespace-nowrap text-[1.5rem] font-semibold tracking-[-0.03em] text-[#75757c]">
                    {p.client}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Services: cards stack while you scroll */}
      <section className="panel section" aria-labelledby="services-title">
        <ServicesStack items={services.map(({ slug, name, promise, capabilities }) => ({ slug, name, promise, capabilities }))}>
          <SectionHead tag="Services" id="services-title" title={["End to end", "services."]} intro="We turn ideas into brands, websites, apps and campaigns people trust, combining strategy, design, engineering and storytelling." />
          <div className="mt-9 flex flex-wrap gap-3">
            <Button href="/services" arrow>All services</Button>
            <Button href="/contact" variant="light">Talk to us</Button>
          </div>
        </ServicesStack>
      </section>

      {/* Featured work */}
      <section className="panel-dark section relative overflow-clip" aria-labelledby="work-title">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <span className="absolute -left-[15%] top-[-20%] h-[60%] w-[55%] rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.22),transparent)] blur-3xl" />
          <span className="ws-grid absolute inset-0" />
        </div>
        <div className="wrap relative">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
            <SectionHead tag="Selected work" id="work-title" className="lg:col-span-7" title={["Work that goes", <span key="b"><Accent>beyond</Accent> the brief.</span>]} />
            <div className="lg:col-span-5">
              <p className="lead text-white/60">Live websites for businesses in video, food, events, finance, HR and education. Each one was designed and developed by our studio.</p>
              <div className="mt-7"><Button href="/work" variant="light" arrow>View all projects</Button></div>
            </div>
          </div>
          <WorkCarousel projects={projects} />
          <Wordmark text="beyond" dot max={300} fill={0.78} className="-mb-4 mt-10 md:-mb-9 md:mt-14" />
        </div>
      </section>

      {/* Why us: reasons list and a dark stage that shows each one */}
      <section className="section" aria-labelledby="why-title">
        <div className="wrap">
          <div className="grid gap-6 lg:grid-cols-12 lg:items-end">
            <SectionHead tag="Why Works Beyond" id="why-title" className="lg:col-span-7" title={["Everything in", <span key="b" className="whitespace-nowrap">one <StackPill /> <Accent>place.</Accent></span>]} />
            <p className="lead text-slate lg:col-span-5">Brand, web, apps, software, video, marketing and AI. One team, one brief, one person who answers your call.</p>
          </div>
          <WhyStatements lines={WHY} />
        </div>
      </section>

      {/* Process: dark, four stages on one glowing line */}
      <section className="panel-dark section relative overflow-clip" aria-labelledby="process-title">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <span className="absolute -right-[10%] -top-[25%] h-[70%] w-[50%] rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.25),transparent)] blur-3xl" />
          <span className="ws-grid absolute inset-0" />
        </div>
        <div className="wrap relative">
          <div className="grid gap-6 lg:grid-cols-12 lg:items-end">
            <SectionHead tag="Process" id="process-title" className="lg:col-span-7" title={[<span key="a" className="whitespace-nowrap">From idea <StepsPill /></span>, <span key="b">to <Accent>impact.</Accent></span>]} />
            <div className="lg:col-span-5">
              <p className="lead text-white/60">Every project moves through the same four stages. You always know where it stands and what comes next.</p>
              <div className="mt-6"><Button href="/process" variant="light" arrow>How we work</Button></div>
            </div>
          </div>
          <ProcessFlow />
        </div>
      </section>

      <Testimonials />

      {/* FAQ */}
      <section className="panel section" aria-labelledby="faq-title">
        <div className="wrap grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-14">
          <div className="lg:col-span-5">
            <div className="lg:sticky lg:top-[calc(var(--header-h)+2rem)]">
              <SectionHead tag="FAQs" id="faq-title" title={["Questions,", <span key="b"><Accent>answered.</Accent></span>]} intro="The things people ask us most before starting a project." />
              <AskCard />
            </div>
          </div>
          <FaqList items={faqs} className="lg:col-span-7" />
        </div>
      </section>
    </>
  );
}
