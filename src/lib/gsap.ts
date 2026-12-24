"use client";

/**
 * Single place where GSAP plugins are registered (client only).
 * Import { gsap, ScrollTrigger } from here, never from "gsap" directly,
 * so registration always happens exactly once.
 */
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
import { useGSAP } from "@gsap/react";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger, MotionPathPlugin, useGSAP);
  gsap.defaults({ ease: "expo.out", duration: 1.1 });
}

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Seconds until the first-visit intro curtain starts opening (0 when no intro is playing),
 * so load-time reveals play in view instead of behind the curtain.
 */
export const introDelay = () => {
  if (typeof window === "undefined" || !document.documentElement.classList.contains("wb-intro")) return 0;
  const end = (window as Window & { __wbIntroEnd?: number }).__wbIntroEnd ?? 0;
  return Math.max(0, (end - performance.now()) / 1000 - 0.75);
};

export const isFinePointer = () =>
  typeof window !== "undefined" && window.matchMedia("(hover: hover) and (pointer: fine)").matches;

export { gsap, ScrollTrigger, MotionPathPlugin, useGSAP };
