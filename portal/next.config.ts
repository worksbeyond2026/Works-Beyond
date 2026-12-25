import path from "node:path";
import type { NextConfig } from "next";

/**
 * Static security headers for every response. The Content-Security-Policy is set per request
 * with a fresh nonce in src/proxy.ts. Nothing in the portal may be cached by shared caches.
 */
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(self), usb=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

const config: NextConfig = {
  poweredByHeader: false,
  // The portal is its own app inside the website repository.
  outputFileTracingRoot: path.join(import.meta.dirname),
  turbopack: { root: path.join(import.meta.dirname) },
  reactStrictMode: true,
  // Signing sends a drawn signature or a cleaned signature image (at most 700 KB) with the form.
  experimental: { serverActions: { bodySizeLimit: "2mb" } },
  // Headless Chromium for PDFs is loaded at runtime, never bundled.
  serverExternalPackages: ["pg", "playwright-core", "@sparticuz/chromium"],
  // PDF fonts and the logo are read from disk at render time; ship them with the server functions.
  outputFileTracingIncludes: { "/**": ["./src/server/pdf/fonts/*", "./public/brand/logo-primary-dark.svg", "./public/fonts/signature/*.woff2"] },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/((?!_next/static|fonts).*)", headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0" }] },
    ];
  },
};

export default config;
