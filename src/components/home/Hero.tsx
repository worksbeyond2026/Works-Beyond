/* eslint-disable @next/next/no-img-element -- pre-sized transparent WebP renders */
import { SplitReveal, Rise } from "@/components/motion/SplitReveal";
import { Button, Tag } from "@/components/ui/Button";
import { Aurora } from "@/components/ui/Blocks";
import { serviceVisual } from "@/content/showcase";

const tiles = [
  { slug: "branding", r: "-12deg", cls: "left-[7%] top-[-14%] w-[33%]", delay: "0s" },
  { slug: "websites", r: "9deg", cls: "left-[35%] top-[4%] w-[33%]", delay: "-2s" },
  { slug: "ai-automation", r: "-6deg", cls: "right-[4%] top-[-10%] w-[30%]", delay: "-4s" },
];

/** The orange pill that sits inside the headline, carrying three floating 3D tiles. */
function Pill() {
  return (
    <span aria-hidden className="relative ml-[.18em] inline-block h-[.8em] w-[2.05em] translate-y-[.06em] rounded-full align-baseline [background:linear-gradient(180deg,#ff6a33_0%,#e8410f_55%,#c8340b_100%)] shadow-[inset_0_2px_0_rgb(255_255_255/.35),0_24px_50px_-14px_rgb(242_82_29/.75)]">
      {tiles.map((t) => {
        const v = serviceVisual[t.slug];
        return (
          <span key={t.slug} className={`float absolute aspect-square ${t.cls}`} style={{ ["--r" as string]: t.r, animationDelay: t.delay }}>
            <span className="grid h-full w-full place-items-center rounded-[22%] bg-white shadow-[0_14px_24px_-10px_rgb(13_13_15/.45)]">
              <img src={v.image.small} alt="" width={v.image.w} height={v.image.h} className="w-[82%] object-contain" />
            </span>
          </span>
        );
      })}
    </span>
  );
}

export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="px-0 pt-3 md:pt-4">
      <div className="panel relative isolate flex flex-col overflow-hidden md:min-h-[min(100svh,58rem)]">
        <Aurora />
        <div className="wrap relative flex flex-1 flex-col items-center justify-center pb-24 pt-[calc(var(--header-h)+2rem)] md:pb-28 md:pt-[calc(var(--header-h)+3.5rem)] text-center">
          <Tag className="mb-7 md:mb-8"><span className="sm:hidden">Creative studio · Hyderabad</span><span className="hidden sm:inline">Creative &amp; technology studio · Hyderabad</span></Tag>
          <SplitReveal
            as="h1"
            id="hero-title"
            trigger="load"
            className="t-hero grad max-w-[16ch] [&_.line-mask]:-mt-[.2em] [&_.line-mask]:pt-[.2em]"
            lines={["Your brand, built", <span key="l2" className="whitespace-nowrap">to go <Pill /> beyond.</span>]}
          />
          <Rise delay={0.5} className="flex flex-col items-center">
            <p className="lead mx-auto mt-8 max-w-[52ch] text-slate">
              Branding, websites, apps, software, video, marketing and AI automation — designed and built under one roof, by one team that answers to you.
            </p>
            <div className="mt-10 flex flex-wrap justify-center gap-3">
              <Button href="/services" arrow>Explore services</Button>
              <Button href="/work" variant="light">See our work</Button>
            </div>
          </Rise>
        </div>

        {/* bottom notch, as if the panel were cut by a tab */}
        <div className="absolute bottom-0 left-1/2 -translate-x-1/2">
          <a href="#about" className="relative flex items-center gap-3 whitespace-nowrap rounded-t-[1.6rem] bg-canvas px-8 pb-4 pt-5 text-sm font-medium before:absolute before:-left-6 before:bottom-0 before:h-6 before:w-6 before:rounded-br-[1.5rem] before:shadow-[10px_10px_0_10px_var(--color-canvas)] after:absolute after:-right-6 after:bottom-0 after:h-6 after:w-6 after:rounded-bl-[1.5rem] after:shadow-[-10px_10px_0_10px_var(--color-canvas)]">
            Scroll to explore
            <span className="grid h-6 w-6 place-items-center rounded-full bg-white text-ember shadow-[0_2px_6px_rgb(13_13_15/.12)]" aria-hidden>
              <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M6 2v8M2.5 6.5 6 10l3.5-3.5" /></svg>
            </span>
          </a>
        </div>
      </div>
    </section>
  );
}
