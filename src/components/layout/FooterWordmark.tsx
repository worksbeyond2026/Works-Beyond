"use client";

import { useEffect, useRef } from "react";
import { gsap, useGSAP, prefersReducedMotion } from "@/lib/gsap";

/**
 * The giant "Works Beyond" at the foot of every page: engraved base type,
 * a slow light sheen, an orange spotlight that follows the pointer, and a
 * rise-from-below reveal when it scrolls into view.
 */
export function FooterWordmark() {
  return <Wordmark text="Works Beyond" />;
}

/** The same engraved / sheen / spotlight treatment for any big display word. */
export function Wordmark({ text, dot = false, max = 224, fill = 0.9, className = "" }: { text: string; dot?: boolean; max?: number; fill?: number; className?: string }) {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      if (prefersReducedMotion() || !root.current) return;
      // reveal the whole word (per-letter transforms would break background-clip:text)
      gsap.from(root.current, {
        clipPath: "inset(100% 0% 0% 0%)",
        yPercent: 18,
        duration: 1.6,
        ease: "expo.out",
        scrollTrigger: { trigger: root.current, start: "top 95%", once: true },
      });
    },
    { scope: root },
  );

  // size the word so it always spans the panel exactly, on any screen (no clipping, no gap)
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const probe = el.querySelector<HTMLElement>(".wm-base");
    if (!probe) return;
    const fit = () => {
      el.style.fontSize = "100px";
      const textW = probe.offsetWidth;
      const box = el.clientWidth * fill;
      if (textW > 0) el.style.fontSize = `${Math.min(max, (100 * box) / textW)}px`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    document.fonts?.ready.then(fit);
    // The sheen and spotlight repaint every frame, so run them only while the word is on screen.
    const io = new IntersectionObserver(([e]) => el.classList.toggle("is-live", e.isIntersecting), { rootMargin: "80px" });
    io.observe(el);
    return () => { ro.disconnect(); io.disconnect(); };
  }, [fill, max]);

  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = root.current;
    if (!el || e.pointerType === "touch") return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${((e.clientX - r.left) / r.width) * 100}%`);
    el.style.setProperty("--my", `${((e.clientY - r.top) / r.height) * 100}%`);
    el.style.setProperty("--o", "1");
  };
  const leave = () => root.current?.style.setProperty("--o", "0");

  return (
    <div ref={root} aria-hidden className={`wm ${className}`} onPointerMove={move} onPointerLeave={leave}>
      <span className="wm-base">{text}{dot ? <span className="wm-dot">.</span> : null}</span>
      <span className="wm-sheen">{text}{dot ? "." : null}</span>
      <span className="wm-spot">{text}{dot ? "." : null}</span>
    </div>
  );
}
