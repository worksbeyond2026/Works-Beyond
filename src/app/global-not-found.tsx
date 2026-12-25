import type { Metadata } from "next";
import SiteLayout, { metadata as siteMetadata, viewport as siteViewport } from "./(site)/layout";
import NotFound from "./(site)/not-found";

/**
 * The 404 for any address no route serves. The app has two root layouts, the website's (site) and the
 * client portal's (portal), so Next.js renders this page on its own: it reuses the website's shell and
 * not-found content, so an unknown address looks exactly like the website's own 404.
 */
export const metadata: Metadata = { ...siteMetadata, title: "Page not found", robots: { index: false } };
export const viewport = siteViewport;

export default function GlobalNotFound() {
  return (
    <SiteLayout>
      <NotFound />
    </SiteLayout>
  );
}
