/**
 * Consent-aware analytics with Google Consent Mode.
 *
 * Google Tag Manager (NEXT_PUBLIC_GTM_ID, default the studio's container GTM-T35TR94H; set the
 * variable empty to switch it off) is placed in every page <head> by gtmHeadScript(), with every
 * consent type DENIED by default. Until the visitor allows "Analytics" in the cookie banner, Google
 * sets no cookies and receives only cookieless pings; the site sends none of its own events.
 * Allowing analytics updates consent to granted; withdrawing it sets it back to denied.
 *
 * GA4 direct (NEXT_PUBLIC_GA_ID) instead loads only after consent.
 * Advertising storage stays denied: this site does not run ads tracking.
 *
 * With GTM, configure GA4 inside the container (a Google tag) and leave NEXT_PUBLIC_GA_ID empty,
 * otherwise visits are counted twice. Site events reach GTM as dataLayer events (see track()).
 */
export const GTM_ID = (process.env.NEXT_PUBLIC_GTM_ID ?? "GTM-T35TR94H").trim();
export const GTM_SRC = GTM_ID ? `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(GTM_ID)}` : "";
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

/**
 * Inline <head> script: Consent Mode defaults (granted for analytics only when the visitor already
 * allowed it, read from the cookie banner's stored choice), then the GTM loader. The container
 * (about 550 KB) is fetched once the page has loaded and the main thread is idle, so it never
 * competes with the first paint or the hero animation.
 */
export function gtmHeadScript() {
  if (!GTM_ID) return "";
  return `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;var c=null;try{c=JSON.parse(localStorage.getItem("wb-consent")||"null")}catch(e){}gtag("consent","default",{analytics_storage:c&&c.analytics?"granted":"denied",ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied",functionality_storage:"denied",personalization_storage:"denied",security_storage:"granted",wait_for_update:500});gtag("js",new Date());dataLayer.push({"gtm.start":Date.now(),event:"gtm.js"});function l(){var s=document.createElement("script");s.async=true;s.src="${GTM_SRC}";document.head.appendChild(s)}function q(){(window.requestIdleCallback||setTimeout)(l,{timeout:2500})}document.readyState==="complete"?q():addEventListener("load",q,{once:true});`;
}

/** Turn analytics on after consent: updates Consent Mode, or loads GA4 direct the first time. */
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
