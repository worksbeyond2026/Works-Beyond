import type { NextConfig } from "next";
import { PORTAL_SOURCE_EXCLUSION } from "./src/lib/portal-proxy";

const isProd = process.env.NODE_ENV === "production";

/**
 * Content-Security-Policy. Without NEXT_PUBLIC_GA_ID the site loads nothing from third parties (fonts are self-hosted by
 * next/font, images live in /public), so everything is locked to 'self'.
 * 'unsafe-inline' for scripts is required by Next's inline hydration payload on statically
 * prerendered pages (a nonce would force every page to render per request); the policy still
 * blocks every external script, plugin, framing and form target. Development also needs
 * 'unsafe-eval' and the HMR websocket, so the strict policy is production-only.
 */
/**
 * Google tag hosts, allowed only when Tag Manager (NEXT_PUBLIC_GTM_ID, default the studio's
 * container; keep in step with src/lib/analytics.ts) or GA4 (NEXT_PUBLIC_GA_ID) is configured.
 * The tags themselves still load only after analytics consent.
 */
const tagsOn = Boolean((process.env.NEXT_PUBLIC_GTM_ID ?? "GTM-T9MJG8R2").trim() || process.env.NEXT_PUBLIC_GA_ID);
const ga = tagsOn ? " https://www.googletagmanager.com https://*.googletagmanager.com https://tagassistant.google.com" : "";
const gaConnect = tagsOn
  ? " https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://*.googletagmanager.com https://www.google.com https://*.g.doubleclick.net https://tagassistant.google.com"
  : "";

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${ga}${isProd ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob:${gaConnect}`,
  "font-src 'self' data:",
  `connect-src 'self'${gaConnect}${isProd ? "" : " ws: wss:"}`,
  "media-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "manifest-src 'self'",
  "worker-src 'self' blob:",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
];

/**
 * One canonical host. The canonical origin is www (siteConfig.url); the bare domain answers with a
 * permanent redirect so search engines never see two copies of the site.
 */
const canonical = new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://www.worksbeyond.com");
const bareHost = canonical.hostname.replace(/^www\./, "");
const redirectBareHost = canonical.hostname.startsWith("www.");

const nextConfig: NextConfig = {
  // hide the floating Next.js badge in development (errors still open the full overlay)
  devIndicators: false,
  // Shows "Client login" only when the portal is connected (PORTAL_ORIGIN is set for this deployment).
  env: { NEXT_PUBLIC_CLIENT_LOGIN: process.env.PORTAL_ORIGIN ? "1" : "" },
  // don't advertise the framework in every response
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async redirects() {
    return redirectBareHost
      ? [{ source: "/:path*", has: [{ type: "host", value: bareHost }], destination: `${canonical.origin}/:path*`, permanent: true }]
      : [];
  },
  async headers() {
    return [
      // The client portal's pages (forwarded to the portal app) carry the portal's own, stricter headers.
      { source: `/((?!${PORTAL_SOURCE_EXCLUSION}).*)`, headers: securityHeaders },
      // Vercel's own *.vercel.app addresses (production aliases and previews) serve the same pages:
      // keep them out of search so only the real domain is indexed.
      { source: "/:path*", has: [{ type: "host", value: "(?<vhost>.*\\.vercel\\.app)" }], headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      // API answers are per-request and may contain personal data: never cache them anywhere.
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store, max-age=0" }, { key: "X-Robots-Tag", value: "noindex" }] },
      // Media keeps its file name when replaced, so cache for a day and revalidate in the background.
      { source: "/media/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
      { source: "/brand/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
    ];
  },
};

export default nextConfig;
