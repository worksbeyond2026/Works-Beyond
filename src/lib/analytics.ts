/**
 * Consent-aware analytics: Google Tag Manager and/or Google Analytics 4. Nothing loads unless BOTH:
 *   1. a tag is configured: NEXT_PUBLIC_GTM_ID (the studio's container, GTM-M88Q9BCF, is the
 *      default; set the variable to an empty value to switch it off) or NEXT_PUBLIC_GA_ID, and
 *   2. the visitor turned on "Analytics" in the cookie banner.
 * Withdrawing consent stops all further events (Consent Mode "denied" + local guard).
 * Advertising storage stays denied: this site does not run ads tracking.
 *
 * With GTM, configure GA4 inside the container (a Google tag) and leave NEXT_PUBLIC_GA_ID empty,
 * otherwise visits are counted twice. Site events reach GTM as dataLayer events (see track()).
 */
export const GTM_ID = (process.env.NEXT_PUBLIC_GTM_ID ?? "GTM-M88Q9BCF").trim();
export const GA_ID = process.env.NEXT_PUBLIC_GA_ID?.trim() || "";
/** Whether any analytics is configured (drives the cookie banner and privacy policy wording). */
export const ANALYTICS_CONFIGURED = Boolean(GTM_ID || GA_ID);

type Gtag = (...args: unknown[]) => void;
type W = Window & { dataLayer?: unknown[]; gtag?: Gtag; __wbAnalyticsOn?: boolean };

export function analyticsEnabled() {
  return typeof window !== "undefined" && ANALYTICS_CONFIGURED && (window as W).__wbAnalyticsOn === true;
}

function load(src: string) {
  const s = document.createElement("script");
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}

/** Load the tags once, after consent. */
export function startAnalytics() {
  if (typeof window === "undefined" || !ANALYTICS_CONFIGURED) return;
  const w = window as W;
  w.__wbAnalyticsOn = true;
  if (w.gtag) {
    w.gtag("consent", "update", { analytics_storage: "granted" });
    return;
  }
  w.dataLayer = w.dataLayer || [];
  w.gtag = function gtag() {
    // Google's loaders expect the arguments object itself.
    // eslint-disable-next-line prefer-rest-params
    w.dataLayer!.push(arguments);
  };
  w.gtag("consent", "default", { analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" });
  w.gtag("js", new Date());
  if (GTM_ID) {
    w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
    load(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(GTM_ID)}`);
  }
  if (GA_ID) {
    w.gtag("config", GA_ID, { anonymize_ip: true });
    load(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`);
  }
}

export function stopAnalytics() {
  if (typeof window === "undefined") return;
  const w = window as W;
  w.__wbAnalyticsOn = false;
  w.gtag?.("consent", "update", { analytics_storage: "denied" });
}

/**
 * Send an event only when analytics is on. No personal data: never pass names, emails or messages.
 * GA4 direct gets a gtag event; GTM gets a dataLayer event ({ event, ...params }) for its triggers.
 * Client-side page views go to GA4 direct only; in GTM, GA4's enhanced measurement
 * ("page changes based on browser history events") records them, so they are not sent twice.
 */
export function track(event: string, params: Record<string, string | number | boolean> = {}) {
  if (!analyticsEnabled()) return;
  const w = window as W;
  if (GA_ID) w.gtag?.("event", event, params);
  if (GTM_ID && event !== "page_view") w.dataLayer?.push({ event, ...params });
}
