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
        duration: 1.2,
        ease: "expo.out",
        stagger,
        delay: delay + introDelay(),
        force3D: true,
        clearProps: "transform",
        ...(trigger === "scroll" ? { scrollTrigger: { trigger: root.current, start: "top 86%", once: true } } : {}),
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
      gsap.from(root.current.children, {
        y: 28,
        autoAlpha: 0,
        duration: 1.1,
        stagger: 0.08,
        delay: delay + introDelay(),
        clearProps: "transform,opacity,visibility",
        scrollTrigger: { trigger: root.current, start: "top 88%", once: true },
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
