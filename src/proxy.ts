import { NextResponse, type NextRequest } from "next/server";
import { services } from "@/content/services";
import { projects } from "@/content/work";
import { articles } from "@/content/insights";
import { forwardedIpHeaders, isPortalPath, portalOrigin } from "@/lib/portal-proxy";

/**
 * Real 404s for unknown slugs.
 *
 * With Cache Components, a page that calls notFound() for a slug that wasn't prerendered does so
 * after the static shell has started streaming, so the status is already 200 (the page still
 * carries noindex). Crawlers and uptime tools read that as a "soft 404". Checking the slug here,
 * before rendering starts, lets an unknown URL answer with a proper 404 status and the normal
 * not-found page. The lists are the same content modules the pages render from, so a new
 * service, project or article is recognised without touching this file.
 */
const known: Record<string, Set<string>> = {
  services: new Set(services.map((s) => s.slug)),
  work: new Set(projects.map((p) => p.slug)),
  insights: new Set(articles.map((a) => a.slug)),
};

const safeDecode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return ""; // malformed escape: treat as unknown
  }
};

export async function proxy(req: NextRequest) {
  // The client portal's paths go to the portal app, with the visitor's address signed for it.
  if (isPortalPath(req.nextUrl.pathname)) {
    const origin = portalOrigin();
    if (!origin) return; // portal not connected: the website answers (404)
    const headers = new Headers(req.headers);
    for (const k of ["x-wb-forwarded-ip", "x-wb-forwarded-at", "x-wb-forwarded-sig", "x-wb-client-ip"]) headers.delete(k);
    const signed = await forwardedIpHeaders(req.headers);
    if (signed) for (const [k, v] of Object.entries(signed)) headers.set(k, v);
    return NextResponse.rewrite(new URL(`${req.nextUrl.pathname}${req.nextUrl.search}`, origin), { request: { headers } });
  }
  const [, section, slug, ...rest] = req.nextUrl.pathname.split("/");
  const slugs = known[section];
  if (!slugs || !slug) return; // index pages (/services, /work, /insights) render as usual
  // A known slug may also serve its generated share image (/services/<slug>/opengraph-image).
  const extra = rest.length === 1 && rest[0] === "opengraph-image" ? [] : rest;
  if (extra.length || !slugs.has(safeDecode(slug))) {
    // any path no route serves renders app/not-found.tsx with a 404 status
    return NextResponse.rewrite(new URL("/_unknown", req.url), { status: 404 });
  }
}

export const config = {
  matcher: [
    "/services/:path+", "/work/:path+", "/insights/:path+",
    // Client portal (see src/lib/portal-proxy.ts)
    "/admin/:path*", "/portal/:path*", "/portal-assets/:path*", "/sign-in/:path*", "/invite/:path*", "/verify/:path*", "/api/:path*",
  ],
};
