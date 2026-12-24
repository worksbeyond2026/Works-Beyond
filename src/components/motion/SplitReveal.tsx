"use client";

import { useRef, type ElementType } from "react";
import { gsap, useGSAP, prefersReducedMotion, introDelay } from "@/lib/gsap";

type Props = {
  as?: ElementType;
  /** Art-directed lines. Each line is masked and rises into place. */
  lines: React.ReactNode[];
  className?: string;
  /** "load" = play immediately (above the fold); "scroll" = when it enters. */
  trigger?: "load" | "scroll";
  delay?: number;
  stagger?: number;
  id?: string;
};

/**
 * Masked line reveal. Text is server-rendered and readable without JS;
 * the animation only runs on the client and is skipped for reduced motion.
 */
export function SplitReveal({ as: Tag = "h2", lines, className, trigger = "scroll", delay = 0, stagger = 0.09, id }: Props) {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      if (prefersReducedMotion()) return;
      const inner = root.current?.querySelectorAll(".line-mask > span");
      if (!inner?.length) return;
      // Translate only (no rotation): rotating gradient-clipped text makes it shimmer
      // and jag while it moves. clearProps drops the leftover transform when done, so
      // the settled heading paints as plain crisp text instead of a GPU layer.
      gsap.from(inner, {
        yPercent: 105,
        duration: 0.95,
        ease: "expo.out",
        stagger,
        // Only the above-the-fold (load) reveal waits for the intro curtain; scroll reveals never do.
        delay: delay + (trigger === "load" ? introDelay() : 0),
        force3D: true,
        clearProps: "transform",
        ...(trigger === "scroll" ? { scrollTrigger: { trigger: root.current, start: "top 92%", once: true } } : {}),
      });
    },
    { scope: root },
  );

  return (
    <Tag ref={root} className={className} id={id}>
      {lines.map((l, i) => (
        <span key={i} className="line-mask">
          <span>{l}</span>
        </span>
      ))}
    </Tag>
  );
}

/** Fades and lifts children in when they enter the viewport. For supporting copy only. */
export function Rise({ children, className, delay = 0, as: Tag = "div" }: { children: React.ReactNode; className?: string; delay?: number; as?: ElementType }) {
  const root = useRef<HTMLElement>(null);
  useGSAP(
    () => {
      if (prefersReducedMotion() || !root.current) return;
      // Content already on screen at load (the hero) waits for the intro curtain; anything
      // further down reveals as soon as it scrolls into view.
      const onScreen = root.current.getBoundingClientRect().top < window.innerHeight;
      gsap.from(root.current.children, {
        y: 20,
        autoAlpha: 0,
        duration: 0.8,
        stagger: 0.06,
        delay: delay + (onScreen ? introDelay() : 0),
        clearProps: "transform,opacity,visibility",
        scrollTrigger: { trigger: root.current, start: "top 94%", once: true },
      });
    },
    { scope: root },
  );
  return (
    <Tag ref={root} className={className}>
      {children}
    </Tag>
  );
}
