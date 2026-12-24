"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ComponentProps } from "react";
import { gsap, ScrollTrigger, prefersReducedMotion } from "@/lib/gsap";
import { useLenis } from "./SmoothScroll";

/**
 * Route change: jump to the top and let the new page fade up softly.
 * No curtain, no waiting — navigation is instant.
 */
export function TransitionProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const lenis = useLenis();
  const prev = useRef(pathname);

  useEffect(() => {
    if (prev.current === pathname) return;
    prev.current = pathname;
    if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
    else window.scrollTo(0, 0);
    const main = document.getElementById("main");
    const id = requestAnimationFrame(() => {
      ScrollTrigger.refresh();
      if (main && !prefersReducedMotion()) gsap.fromTo(main, { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: 0.7, ease: "expo.out", clearProps: "all" });
    });
    return () => cancelAnimationFrame(id);
  }, [pathname, lenis]);

  return <>{children}</>;
}

/** Internal link. Kept as a named component so every link shares one behaviour. */
export function TLink(props: ComponentProps<typeof Link> & { href: string }) {
  return <Link {...props} />;
}
