"use client";

import Lenis from "lenis";
import { createContext, useContext, useEffect, useState } from "react";
import { gsap, ScrollTrigger, prefersReducedMotion } from "@/lib/gsap";

const LenisContext = createContext<Lenis | null>(null);
export const useLenis = () => useContext(LenisContext);

/**
 * Lenis drives smooth wheel scrolling; GSAP's ticker drives Lenis so there is
 * exactly ONE animation loop for scroll + ScrollTrigger (no competing rAFs).
 * Disabled entirely for reduced-motion users; touch keeps native scrolling.
 */
export function SmoothScroll({ children }: { children: React.ReactNode }) {
  const [lenis, setLenis] = useState<Lenis | null>(null);

  // Scroll was locked while the intro played, so trigger positions measured then can be stale.
  // Re-measure the moment it ends, so every section reveals exactly when it scrolls into view.
  useEffect(() => {
    const refresh = () => ScrollTrigger.refresh();
    window.addEventListener("wb:intro-end", refresh);
    return () => window.removeEventListener("wb:intro-end", refresh);
  }, []);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const instance = new Lenis({ lerp: 0.11, wheelMultiplier: 1, smoothWheel: true, anchors: { offset: -80 } });
    instance.on("scroll", ScrollTrigger.update);
    const tick = (time: number) => instance.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- exposing an external instance to context
    setLenis(instance);
    return () => {
      gsap.ticker.remove(tick);
      instance.destroy();
      setLenis(null);
    };
  }, []);

  return <LenisContext.Provider value={lenis}>{children}</LenisContext.Provider>;
}
