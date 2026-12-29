import type { NextConfig } from "next";
import path from "node:path";
import { PORTAL_SOURCE, portalConfigured } from "./src/portal/paths";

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
 * The client portal's pages (src/app/(portal)) get their own headers: the Content-Security-Policy is set
 * per request with a fresh nonce in src/proxy.ts, payments may run, and nothing may be cached or indexed.
 */
const portalHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(self), usb=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "Cache-Control", value: "private, no-store, max-age=0" },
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
  // The hidden admin shortcut (Ctrl+Shift+E, or three clicks on the logo) works only where the admin panel is configured.
  env: { NEXT_PUBLIC_ADMIN_LOGIN: portalConfigured() ? "1" : "" },
  outputFileTracingRoot: path.join(import.meta.dirname),
  experimental: {
    // Two root layouts (the website and the client portal) share one 404: src/app/global-not-found.tsx.
    globalNotFound: true,
    // Portal signing sends a drawn signature or a cleaned signature image (at most 700 KB) with the form.
    serverActions: { bodySizeLimit: "2mb" },
  },
  // Portal: the database driver and headless Chromium for PDFs are loaded at runtime, never bundled.
  serverExternalPackages: ["pg", "playwright-core", "@sparticuz/chromium"],
  // Portal PDF fonts, the logo and the PDF browser are read from disk at render time; ship them with the portal's
  // functions (link pages included: a client signing there finishes the signed PDF in the same request).
  outputFileTracingIncludes: Object.fromEntries(
    ["/admin/**", "/l/**", "/api/**", "/verify/**"].map((r) => [r, [
      "./src/portal/server/pdf/fonts/*", "./public/portal-assets/brand/logo-primary-dark.svg", "./public/portal-assets/fonts/signature/*.woff2",
      // Headless Chromium is loaded at runtime: playwright-core reads browsers.json and @sparticuz/chromium
      // unpacks its compressed binaries from disk, and neither is found by import tracing.
      "./node_modules/playwright-core/**/*", "./node_modules/@sparticuz/chromium/**/*",
    ]]),
  ),
  // don't advertise the framework in every response
  poweredByHeader: false,
  // No cacheComponents: every website page is prerendered as static HTML at build time anyway (nothing on
  // the site reads request data), and the client portal in the same app needs ordinary per-request
  // rendering so its sign-in redirects are real HTTP redirects and its nonce CSP covers every script.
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
      // The website's headers everywhere except the client portal, which has its own stricter ones.
      { source: `/((?!${PORTAL_SOURCE}$).*)`, headers: securityHeaders },
      { source: `/:path(${PORTAL_SOURCE})`, headers: portalHeaders },
      // Vercel's own *.vercel.app addresses (production aliases and previews) serve the same pages:
      // keep them out of search so only the real domain is indexed.
      { source: "/:path*", has: [{ type: "host", value: "(?<vhost>.*\\.vercel\\.app)" }], headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      // API answers are per-request and may contain personal data: never cache them anywhere.
      { source: "/api/:path(enquiry.*)", headers: [{ key: "Cache-Control", value: "no-store, max-age=0" }, { key: "X-Robots-Tag", value: "noindex" }] },
      // Media keeps its file name when replaced, so cache for a day and revalidate in the background.
      { source: "/media/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
      { source: "/brand/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
    ];
  },
};

export default nextConfig;
