"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { ANALYTICS_CONFIGURED, startAnalytics, stopAnalytics, track, analyticsEnabled } from "@/lib/analytics";
import { getConsent, type Consent } from "@/components/layout/CookieConsent";
import { captureAttribution } from "@/lib/attribution";

/**
 * Starts GA4 only after analytics consent, follows consent changes, sends page views on
 * client-side navigation, and records intent clicks: phone_click, email_click, whatsapp_click and
 * cta_click (any "Start a project" link; service_enquiry when it comes from a service page).
 * Successful enquiries are tracked by the form itself (form_submit, then generate_lead), so clicks
 * and conversions are never double counted. Renders nothing; GA parts do nothing without
 * NEXT_PUBLIC_GTM_ID / NEXT_PUBLIC_GA_ID. First-touch attribution (lib/attribution.ts) is captured regardless.
 */
export function Analytics() {
  const pathname = usePathname();
  const first = useRef(true);

  useEffect(() => captureAttribution(), []);

  useEffect(() => {
    if (!ANALYTICS_CONFIGURED) return;
    if (getConsent()?.analytics) startAnalytics();
    const onConsent = (e: Event) => ((e as CustomEvent<Consent>).detail?.analytics ? startAnalytics() : stopAnalytics());
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a) return;
      const href = a.getAttribute("href") || "";
      const method = href.startsWith("tel:") ? "phone" : href.startsWith("mailto:") ? "email" : /wa\.me|whatsapp\.com/.test(href) ? "whatsapp" : "";
      if (method) track(`${method}_click`, { method, page: location.pathname });
      else if (href.startsWith("/contact")) {
        const service = new URL(href, location.origin).searchParams.get("service");
        track(service ? "service_enquiry" : "cta_click", { cta: (a.textContent || "").trim().slice(0, 40), page: location.pathname, ...(service ? { service } : {}) });
      }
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
