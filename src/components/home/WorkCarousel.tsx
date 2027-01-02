"use client";

/* eslint-disable @next/next/no-img-element -- pre-sized WebP screenshots */
import { useCallback, useEffect, useRef, useState } from "react";
import { TLink } from "@/components/motion/PageTransition";
import type { Project } from "@/content/work";

const DWELL = 3000; // ms the front screen rests
const GLIDE = 1500; // ms to glide to the next one
/** Timestamp for event handlers (kept outside the component body). */
const clock = () => performance.now();
const host = (u: string) => u.replace(/^https?:\/\//, "").replace(/\/$/, "");
const ease = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2; // easeInOutSine: soft start, soft landing

function Chevron({ dir }: { dir: "l" | "r" }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {dir === "l" ? <path d="M15 5 8 12l7 7" /> : <path d="m9 5 7 7-7 7" />}
    </svg>
  );
}

/**
 * A lit 3D gallery that keeps turning: the front site rests, then the whole
 * ring glides on to the next one. Every frame is computed from one continuous
 * position, so screens slide, turn and dim together, no jumps. Drag to spin
 * it by hand; hover pauses it.
 */
export function WorkCarousel({ projects }: { projects: Project[] }) {
  const n = projects.length;
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const cards = useRef<(HTMLDivElement | null)[]>([]);
  const shades = useRef<(HTMLDivElement | null)[]>([]);
  const bar = useRef<HTMLSpanElement>(null);
  const st = useRef({
    pos: 0, // continuous position; integer = a site faces front
    from: 0, to: 0, t0: 0, gliding: false,
    restUntil: 0, hover: false, manual: false, visible: true, dragging: false,
    dragX: 0, dragPos: 0, lastX: 0, reduce: false, pauseUntil: 0,
  });

  const wrap = (d: number) => { d = ((d % n) + n) % n; return d > n / 2 ? d - n : d; };

  const paint = useCallback(() => {
    const s = st.current;
    for (let i = 0; i < n; i++) {
      const el = cards.current[i];
      if (!el) continue;
      const d = wrap(i - s.pos);
      const a = Math.abs(d);
      el.style.transform = `translate(-50%, -50%) translateX(${d * 64}%) translateZ(${-a * 380}px) rotateY(${-d * 24}deg)`;
      el.style.zIndex = String(Math.round(100 - a * 10));
      el.style.opacity = String(a > 2 ? Math.max(0, 1 - (a - 2) * 1.8) : 1);
      el.style.pointerEvents = a > 2.2 ? "none" : "";
      const sh = shades.current[i];
      if (sh) sh.style.opacity = String(Math.min(1, a) * 0.62);
    }
    const idx = ((Math.round(s.pos) % n) + n) % n;
    setActive((prev) => (prev === idx ? prev : idx));
  }, [n]); // eslint-disable-line react-hooks/exhaustive-deps -- wrap only depends on n

  const glideTo = useCallback((target: number, now = clock()) => {
    const s = st.current;
    s.from = s.pos; s.to = target; s.t0 = now; s.gliding = true; s.manual = false;
  }, []);

  // the single animation loop
  useEffect(() => {
    const s = st.current;
    s.reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    s.restUntil = performance.now() + DWELL;
    let raf = 0;
    let hiddenAt = 0;
    const onVis = () => { // a hidden tab pauses frames: on return, carry on from where it was instead of jumping
      if (document.hidden) hiddenAt = performance.now();
      else if (hiddenAt) { const gap = performance.now() - hiddenAt; s.t0 += gap; s.restUntil += gap; hiddenAt = 0; }
    };
    document.addEventListener("visibilitychange", onVis);
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (!s.visible) return;
      if (s.dragging) { paint(); return; }
      if (s.gliding) {
        const dur = s.reduce ? 1 : (s.manual ? 850 : GLIDE) * Math.min(1.5, Math.max(0.7, Math.abs(s.to - s.from)));
        const k = Math.min(1, (now - s.t0) / dur);
        s.pos = s.from + (s.to - s.from) * ease(k);
        if (k >= 1) { s.pos = s.to; s.gliding = false; s.restUntil = now + DWELL; }
        paint();
      } else if (!s.reduce && !s.hover && now > s.pauseUntil && now >= s.restUntil) {
        glideTo(Math.round(s.pos) + 1, now);
      }
      // rest progress (thin orange line)
      if (bar.current) {
        const k = s.gliding || s.hover || s.reduce || now < s.pauseUntil ? (s.gliding ? 0 : Number(bar.current.dataset.k || 0)) : 1 - Math.max(0, s.restUntil - now) / DWELL;
        bar.current.dataset.k = String(k);
        bar.current.style.transform = `scaleX(${k})`;
      }
    };
    paint();
    raf = requestAnimationFrame(tick);
    const io = new IntersectionObserver(([e]) => { s.visible = e.isIntersecting; }, { rootMargin: "100px" });
    if (root.current) io.observe(root.current);
    return () => { cancelAnimationFrame(raf); io.disconnect(); document.removeEventListener("visibilitychange", onVis); };
  }, [paint, glideTo]);

  const userGo = (target: number) => {
    const s = st.current;
    s.pauseUntil = clock() + 5000; // let the visitor look before it moves on
    glideTo(target);
    s.manual = true;
  };
  const step = (dir: 1 | -1) => userGo(Math.round(st.current.gliding ? st.current.to : st.current.pos) + dir);
  const goIndex = (i: number) => userGo(Math.round(st.current.pos) + wrap(i - st.current.pos));

  // drag / swipe: the ring follows the pointer, then settles on the nearest site
  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = st.current;
    s.dragging = true; s.gliding = false;
    s.dragX = s.lastX = e.clientX; s.dragPos = s.pos; // catch it mid-glide without a jump
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = st.current;
    if (!s.dragging) return;
    const w = e.currentTarget.offsetWidth * 0.42;
    s.lastX = e.clientX;
    s.pos = s.dragPos - (e.clientX - s.dragX) / w;
  };
  const onUp = () => {
    const s = st.current;
    if (!s.dragging) return;
    s.dragging = false;
    const delta = s.pos - s.dragPos; // in "sites"; lastX is used, so a cancelled touch can't jump
    if (Math.abs(s.lastX - s.dragX) <= 6 || Math.abs(delta) < 0.12) { glideTo(Math.round(s.dragPos)); return; } // a tap
    const steps = Math.sign(delta) * Math.max(1, Math.round(Math.abs(delta))); // a swipe always moves at least one site
    userGo(Math.round(s.dragPos) + steps);
  };

  const p = projects[active];

  return (
    <div
      ref={root}
      className="relative mt-10 md:mt-14"
      role="region"
      aria-roledescription="carousel"
      aria-label="Featured websites"
      onMouseEnter={() => { st.current.hover = true; }}
      onMouseLeave={() => { st.current.hover = false; st.current.restUntil = Math.max(st.current.restUntil, clock() + 900); }}
      onKeyDown={(e) => { if (e.key === "ArrowRight") step(1); if (e.key === "ArrowLeft") step(-1); }}
    >
      <div aria-hidden className="pointer-events-none absolute inset-x-[8%] top-[6%] h-[80%] rounded-full bg-[radial-gradient(closest-side,rgb(242_82_29/.38),rgb(242_82_29/.08)_55%,transparent)] blur-3xl" />

      <div className="relative">
      <div
        className="wc-stage relative mx-auto aspect-[16/11.2] w-full cursor-grab touch-pan-y select-none active:cursor-grabbing sm:aspect-[16/8.4] lg:aspect-[16/6.6] xl:aspect-[16/6.1]"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onPointerLeave={onUp}
      >
        {projects.map((x, i) => {
          const on = i === active;
          return (
            <div key={x.slug} ref={(el) => { cards.current[i] = el; }} className="wc-card absolute left-1/2 top-1/2 w-[82%] sm:w-[64%] lg:w-[54%] xl:w-[50%]" aria-hidden={!on}>
              <button
                type="button"
                tabIndex={-1}
                onClick={() => { if (!on) goIndex(i); }}
                aria-label={on ? undefined : `Show ${x.client}`}
                className="block w-full text-left"
              >
                <div className="relative overflow-hidden rounded-[1rem] bg-[#18181c] p-1 shadow-[inset_0_0_0_1px_rgb(255_255_255/.08),0_50px_90px_-35px_#000] md:rounded-[1.4rem] md:p-1.5">
                  <div className="flex items-center gap-2 px-2.5 pb-1.5 pt-1 md:px-3.5 md:pb-2 md:pt-1.5">
                    <span className="flex gap-1" aria-hidden>
                      <i className="h-2 w-2 rounded-full bg-white/15" />
                      <i className="h-2 w-2 rounded-full bg-white/15" />
                      <i className="h-2 w-2 rounded-full bg-orange" />
                    </span>
                    <span className="mx-auto truncate rounded-full bg-white/[.06] px-3 py-0.5 text-[.68rem] text-white/60 md:text-xs">{host(x.url)}</span>
                    <span className="w-6" aria-hidden />
                  </div>
                  <img
                    src={x.shot.small}
                    srcSet={`${x.shot.small} 720w, ${x.shot.src} 1440w`}
                    sizes="(min-width: 1024px) 54vw, 82vw"
                    width={1440}
                    height={900}
                    alt={on ? x.shot.alt : ""}
                    draggable={false}
                    decoding="async"
                    className="block aspect-[16/10] w-full rounded-[.75rem] object-cover object-top md:rounded-[1rem]"
                  />
                  {/* dims screens as they turn away (opacity only: cheap to animate every frame) */}
                  <div ref={(el) => { shades.current[i] = el; }} aria-hidden className="pointer-events-none absolute inset-0 bg-[#0b0b0d]" style={{ opacity: 0 }} />
                </div>
              </button>
              <div aria-hidden className="wc-reflect pointer-events-none mx-[3%] h-10 rounded-b-[1rem] md:h-16" style={{ backgroundImage: `url(${x.shot.small})` }} />
            </div>
          );
        })}
      </div>
      {/* arrows sit beside the front screen, always at the same height, so they never move while slides change */}
      <button type="button" onClick={() => step(-1)} className="wc-btn wc-side left-[calc(9%-1.375rem)] sm:left-[calc(18%-1.75rem)] lg:left-[calc(23%-1.75rem)] xl:left-[calc(25%-1.75rem)]" aria-label="Previous website"><Chevron dir="l" /></button>
      <button type="button" onClick={() => step(1)} className="wc-btn wc-side right-[calc(9%-1.375rem)] sm:right-[calc(18%-1.75rem)] lg:right-[calc(23%-1.75rem)] xl:right-[calc(25%-1.75rem)]" aria-label="Next website"><Chevron dir="r" /></button>
      </div>

      <div className="relative mx-auto mt-2 flex items-center justify-center gap-1.5 sm:mt-4" aria-hidden>
        {projects.map((x, i) => (
          <button key={x.slug} type="button" tabIndex={-1} onClick={() => goIndex(i)} className="py-2">
            <span className={`relative block h-[3px] overflow-hidden rounded-full bg-white/15 transition-[width] duration-700 ease-[cubic-bezier(.16,1,.3,1)] ${i === active ? "w-10" : "w-3"}`}>
              {i === active ? <span ref={bar} className="absolute inset-0 origin-left rounded-full bg-orange" style={{ transform: "scaleX(0)" }} /> : null}
            </span>
          </button>
        ))}
      </div>

      <div className="relative mx-auto mt-4 max-w-[60rem] text-center sm:mt-5">
        <div key={p.slug} className="wc-cap min-w-0" aria-live="polite">
          <p className="text-[.72rem] font-semibold uppercase tracking-[.18em] text-orange-2">
            <span className="tabular-nums text-white/40">{String(active + 1).padStart(2, "0")} / {String(n).padStart(2, "0")}</span>
            <span className="mx-2 text-white/20">·</span>
            {p.industry}{p.location ? ` · ${p.location}` : ""}
          </p>
          <h3 className="mt-2 text-[clamp(1.8rem,4.2vw,3rem)] font-medium leading-[1.05] tracking-[-0.035em]">{p.client}</h3>
          <p className="mx-auto mt-2 min-h-[4.5em] max-w-[38rem] text-white/55 sm:min-h-[3em]">{p.summary}</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2.5">
            <TLink href={`/work/${p.slug}`} className="btn btn-orange">Case study <span aria-hidden>↗</span></TLink>
            <a href={p.url} target="_blank" rel="noopener noreferrer" className="btn inline-flex items-center gap-2 bg-white/[.07] text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/.12)] hover:bg-white/[.12]">
              Visit live site<span className="sr-only"> (opens in a new tab)</span>
            </a>
          </div>
        </div>

      </div>
    </div>
  );
}
