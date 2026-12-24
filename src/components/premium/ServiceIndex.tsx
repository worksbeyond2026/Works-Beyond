/* eslint-disable @next/next/no-img-element -- pre-sized transparent WebP renders */
import { TLink } from "@/components/motion/PageTransition";
import { Rise } from "@/components/motion/SplitReveal";
import type { Service } from "@/content/services";
import { serviceVisual } from "@/content/showcase";

/**
 * /services: a dark, numbered index. Each row is one craft; on hover it
 * lights up, the name slides, and its 3D render floats in on the right.
 * On touch screens the render is always visible.
 */
export function ServiceIndex({ items }: { items: Service[] }) {
  const n = String(items.length).padStart(2, "0");
  return (
    <Rise as="ol" className="divide-y divide-white/[.08] border-y border-white/[.08]">
      {items.map((s, i) => {
        const v = serviceVisual[s.slug];
        return (
          <li key={s.slug}>
            <TLink href={`/services/${s.slug}`} className="svc-row group grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-3 rounded-[1.5rem] px-2 py-6 outline-none focus-visible:ring-2 focus-visible:ring-orange sm:gap-x-6 md:px-5 md:py-8 lg:grid-cols-12 lg:gap-x-8">
              <span className="relative text-sm font-medium tabular-nums text-white/40 lg:col-span-1" aria-hidden>
                {String(i + 1).padStart(2, "0")}<span className="text-white/20">/{n}</span>
              </span>

              <span className="relative min-w-0 lg:col-span-5">
                <h2 className="svc-name text-[clamp(1.6rem,3.4vw,3rem)] font-medium leading-[1.02] tracking-[-0.04em] text-white group-hover:text-white">
                  {s.name}
                </h2>
              </span>

              {/* render: inline on small screens, floating reveal on desktop */}
              <span aria-hidden className="relative row-span-2 grid h-16 w-16 place-items-center rounded-2xl bg-white/[.05] shadow-[inset_0_0_0_1px_rgb(255_255_255/.06)] sm:h-20 sm:w-20 lg:col-span-2 lg:col-start-11 lg:row-start-1 lg:row-span-1 lg:h-28 lg:w-full lg:bg-transparent lg:shadow-none">
                {v ? <img src={v.image.thumb} srcSet={`${v.image.thumb} 240w, ${v.image.small} 720w`} sizes="(min-width: 1024px) 14vw, 80px" width={v.image.w} height={v.image.h} alt="" loading="lazy" decoding="async" className="svc-img w-[80%] object-contain drop-shadow-[0_18px_22px_rgb(0_0_0/.5)] lg:w-auto lg:max-h-28" /> : null}
              </span>

              <span className="relative col-span-2 grid gap-3 lg:col-span-4 lg:col-start-7 lg:row-start-1">
                <span className="text-[.98rem] leading-relaxed text-mist">{s.promise} <span aria-hidden className="ml-1 inline-block text-orange-2 transition-transform duration-500 group-hover:translate-x-1">→</span></span>
                <span className="flex flex-wrap gap-1.5">
                  {s.capabilities.slice(0, 3).map((c) => (
                    <span key={c} className="rounded-full bg-white/[.06] px-2.5 py-1 text-xs font-medium text-white/70 shadow-[inset_0_0_0_1px_rgb(255_255_255/.06)]">{c}</span>
                  ))}
                </span>
              </span>

            </TLink>
          </li>
        );
      })}
    </Rise>
  );
}
