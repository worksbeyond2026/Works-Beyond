/**
 * Consent-aware analytics (Google Analytics 4). Nothing loads unless BOTH:
 *   1. NEXT_PUBLIC_GA_ID is set (e.g. G-XXXXXXXXXX — never hard-code an ID here), and
 *   2. the visitor turned on "Analytics" in the cookie banner.
 * Withdrawing consent stops all further events (Consent Mode "denied" + local guard).
 */
export const GA_ID = process.env.NEXT_PUBLIC_GA_ID?.trim() || "";

type Gtag = (...args: unknown[]) => void;
type W = Window & { dataLayer?: unknown[]; gtag?: Gtag; __wbAnalyticsOn?: boolean };

export function analyticsEnabled() {
  return typeof window !== "undefined" && Boolean(GA_ID) && (window as W).__wbAnalyticsOn === true;
}

/** Load GA4 once, after consent. */
export function startAnalytics() {
  if (typeof window === "undefined" || !GA_ID) return;
  const w = window as W;
  w.__wbAnalyticsOn = true;
  if (w.gtag) {
    w.gtag("consent", "update", { analytics_storage: "granted" });
    return;
  }
  w.dataLayer = w.dataLayer || [];
  w.gtag = function gtag() {
    // GA's loader expects the arguments object itself.
    // eslint-disable-next-line prefer-rest-params
    w.dataLayer!.push(arguments);
  };
  w.gtag("consent", "default", { analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" });
  w.gtag("js", new Date());
  w.gtag("config", GA_ID, { anonymize_ip: true });
  const s = document.createElement("script");
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`;
  document.head.appendChild(s);
}

export function stopAnalytics() {
  if (typeof window === "undefined") return;
  const w = window as W;
  w.__wbAnalyticsOn = false;
  w.gtag?.("consent", "update", { analytics_storage: "denied" });
}

/** Send an event only when analytics is on. No personal data: never pass names, emails or messages. */
export function track(event: string, params: Record<string, string | number | boolean> = {}) {
  if (!analyticsEnabled()) return;
  (window as W).gtag?.("event", event, params);
}
