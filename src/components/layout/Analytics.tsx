"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { GA_ID, startAnalytics, stopAnalytics, track, analyticsEnabled } from "@/lib/analytics";
import { getConsent, type Consent } from "@/components/layout/CookieConsent";

/**
 * Starts GA4 only after analytics consent, follows consent changes, sends page views on
 * client-side navigation, and records contact clicks (phone / email / WhatsApp) and
 * "Start a project" CTA clicks. Renders nothing; does nothing without NEXT_PUBLIC_GA_ID.
 */
export function Analytics() {
  const pathname = usePathname();
  const first = useRef(true);

  useEffect(() => {
    if (!GA_ID) return;
    if (getConsent()?.analytics) startAnalytics();
    const onConsent = (e: Event) => ((e as CustomEvent<Consent>).detail?.analytics ? startAnalytics() : stopAnalytics());
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a) return;
      const href = a.getAttribute("href") || "";
      const method = href.startsWith("tel:") ? "phone" : href.startsWith("mailto:") ? "email" : /wa\.me|whatsapp\.com/.test(href) ? "whatsapp" : "";
      if (method) track("contact_click", { method, page: location.pathname });
      else if (href.startsWith("/contact")) track("cta_click", { cta: (a.textContent || "").trim().slice(0, 40), page: location.pathname });
    };
    window.addEventListener("wb:consent", onConsent);
    document.addEventListener("click", onClick, { capture: true });
    return () => {
      window.removeEventListener("wb:consent", onConsent);
      document.removeEventListener("click", onClick, { capture: true });
    };
  }, []);

  // GA's config call reports the landing page; client-side navigations need their own page view.
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (analyticsEnabled()) track("page_view", { page_path: pathname, page_location: location.href, page_title: document.title });
  }, [pathname]);

  return null;
}
