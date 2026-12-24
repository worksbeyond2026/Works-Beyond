"use client";

/* eslint-disable @next/next/no-img-element -- pre-sized transparent WebP renders */
import { useEffect, useRef, useState } from "react";
import { TLink } from "@/components/motion/PageTransition";
import { Arrow } from "@/components/ui/Button";
import { CheckIcon } from "@/components/ui/Icons";
import { serviceVisual } from "@/content/showcase";

type Item = { slug: string; name: string; promise: string; capabilities: string[] };

const TOP = 112; // px from the viewport top where cards pin (below the header)
const STEP = 16; // each pinned card peeks out this much below the previous one

/**
 * Services as full cards that pin and stack while you scroll (desktop),
 * with a live index on the left. On small screens they are a plain list.
 */
export function ServicesStack({ items, children }: { items: Item[]; children: React.ReactNode }) {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      let a = 0;
      refs.current.forEach((el, i) => {
        if (el && el.getBoundingClientRect().top <= TOP + i * STEP + 4) a = i;
      });
      setActive(a);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); cancelAnimationFrame(raf); };
  }, []);

  const go = (i: number) => {
    const el = refs.current[i];
    if (!el) return;
    // scroll to where this card pins: its natural offset minus the pin offset
    const list = el.parentElement!;
    const y = list.getBoundingClientRect().top + window.scrollY + el.offsetTop - TOP - i * STEP;
    window.scrollTo({ top: y, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  const pct = ((active + 1) / items.length) * 100;

  return (
    <div className="wrap grid gap-14 lg:grid-cols-12">
      <div className="lg:col-span-5">
        <div className="lg:sticky lg:top-28">
          {children}
          {/* live index — desktop only */}
          <div className="mt-10 hidden lg:block">
            <div className="flex items-center justify-between text-sm font-medium">
              <span className="text-slate">Now showing</span>
              <span className="tabular-nums"><span className="text-ember">{String(active + 1).padStart(2, "0")}</span> / {String(items.length).padStart(2, "0")}</span>
            </div>
            <div className="mt-3 h-1 overflow-hidden rounded-full bg-ink/10">
              <div className="h-full rounded-full bg-[linear-gradient(90deg,#ff6a33,#d93a0f)] transition-[width] duration-500 ease-[cubic-bezier(.16,1,.3,1)]" style={{ width: `${pct}%` }} />
            </div>
            <ol className="mt-5 grid grid-cols-2 gap-1">
              {items.map((s, i) => (
                <li key={s.slug}>
                  <button
                    type="button"
                    onClick={() => go(i)}
                    aria-current={i === active ? "true" : undefined}
                    className={`flex w-full items-center gap-3 rounded-full px-3.5 py-1.5 text-left text-[.92rem] transition-all duration-300 ${i === active ? "bg-white font-semibold text-ink shadow-[0_1px_2px_rgb(13_13_15/.06),0_10px_22px_-14px_rgb(13_13_15/.45)]" : "text-slate hover:text-ink"}`}
                  >
                    <span className={`text-xs tabular-nums ${i === active ? "text-ember" : ""}`}>{String(i + 1).padStart(2, "0")}</span>
                    {s.name}
                  </button>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>

      <ul className="grid gap-4 lg:col-span-7 lg:gap-8">
        {items.map((s, i) => {
          const v = serviceVisual[s.slug];
          const behind = i < active;
          return (
            <li
              key={s.slug}
              ref={(el) => { refs.current[i] = el; }}
              className="lg:sticky"
              style={{ top: TOP + i * STEP }}
            >
              <article
                className={`card-dark relative overflow-hidden p-7 transition-[transform,filter] duration-500 ease-[cubic-bezier(.16,1,.3,1)] md:p-10 ${behind ? "lg:scale-[.97] lg:brightness-75" : ""}`}
                style={{ transformOrigin: "50% 0%" }}
              >
                <span aria-hidden className={`pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.5),transparent)] blur-2xl transition-opacity duration-700 ${i === active ? "opacity-100" : "opacity-40"}`} />
                <div className="relative grid gap-8 sm:grid-cols-[1fr_auto]">
                  <div>
                    <div className="flex items-center gap-3 text-sm text-[#b9b9c0]">
                      <span className="rounded-full bg-white/[.08] px-3 py-1 tabular-nums text-[#ff8a57]">{String(i + 1).padStart(2, "0")}</span>
                      Service
                    </div>
                    <h3 className="mt-5 text-[clamp(1.8rem,3vw,2.6rem)] font-medium leading-[1.08] tracking-[-0.03em] text-white">{s.name}</h3>
                    <p className="mt-4 max-w-[44ch] text-[1.05rem] leading-relaxed text-[#cfcfd5]">{s.promise}</p>
                  </div>
                  {v ? <img src={v.image.small} alt="" width={v.image.w} height={v.image.h} loading="lazy" className="hidden w-40 self-start object-contain drop-shadow-[0_24px_30px_rgb(0_0_0/.55)] sm:block md:w-48" /> : null}
                </div>
                <ul className="relative mt-8 grid gap-x-6 gap-y-3 border-t border-white/10 pt-7 sm:grid-cols-2">
                  {s.capabilities.slice(0, 6).map((c) => (
                    <li key={c} className="flex items-start gap-3 text-[0.98rem] text-[#e6e6ea]">
                      <span className="mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-full bg-[linear-gradient(180deg,#ff6a33,#d93a0f)] text-white"><CheckIcon className="h-3 w-3" /></span>
                      {c}
                    </li>
                  ))}
                </ul>
                <TLink href={`/services/${s.slug}`} className="btn btn-light relative mt-8 !min-h-11 !px-5 text-[.95rem]">
                  <span>Explore {s.name.toLowerCase().startsWith("ui") ? s.name : s.name.toLowerCase()}</span>
                  <Arrow />
                </TLink>
              </article>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
